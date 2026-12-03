// Per-variant firmware manifest (CLAUDE.md spec 6.4): an ESP Web Tools
// compatible `builds[].parts[]` block plus a `zat` block with sizes, hashes,
// the NVS range and pairing defaults. Pure TypeScript, no React.

export type FlashMode = 'fresh' | 'update'

export type Variant = 'receiver' | 'transmitter' | 'transmitter-test'

/** The four split parts written in Update mode (merged.bin is Fresh only). */
export const SPLIT_PART_PATHS = [
  'bootloader.bin',
  'partitions.bin',
  'boot_app0.bin',
  'firmware.bin',
] as const

export interface EspWebToolsPart {
  path: string
  offset: number
}

export interface ZatPartInfo {
  path: string
  size: number
  sha256: string
}

export interface ZatManifest {
  name: string
  version: string
  new_install_prompt_erase?: boolean
  builds: { chipFamily: string; parts: EspWebToolsPart[] }[]
  zat: {
    variant: Variant
    role: 'receiver' | 'transmitter'
    testMode: boolean
    defaults: { networkId: string; channel: string; level: string; powerDbm: string }
    merged: ZatPartInfo & { offset: number }
    parts: ZatPartInfo[]
    nvs: { offset: number; size: number }
    appPartitionSize: number
    idfVersion: string
    appDesc: { projectName: string; version: string; buildDate: string }
    source: string
    commit: string
    builtAt: string
  }
}

/** A part ready to be written to flash. */
export interface FlashPart {
  path: string
  offset: number
  size: number
  sha256: string
}

export class ManifestError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ManifestError'
  }
}

export interface Range {
  path: string
  offset: number
  size: number
}

/**
 * Throws if any part's byte range [offset, offset+size) overlaps the NVS range
 * [nvs.offset, nvs.offset+nvs.size). Touching boundaries are not overlaps, and
 * zero-size parts or an empty NVS range never overlap.
 */
export function assertNoNvsOverlap(
  parts: readonly Range[],
  nvs: { offset: number; size: number },
): void {
  if (nvs.size <= 0) return
  const nvsEnd = nvs.offset + nvs.size
  for (const part of parts) {
    if (part.size <= 0) continue
    const partEnd = part.offset + part.size
    if (part.offset < nvsEnd && nvs.offset < partEnd) {
      throw new ManifestError(
        `${part.path} (0x${part.offset.toString(16)}..0x${partEnd.toString(16)}) overlaps the NVS settings ` +
          `partition (0x${nvs.offset.toString(16)}..0x${nvsEnd.toString(16)}); use Fresh install instead`,
      )
    }
  }
}

function fail(message: string): never {
  throw new ManifestError(message)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function requireString(obj: Record<string, unknown>, key: string, where: string): string {
  const v = obj[key]
  if (typeof v !== 'string') fail(`${where}.${key} must be a string`)
  return v
}

function requireInt(obj: Record<string, unknown>, key: string, where: string, min = 0): number {
  const v = obj[key]
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min) {
    fail(`${where}.${key} must be an integer >= ${String(min)}`)
  }
  return v
}

function isSafeRelativePath(path: string): boolean {
  return (
    path.length > 0 &&
    !path.startsWith('/') &&
    !path.includes('\\') &&
    !path.split('/').includes('..')
  )
}

const SHA256_RE = /^[0-9a-f]{64}$/

/**
 * Validates an untrusted manifest object and returns it typed. Throws
 * ManifestError with a message naming the failing field.
 */
