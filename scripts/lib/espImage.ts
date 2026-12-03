/* eslint-disable @typescript-eslint/restrict-template-expressions, @typescript-eslint/no-unnecessary-condition -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * Pure parsers for classic ESP32 firmware images, partition tables and the
 * ESP-IDF application descriptor. No Node APIs: usable from the build scripts,
 * the unit tests and (later) the browser flasher. SHA-256 is injected by callers
 * that need it, which keeps every function here synchronous.
 *
 * Format references (ESP-IDF / esptool, from memory; see the report for the
 * parts we could not cross-check against a real image):
 *  - image header: 24 bytes, magic 0xE9, chip_id u16 at 12, hash_appended u8 at 23
 *  - segments: 8-byte header (load_addr, data_len) + data
 *  - checksum: seed 0xEF XOR over all segment data, stored in the last byte of a
 *    16-byte block; an optional SHA-256 of everything before it follows
 *  - partition entry: 32 bytes, magic 0x50AA, MD5 entry magic 0xEBEB, end 0xFFFF
 *  - app descriptor: 256 bytes, magic 0xABCD5432, time[16] precedes date[16]
 */

export type Sha256 = (data: Uint8Array) => Uint8Array
export type Md5 = (data: Uint8Array) => Uint8Array

export const IMAGE_MAGIC = 0xe9
export const ESP32_CHIP_ID = 0x0000
export const APP_DESC_MAGIC = 0xabcd5432
export const PARTITION_MAGIC = 0x50aa
export const PARTITION_MD5_MAGIC = 0xebeb
export const PARTITION_END_MAGIC = 0xffff
export const PARTITION_ENTRY_SIZE = 32
export const PARTITION_TABLE_OFFSET = 0x8000
export const PARTITION_TABLE_SIZE = 0xc00
export const BOOTLOADER_OFFSET = 0x1000
export const APP_OFFSET = 0x10000
export const OTA_FILL_LIMIT_PERCENT = 95

const HEADER_SIZE = 24
const SEGMENT_HEADER_SIZE = 8
const APP_DESC_SIZE = 256
const CHECKSUM_SEED = 0xef
const HASH_SIZE = 32

const KNOWN_CHIPS: Readonly<Record<number, string>> = {
  0x0000: 'ESP32',
  0x0002: 'ESP32-S2',
  0x0005: 'ESP32-C3',
  0x0009: 'ESP32-S3',
  0x000c: 'ESP32-C2',
  0x000d: 'ESP32-C6',
  0x0010: 'ESP32-H2',
}

export type EspImageErrorCode =
  | 'too-short'
  | 'bad-magic'
  | 'chip-id'
  | 'segments'
  | 'checksum'
  | 'hash'
  | 'trailing-data'
  | 'bad-partition-magic'
  | 'partition-table'
  | 'partition-missing'
  | 'ota0-offset'
  | 'size-gate'
  | 'merged-mismatch'
  | 'role'
  | 'app-desc'
  | 'manifest'
  | 'test-mode'

export class EspImageError extends Error {
  readonly code: EspImageErrorCode

  constructor(code: EspImageErrorCode, message: string) {
    super(message)
    this.name = 'EspImageError'
    this.code = code
  }
}

function fail(code: EspImageErrorCode, message: string): never {
  throw new EspImageError(code, message)
}

function view(buf: Uint8Array): DataView {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
}

function byteAt(buf: Uint8Array, index: number): number {
  return buf[index] ?? 0
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function equalBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) if (byteAt(a, i) !== byteAt(b, i)) return false
  return true
}

function readCString(buf: Uint8Array, offset: number, maxLength: number): string {
  let out = ''
  for (let i = 0; i < maxLength; i++) {
    const c = byteAt(buf, offset + i)
    if (c === 0) break
    out += String.fromCharCode(c)
  }
  return out
}

export function containsAscii(buf: Uint8Array, text: string): boolean {
  const needle = Array.from(text, (c) => c.charCodeAt(0))
  outer: for (let i = 0; i + needle.length <= buf.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (byteAt(buf, i + j) !== needle[j]) continue outer
    }
    return true
  }
  return false
}

