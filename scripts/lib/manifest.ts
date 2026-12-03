/* eslint-disable @typescript-eslint/restrict-template-expressions -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * Manifest shape (spec 6.4: ESP Web Tools compatible plus a `zat` block) and the
 * validation of a complete variant file set against it. Pure: SHA-256 and MD5
 * are injected by the caller.
 */
import type { ZatDefaults } from './configH'
import {
  APP_OFFSET,
  BOOTLOADER_OFFSET,
  EspImageError,
  PARTITION_TABLE_OFFSET,
  checkAppFits,
  checkMergedConsistency,
  checkRole,
  findAppDescriptor,
  locateLayout,
  parseEspImage,
  parsePartitionTable,
  sliceBootApp0,
  verifyPartitionMd5,
  type Md5,
  type Sha256,
  type ZatRole,
} from './espImage'

export const VARIANTS = ['receiver', 'transmitter', 'transmitter-test'] as const
export type Variant = (typeof VARIANTS)[number]

/** Keys of the five published parts; file names are `${key}.bin` before staging. */
export const PART_KEYS = ['bootloader', 'partitions', 'boot_app0', 'firmware', 'merged'] as const
export type PartKey = (typeof PART_KEYS)[number]
export const SPLIT_KEYS = ['bootloader', 'partitions', 'boot_app0', 'firmware'] as const
export type SplitKey = (typeof SPLIT_KEYS)[number]

export type PartFiles = Readonly<Record<PartKey, Uint8Array>>

export interface ManifestPart {
  path: string
  offset: number
}

export interface ManifestZatPart {
  path: string
  size: number
  sha256: string
}

export interface ZatManifest {
  name: string
  version: string
  new_install_prompt_erase: boolean
  builds: Array<{ chipFamily: 'ESP32'; parts: ManifestPart[] }>
  zat: {
    variant: Variant
    role: ZatRole
    testMode: boolean
    defaults: ZatDefaults
    merged: { path: string; offset: number; size: number; sha256: string }
    parts: ManifestZatPart[]
    nvs: { offset: number; size: number }
    appPartitionSize: number
    idfVersion: string
    appDesc: { projectName: string; version: string; buildDate: string }
    source: string
    commit: string
    builtAt: string
    carriedFrom?: string
  }
}

export const VARIANT_ROLE: Readonly<Record<Variant, ZatRole>> = {
  receiver: 'receiver',
  transmitter: 'transmitter',
  'transmitter-test': 'transmitter',
}

export const VARIANT_NAME: Readonly<Record<Variant, string>> = {
  receiver: 'Zat Receiver',
  transmitter: 'Zat Transmitter',
  'transmitter-test': 'Zat Transmitter (test mode)',
}

export function isVariant(value: string): value is Variant {
  return (VARIANTS as readonly string[]).includes(value)
}

export const SEMVER_LIKE_VERSION = /^(\d{4})\.([1-9]|1[0-2])\.(0|[1-9]\d*)$/

export function isValidVersion(version: string): boolean {
  return SEMVER_LIKE_VERSION.test(version)
}

/** Version used by fw:local; never published. */
export const LOCAL_VERSION = '0.0.0-local'

/** A release version, or the local pseudo-version for fw:local. */
export function isBuildableVersion(version: string): boolean {
  return isValidVersion(version) || version === LOCAL_VERSION
}

/** Canonical offsets for the four split parts (boot_app0 comes from the partition table). */
export const SPLIT_OFFSETS: Readonly<Record<Exclude<SplitKey, 'boot_app0'>, number>> = {
  bootloader: BOOTLOADER_OFFSET,
  partitions: PARTITION_TABLE_OFFSET,
  firmware: APP_OFFSET,
}

export function partFileName(key: PartKey): string {
  return `${key}.bin`
}

export interface VerifyDigests {
  sha256: Sha256
  md5?: Md5
}

/**
 * Validate a complete set of part bytes against its manifest. Checks sizes and
 * SHA-256 values from the manifest, offsets, image structure, the app
 * descriptor, the role string, the ota_0 size gate, merged.bin consistency and
 * boot_app0. Throws EspImageError on the first problem.
 */