export function validateManifest(raw: unknown): ZatManifest {
  if (!isRecord(raw)) fail('manifest must be a JSON object')
  requireString(raw, 'name', 'manifest')
  requireString(raw, 'version', 'manifest')

  const builds = raw.builds
  if (!Array.isArray(builds) || builds.length !== 1 || !isRecord(builds[0])) {
    fail('manifest.builds must contain exactly one build')
  }
  const build = builds[0]
  const chipFamily = requireString(build, 'chipFamily', 'manifest.builds[0]')
  if (chipFamily !== 'ESP32')
    fail(`unsupported chipFamily "${chipFamily}" (Zat targets classic ESP32)`)

  const zat = raw.zat
  if (!isRecord(zat)) fail('manifest.zat is required')

  const variant = requireString(zat, 'variant', 'manifest.zat')
  if (!['receiver', 'transmitter', 'transmitter-test'].includes(variant)) {
    fail(`manifest.zat.variant "${variant}" is not a known variant`)
  }
  const role = requireString(zat, 'role', 'manifest.zat')
  if (role !== 'receiver' && role !== 'transmitter') fail(`manifest.zat.role "${role}" is invalid`)

  const parts = build.parts
  if (!Array.isArray(parts) || parts.length === 0)
    fail('manifest.builds[0].parts must be a non-empty array')
  const buildParts: EspWebToolsPart[] = parts.map((p, i) => {
    if (!isRecord(p)) fail(`manifest.builds[0].parts[${String(i)}] must be an object`)
    const where = `manifest.builds[0].parts[${String(i)}]`
    const path = requireString(p, 'path', where)
    if (!isSafeRelativePath(path)) fail(`${where}.path "${path}" must be a relative path`)
    return { path, offset: requireInt(p, 'offset', where) }
  })
  for (const required of SPLIT_PART_PATHS) {
    if (!buildParts.some((p) => p.path === required)) fail(`manifest is missing part ${required}`)
  }
  const seenPaths = new Set<string>()
  for (const p of buildParts) {
    if (seenPaths.has(p.path)) fail(`duplicate part path ${p.path}`)
    seenPaths.add(p.path)
  }

  const merged = zat.merged
  if (!isRecord(merged)) fail('manifest.zat.merged is required')
  const mergedPath = requireString(merged, 'path', 'manifest.zat.merged')
  if (!isSafeRelativePath(mergedPath)) fail('manifest.zat.merged.path must be a relative path')
  const mergedOffset = requireInt(merged, 'offset', 'manifest.zat.merged')
  if (mergedOffset !== 0) fail('manifest.zat.merged.offset must be 0')
  requireInt(merged, 'size', 'manifest.zat.merged')
  const mergedSha = requireString(merged, 'sha256', 'manifest.zat.merged')
  if (!SHA256_RE.test(mergedSha))
    fail('manifest.zat.merged.sha256 must be 64 lowercase hex characters')

  const nvsRaw = zat.nvs
  if (!isRecord(nvsRaw)) fail('manifest.zat.nvs is required')
  const nvs = {
    offset: requireInt(nvsRaw, 'offset', 'manifest.zat.nvs'),
    size: requireInt(nvsRaw, 'size', 'manifest.zat.nvs', 1),
  }

  const zatParts = zat.parts
  if (!Array.isArray(zatParts)) fail('manifest.zat.parts must be an array')
  const infos: ZatPartInfo[] = zatParts.map((p, i) => {
    if (!isRecord(p)) fail(`manifest.zat.parts[${String(i)}] must be an object`)
    const where = `manifest.zat.parts[${String(i)}]`
    const path = requireString(p, 'path', where)
    const sha256 = requireString(p, 'sha256', where)
    if (!SHA256_RE.test(sha256)) fail(`${where}.sha256 must be 64 lowercase hex characters`)
    return { path, size: requireInt(p, 'size', where), sha256 }
  })
  for (const required of SPLIT_PART_PATHS) {
    if (!infos.some((i) => i.path === required))
      fail(`manifest.zat.parts has no entry for ${required}`)
  }

  // Every split part must have a matching size/hash, and must not overlap the
  // NVS range, because Update mode writes exactly these parts.
  const splitRanges: Range[] = buildParts
    .filter((p) => (SPLIT_PART_PATHS as readonly string[]).includes(p.path))
    .map((p) => {
      const info = infos.find((i) => i.path === p.path)
      if (!info) fail(`manifest.zat.parts has no entry for ${p.path}`)
      return { path: p.path, offset: p.offset, size: info.size }
    })
  assertNoNvsOverlap(splitRanges, nvs)

  const defaults = zat.defaults
  if (!isRecord(defaults)) fail('manifest.zat.defaults is required')

  return raw as unknown as ZatManifest
}

/**
 * Returns the parts to write for a mode.
 * - fresh: the merged image at offset 0 (erases everything first, caller's job).
 * - update: the four split parts with their offsets. The NVS range is never
 *   written, so saved Wi-Fi/MQTT/OTA/admin settings survive.
 */
export function partsForMode(manifest: ZatManifest, mode: FlashMode): FlashPart[] {
  if (mode === 'fresh') {
    const m = manifest.zat.merged
    return [{ path: m.path, offset: m.offset, size: m.size, sha256: m.sha256 }]
  }

  const result: FlashPart[] = []
  const firstBuild = manifest.builds[0]
  if (!firstBuild) fail('manifest.builds is empty')
  for (const bp of firstBuild.parts) {
    if (!(SPLIT_PART_PATHS as readonly string[]).includes(bp.path)) continue
    const info = manifest.zat.parts.find((i) => i.path === bp.path)
    if (!info) fail(`manifest.zat.parts has no entry for ${bp.path}`)
    result.push({ path: bp.path, offset: bp.offset, size: info.size, sha256: info.sha256 })
  }
  assertNoNvsOverlap(result, manifest.zat.nvs)
  return result
}