// ---------------------------------------------------------------------------
// Application / bootloader image
// ---------------------------------------------------------------------------

export interface ImageSegment {
  loadAddr: number
  dataOffset: number
  dataLength: number
}

export interface EspImage {
  chipId: number
  chipName: string
  entryAddr: number
  segments: ImageSegment[]
  /** Stored checksum byte. */
  checksum: number
  hashAppended: boolean
  /** Offset of the checksum byte. */
  checksumOffset: number
  /** Total image length in bytes, through the appended hash when present. */
  length: number
  storedHash: Uint8Array | null
  /** True only when a Sha256 function was supplied and the appended hash matched. */
  hashVerified: boolean
}

/**
 * Parse and structurally validate an ESP32 image. Enforces the magic, the
 * classic ESP32 chip ID, segment bounds, the XOR checksum and exact length.
 * When `hashAppended` is set and `sha256` is given, the appended SHA-256 is verified.
 */
export function parseEspImage(buf: Uint8Array, sha256?: Sha256): EspImage {
  if (buf.length < HEADER_SIZE + 1)
    fail('too-short', `image is ${buf.length} bytes, shorter than a header`)
  if (byteAt(buf, 0) !== IMAGE_MAGIC) {
    fail('bad-magic', `image magic is 0x${byteAt(buf, 0).toString(16)}, expected 0xE9`)
  }
  const dv = view(buf)
  const segmentCount = byteAt(buf, 1)
  const entryAddr = dv.getUint32(4, true)
  const chipId = dv.getUint16(12, true)
  if (chipId !== ESP32_CHIP_ID) {
    const name = KNOWN_CHIPS[chipId] ?? 'an unknown chip'
    fail(
      'chip-id',
      `chip ID 0x${chipId.toString(16).padStart(4, '0')} is ${name}; Zat targets the classic ESP32 (chip ID 0x0000)`,
    )
  }
  const hashAppended = byteAt(buf, 23) === 1

  let pos = HEADER_SIZE
  let xor = CHECKSUM_SEED
  const segments: ImageSegment[] = []
  for (let i = 0; i < segmentCount; i++) {
    if (pos + SEGMENT_HEADER_SIZE > buf.length)
      fail('segments', `segment ${i} header is past the end of the image`)
    const loadAddr = dv.getUint32(pos, true)
    const dataLength = dv.getUint32(pos + 4, true)
    pos += SEGMENT_HEADER_SIZE
    if (pos + dataLength > buf.length)
      fail('segments', `segment ${i} (${dataLength} bytes) runs past the end of the image`)
    for (let j = pos; j < pos + dataLength; j++) xor ^= byteAt(buf, j)
    segments.push({ loadAddr, dataOffset: pos, dataLength })
    pos += dataLength
  }

  const checksumOffset = pos + ((15 - (pos % 16)) % 16)
  const hashOffset = checksumOffset + 1
  const length = hashAppended ? hashOffset + HASH_SIZE : hashOffset
  if (buf.length < length) fail('too-short', `image is ${buf.length} bytes, expected ${length}`)
  if (buf.length > length)
    fail('trailing-data', `image has ${buf.length - length} trailing bytes after its checksum`)

  const checksum = byteAt(buf, checksumOffset)
  if (checksum !== xor) {
    fail('checksum', `checksum byte is 0x${checksum.toString(16)}, computed 0x${xor.toString(16)}`)
  }

  let storedHash: Uint8Array | null = null
  let hashVerified = false
  if (hashAppended) {
    storedHash = buf.slice(hashOffset, hashOffset + HASH_SIZE)
    if (sha256) {
      if (!equalBytes(sha256(buf.subarray(0, hashOffset)), storedHash)) {
        fail('hash', 'appended SHA-256 does not match the image contents')
      }
      hashVerified = true
    }
  }

  return {
    chipId,
    chipName: KNOWN_CHIPS[chipId] ?? 'unknown',
    entryAddr,
    segments,
    checksum,
    hashAppended,
    checksumOffset,
    length,
    storedHash,
    hashVerified,
  }
}