export function verifyVariantFiles(
  manifest: ZatManifest,
  files: PartFiles,
  digests: VerifyDigests,
): void {
  const { sha256 } = digests
  const hexOf = (b: Uint8Array): string => {
    let s = ''
    for (const x of sha256(b)) s += x.toString(16).padStart(2, '0')
    return s
  }
  const manifestPart = (key: SplitKey | 'merged'): ManifestZatPart => {
    if (key === 'merged') {
      const m = manifest.zat.merged
      return { path: m.path, size: m.size, sha256: m.sha256 }
    }
    const found = manifest.zat.parts.find((p) => p.path === `${key}.bin`)
    if (!found) throw new EspImageError('manifest', `manifest zat.parts has no ${key}.bin entry`)
    return found
  }

  for (const key of PART_KEYS) {
    const bytes = files[key]
    const expected = manifestPart(key)
    if (bytes.length !== expected.size) {
      throw new EspImageError(
        'manifest',
        `${key}.bin is ${bytes.length} bytes, manifest says ${expected.size}`,
      )
    }
    if (hexOf(bytes) !== expected.sha256) {
      throw new EspImageError('hash', `${key}.bin SHA-256 does not match the manifest`)
    }
  }

  const offsetOf = (key: SplitKey): number | undefined =>
    manifest.builds[0]?.parts.find((p) => p.path === `${key}.bin`)?.offset
  for (const key of ['bootloader', 'partitions', 'firmware'] as const) {
    if (offsetOf(key) !== SPLIT_OFFSETS[key]) {
      throw new EspImageError(
        'manifest',
        `manifest offset for ${key} is not 0x${SPLIT_OFFSETS[key].toString(16)}`,
      )
    }
  }

  parseEspImage(files.bootloader)
  const firmwareImage = parseEspImage(files.firmware, sha256)
  if (!firmwareImage.hashAppended) {
    throw new EspImageError(
      'hash',
      'firmware.bin has no appended SHA-256; the build is not from the Arduino IDE export',
    )
  }

  const table = parsePartitionTable(files.partitions)
  if (digests.md5 && table.md5 && !verifyPartitionMd5(table, digests.md5)) {
    throw new EspImageError(
      'partition-table',
      'partition table MD5 entry does not match its entries',
    )
  }
  const layout = locateLayout(table)
  if (offsetOf('boot_app0') !== layout.otadata.offset) {
    throw new EspImageError(
      'manifest',
      'manifest boot_app0 offset does not match the otadata partition',
    )
  }
  if (manifest.zat.nvs.offset !== layout.nvs.offset || manifest.zat.nvs.size !== layout.nvs.size) {
    throw new EspImageError('manifest', 'manifest nvs range does not match the partition table')
  }
  if (manifest.zat.appPartitionSize !== layout.ota0.size) {
    throw new EspImageError('manifest', 'manifest appPartitionSize does not match ota_0')
  }
  checkAppFits(files.firmware.length, layout.ota0.size)
  checkRole(files.firmware, manifest.zat.role)
  checkMergedConsistency(files.merged, {
    bootloader: files.bootloader,
    partitions: files.partitions,
    app: files.firmware,
  })
  const expectedBootApp0 = sliceBootApp0(files.merged, layout.otadata)
  if (files.boot_app0.length !== expectedBootApp0.length) {
    throw new EspImageError('manifest', 'boot_app0.bin size does not match the otadata partition')
  }
  if (hexOf(files.boot_app0) !== hexOf(expectedBootApp0)) {
    throw new EspImageError(
      'merged-mismatch',
      'boot_app0.bin does not match otadata inside merged.bin',
    )
  }

  const desc = findAppDescriptor(files.firmware, firmwareImage)
  if (!desc)
    throw new EspImageError('app-desc', 'firmware.bin has no ESP-IDF application descriptor')
  if (
    desc.projectName !== manifest.zat.appDesc.projectName ||
    desc.version !== manifest.zat.appDesc.version
  ) {
    throw new EspImageError('app-desc', 'app descriptor does not match the manifest appDesc')
  }
}
