/**
 * Builds the published part set and manifest for one firmware variant from the
 * four Arduino IDE output files. Pure: the caller reads files and supplies the
 * config.h defaults and digest functions.
 */
import type { ZatDefaults } from './configH'
import {
  APP_OFFSET,
  EspImageError,
  checkAppFits,
  checkMergedConsistency,
  checkRole,
  equalBytes,
  findAppDescriptor,
  locateLayout,
  parseEspImage,
  parsePartitionTable,
  sliceBootApp0,
  toHex,
  verifyPartitionMd5,
} from './espImage'
import {
  SPLIT_OFFSETS,
  VARIANT_NAME,
  VARIANT_ROLE,
  isBuildableVersion,
  verifyVariantFiles,
  type PartFiles,
  type VerifyDigests,
  type Variant,
  type ZatManifest,
} from './manifest'

export interface IdeInputs {
  bootloader: Uint8Array
  partitions: Uint8Array
  app: Uint8Array
  merged: Uint8Array
}

export interface BuildOptions {
  version: string
  defaults: ZatDefaults
  commit: string
  builtAt: string
  digests: VerifyDigests
}

export interface BuiltVariant {
  variant: Variant
  files: PartFiles
  manifest: ZatManifest
  warnings: string[]
}

/** Arduino core 3.3.x ships ESP-IDF 5.5; an older descriptor suggests an older core. */
const MIN_IDF_MAJOR_MINOR = [5, 5] as const

function idfIsOlder(idfVer: string): boolean {
  const m = /v?(\d+)\.(\d+)/.exec(idfVer)
  if (!m) return false
  const major = Number(m[1])
  const minor = Number(m[2])
  const [minMajor, minMinor] = MIN_IDF_MAJOR_MINOR
  return major < minMajor || (major === minMajor && minor < minMinor)
}

/**
 * Validate the IDE inputs, derive boot_app0 and the manifest, then verify the
 * produced set with the same rules the site build applies (round trip).
 */
export function buildVariant(
  variant: Variant,
  inputs: IdeInputs,
  opts: BuildOptions,
): BuiltVariant {
  if (!isBuildableVersion(opts.version))
    throw new Error(`version "${opts.version}" is not YYYY.M.PATCH`)
  const { sha256, md5 } = opts.digests
  const warnings: string[] = []
  const role = VARIANT_ROLE[variant]

  parseEspImage(inputs.bootloader)
  const app = parseEspImage(inputs.app, sha256)
  if (!app.hashAppended) {
    throw new EspImageError(
      'hash',
      `${variant}: app image has no appended SHA-256; export from the Arduino IDE`,
    )
  }
  if (!app.hashVerified)
    throw new EspImageError('hash', `${variant}: app image SHA-256 did not verify`)

  const table = parsePartitionTable(inputs.partitions)
  if (md5 && table.md5 && !verifyPartitionMd5(table, md5)) {
    throw new EspImageError(
      'partition-table',
      `${variant}: partitions.bin MD5 entry does not match`,
    )
  }
  const layout = locateLayout(table)
  checkAppFits(inputs.app.length, layout.ota0.size)
  checkRole(inputs.app, role)
  checkMergedConsistency(inputs.merged, {
    bootloader: inputs.bootloader,
    partitions: inputs.partitions,
    app: inputs.app,
  })
  if (layout.ota0.offset !== APP_OFFSET) {
    throw new EspImageError('ota0-offset', `${variant}: ota_0 is not at 0x10000`)
  }

  const desc = findAppDescriptor(inputs.app, app)
  if (!desc)
    throw new EspImageError(
      'app-desc',
      `${variant}: app image has no ESP-IDF application descriptor`,
    )
  if (idfIsOlder(desc.idfVer)) {
    warnings.push(
      `${variant}: ESP-IDF ${desc.idfVer} looks older than Arduino core 3.3.12 (IDF 5.5); check the core version`,
    )
  }

  const bootApp0 = sliceBootApp0(inputs.merged, layout.otadata).slice()
  const files: PartFiles = {
    bootloader: inputs.bootloader,
    partitions: inputs.partitions,
    boot_app0: bootApp0,
    firmware: inputs.app,
    merged: inputs.merged,
  }
  const hex = (b: Uint8Array): string => toHex(sha256(b))

  const manifest: ZatManifest = {
    name: VARIANT_NAME[variant],
    version: opts.version,
    new_install_prompt_erase: true,
    builds: [
      {
        chipFamily: 'ESP32',
        parts: [
          { path: 'bootloader.bin', offset: SPLIT_OFFSETS.bootloader },
          { path: 'partitions.bin', offset: SPLIT_OFFSETS.partitions },
          { path: 'boot_app0.bin', offset: layout.otadata.offset },
          { path: 'firmware.bin', offset: SPLIT_OFFSETS.firmware },
        ],
      },
    ],
    zat: {
      variant,
      role,
      testMode: variant === 'transmitter-test',
      defaults: opts.defaults,
      merged: {
        path: 'merged.bin',
        offset: 0,
        size: files.merged.length,
        sha256: hex(files.merged),
      },
      parts: (['bootloader', 'partitions', 'boot_app0', 'firmware'] as const).map((key) => ({
        path: `${key}.bin`,
        size: files[key].length,
        sha256: hex(files[key]),
      })),
      nvs: { offset: layout.nvs.offset, size: layout.nvs.size },
      appPartitionSize: layout.ota0.size,
      idfVersion: desc.idfVer,
      appDesc: {
        projectName: desc.projectName,
        version: desc.version,
        buildDate: `${desc.date} ${desc.time}`.trim(),
      },
      source: 'arduino-ide',
      commit: opts.commit,
      builtAt: opts.builtAt,
    },
  }

  verifyVariantFiles(manifest, files, opts.digests)
  return { variant, files, manifest, warnings }
}

/** Transmitter and transmitter-test must differ: identical app images mean TEST_MODE was not set. */
export function assertTestImageDiffers(txApp: Uint8Array, testApp: Uint8Array): void {
  if (equalBytes(txApp, testApp)) {
    throw new EspImageError(
      'test-mode',
      'transmitter and transmitter-test app images are byte-identical; set TEST_MODE 1 before exporting the test build',
    )
  }
}