// ---------------------------------------------------------------------------
// Application descriptor
// ---------------------------------------------------------------------------

export interface AppDescriptor {
  secureVersion: number
  version: string
  projectName: string
  time: string
  date: string
  idfVer: string
}

/** Locate the esp_app_desc_t (magic 0xABCD5432) inside the image's segments. */
export function findAppDescriptor(buf: Uint8Array, image: EspImage): AppDescriptor | null {
  const dv = view(buf)
  for (const seg of image.segments) {
    for (let off = 0; off + APP_DESC_SIZE <= seg.dataLength; off += 4) {
      const p = seg.dataOffset + off
      if (dv.getUint32(p, true) !== APP_DESC_MAGIC) continue
      return {
        secureVersion: dv.getUint32(p + 4, true),
        version: readCString(buf, p + 16, 32),
        projectName: readCString(buf, p + 48, 32),
        time: readCString(buf, p + 80, 16),
        date: readCString(buf, p + 96, 16),
        idfVer: readCString(buf, p + 112, 32),
      }
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Partition table
// ---------------------------------------------------------------------------

export interface PartitionEntry {
  label: string
  type: number
  subtype: number
  offset: number
  size: number
  flags: number
}

export interface PartitionMd5 {
  /** Offset of the MD5 entry; the digest covers every byte before it. */
  entryOffset: number
  expected: Uint8Array
  covered: Uint8Array
}

export interface PartitionTable {
  entries: PartitionEntry[]
  md5: PartitionMd5 | null
}

export const PARTITION_TYPE_APP = 0x00
export const PARTITION_TYPE_DATA = 0x01
export const SUBTYPE_OTA_0 = 0x10
export const SUBTYPE_OTA_1 = 0x11
export const SUBTYPE_DATA_NVS = 0x02
export const SUBTYPE_DATA_OTA = 0x00

/** Parse the 0xC00-byte partition table (partitions.bin). */
export function parsePartitionTable(buf: Uint8Array): PartitionTable {
  const dv = view(buf)
  const entries: PartitionEntry[] = []
  let md5: PartitionMd5 | null = null
  for (let o = 0; o + PARTITION_ENTRY_SIZE <= buf.length; o += PARTITION_ENTRY_SIZE) {
    const magic = dv.getUint16(o, true)
    if (magic === PARTITION_END_MAGIC) break
    if (magic === PARTITION_MD5_MAGIC) {
      md5 = { entryOffset: o, expected: buf.slice(o + 16, o + 32), covered: buf.subarray(0, o) }
      break
    }
    if (magic !== PARTITION_MAGIC) {
      fail(
        'bad-partition-magic',
        `partition entry ${entries.length} has magic 0x${magic.toString(16)}, expected 0x50AA`,
      )
    }
    entries.push({
      label: readCString(buf, o + 12, 16),
      type: byteAt(buf, o + 2),
      subtype: byteAt(buf, o + 3),
      offset: dv.getUint32(o + 4, true),
      size: dv.getUint32(o + 8, true),
      flags: dv.getUint32(o + 28, true),
    })
  }
  if (entries.length === 0) fail('partition-table', 'partition table has no entries')

  const sorted = [...entries].sort((a, b) => a.offset - b.offset)
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]
    const cur = sorted[i]
    if (prev && cur && prev.offset + prev.size > cur.offset) {
      fail('partition-table', `partitions "${prev.label}" and "${cur.label}" overlap`)
    }
  }
  return { entries, md5 }
}

/** Verify the optional MD5 entry. Returns false when the table has no MD5 entry. */
export function verifyPartitionMd5(table: PartitionTable, md5: Md5): boolean {
  if (!table.md5) return false
  return equalBytes(md5(table.md5.covered), table.md5.expected)
}

export interface ZatLayout {
  nvs: PartitionEntry
  otadata: PartitionEntry
  ota0: PartitionEntry
  ota1: PartitionEntry
}

/**
 * Locate the partitions Zat needs. Matches by type and subtype first, then by
 * the Arduino label (app0/app1). Fails if ota_0 is not at 0x10000.
 */
export function locateLayout(table: PartitionTable): ZatLayout {
  const find = (label: string, type: number, subtype: number): PartitionEntry => {
    const hit =
      table.entries.find((e) => e.type === type && e.subtype === subtype) ??
      table.entries.find((e) => e.label === label)
    if (!hit) fail('partition-missing', `partition table has no "${label}" partition`)
    return hit
  }
  const nvs = find('nvs', PARTITION_TYPE_DATA, SUBTYPE_DATA_NVS)
  const otadata = find('otadata', PARTITION_TYPE_DATA, SUBTYPE_DATA_OTA)
  const ota0 = find('app0', PARTITION_TYPE_APP, SUBTYPE_OTA_0)
  const ota1 = find('app1', PARTITION_TYPE_APP, SUBTYPE_OTA_1)
  if (ota0.offset !== APP_OFFSET) {
    fail('ota0-offset', `ota_0 starts at 0x${ota0.offset.toString(16)}, expected 0x10000`)
  }
  return { nvs, otadata, ota0, ota1 }
}

// ---------------------------------------------------------------------------
// Size gate and merged.bin consistency
// ---------------------------------------------------------------------------

/** The app must fill no more than 95% of the ota_0 partition. Never alters the scheme. */
export function checkAppFits(appLength: number, ota0Size: number): void {
  if (appLength * 100 > ota0Size * OTA_FILL_LIMIT_PERCENT) {
    fail(
      'size-gate',
      `app is ${appLength} bytes, above ${OTA_FILL_LIMIT_PERCENT}% of ota_0 (${ota0Size} bytes); reduce the sketch or choose a new partition scheme`,
    )
  }
}

export function sliceMerged(merged: Uint8Array, offset: number, length: number): Uint8Array {
  if (offset + length > merged.length) {
    fail(
      'merged-mismatch',
      `merged.bin is too short for ${length} bytes at 0x${offset.toString(16)}`,
    )
  }
  return merged.subarray(offset, offset + length)
}

export interface SplitImages {
  bootloader: Uint8Array
  partitions: Uint8Array
  app: Uint8Array
}

/** merged.bin must contain byte-identical copies of the split images at their offsets. */
export function checkMergedConsistency(merged: Uint8Array, parts: SplitImages): void {
  const checks: Array<[string, number, Uint8Array]> = [
    ['bootloader', BOOTLOADER_OFFSET, parts.bootloader],
    ['partitions', PARTITION_TABLE_OFFSET, parts.partitions],
    ['app', APP_OFFSET, parts.app],
  ]
  for (const [name, offset, bytes] of checks) {
    if (!equalBytes(sliceMerged(merged, offset, bytes.length), bytes)) {
      fail(
        'merged-mismatch',
        `merged.bin at 0x${offset.toString(16)} does not match the ${name} image; the files come from different builds`,
      )
    }
  }
}

/** boot_app0 is the otadata partition content taken from merged.bin. */
export function sliceBootApp0(merged: Uint8Array, otadata: PartitionEntry): Uint8Array {
  return sliceMerged(merged, otadata.offset, otadata.size)
}

// ---------------------------------------------------------------------------
// Role check
// ---------------------------------------------------------------------------

export type ZatRole = 'receiver' | 'transmitter'

/** The printf-style SSID pattern each role compiles in. */
export function roleSsidPattern(role: ZatRole): string {
  return role === 'receiver' ? 'Zat-RX-%04X' : 'Zat-TX-%04X'
}

export function checkRole(app: Uint8Array, role: ZatRole): void {
  const pattern = roleSsidPattern(role)
  if (!containsAscii(app, pattern)) {
    fail(
      'role',
      `app image does not contain "${pattern}"; the image is not a ${role} build (folder swapped?)`,
    )
  }
}
