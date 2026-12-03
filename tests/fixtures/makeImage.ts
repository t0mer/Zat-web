/// <reference types="node" />
/**
 * SYNTHETIC ESP32 image builder for tests (spec 12.1). Produces structurally
 * valid images, partition tables and application descriptors entirely in
 * memory. Real firmware binaries are never committed; they stay on the
 * maintainer's machine and are only read through fw:import.
 */
import { createHash } from 'node:crypto'
import { APP_DESC_MAGIC, PARTITION_TABLE_SIZE } from '../../scripts/lib/espImage'
import type { IdeInputs } from '../../scripts/lib/variantBuild'

export const SYNTH_SHA256 = (d: Uint8Array): Uint8Array =>
  new Uint8Array(createHash('sha256').update(d).digest())
export const SYNTH_MD5 = (d: Uint8Array): Uint8Array =>
  new Uint8Array(createHash('md5').update(d).digest())

export interface SynthPartition {
  label: string
  type: number
  subtype: number
  offset: number
  size: number
}

/** Arduino "Default 4MB with spiffs" layout as used by the sketches. */
export const DEFAULT_PARTITIONS: SynthPartition[] = [
  { label: 'nvs', type: 0x01, subtype: 0x02, offset: 0x9000, size: 0x5000 },
  { label: 'otadata', type: 0x01, subtype: 0x00, offset: 0xe000, size: 0x2000 },
  { label: 'app0', type: 0x00, subtype: 0x10, offset: 0x10000, size: 0x140000 },
  { label: 'app1', type: 0x00, subtype: 0x11, offset: 0x150000, size: 0x140000 },
  { label: 'spiffs', type: 0x01, subtype: 0x82, offset: 0x290000, size: 0x170000 },
]

export interface AppOptions {
  /** Include the role SSID pattern; null/omitted gives an image that is not a Zat build. */
  role?: 'receiver' | 'transmitter' | null
  testMode?: boolean
  /** Exact total length. Must be a multiple of 16 (a multiple of 16 plus 32 with a hash). */
  targetLength?: number
  chipId?: number
  magic?: number
  /** Append the SHA-256 after the checksum (hash_appended flag). Default true. */
  hash?: boolean
  corruptChecksum?: boolean
  corruptHash?: boolean
  /** Include the ESP-IDF application descriptor. Default true. */
  descriptor?: boolean
  version?: string
  projectName?: string
  idfVer?: string
  /** Append bytes after the checksum (makes the image invalid). */
  trailing?: number
}

const DESC_SIZE = 256
const HEADER_SIZE = 24
const SEGMENT_HEADER = 8
/** Second segment is a fixed 16-byte stub. */
const STUB_LEN = 16

function writeCString(out: Uint8Array, at: number, max: number, text: string): void {
  out.set(
    Array.from(text.slice(0, max - 1), (c) => c.charCodeAt(0)),
    at,
  )
}

function appDescriptor(opts: AppOptions): Uint8Array {
  const d = new Uint8Array(DESC_SIZE)
  new DataView(d.buffer).setUint32(0, APP_DESC_MAGIC, true)
  writeCString(d, 16, 32, opts.version ?? '2026.12.0')
  writeCString(
    d,
    48,
    32,
    opts.projectName ?? (opts.role === 'receiver' ? 'P1LoRaReceiver' : 'P1LoRaTransmitter'),
  )
  writeCString(d, 80, 16, '12:00:00')
  writeCString(d, 96, 16, 'Dec  3 2026')
  writeCString(d, 112, 32, opts.idfVer ?? 'v5.5.1')
  return d
}

/**
 * Build one application image. Segment 1 holds the descriptor, the role string,
 * a marker and a deterministic filler. Segment 2 is a 16-byte stub.
 *
 * Length arithmetic: the checksum byte sits at the end of a 16-byte block, so
 * with no hash the segment data must end at T-16 for a total of T; with a
 * hash it must end at T-48.
 */
export function makeAppImage(opts: AppOptions = {}): Uint8Array {
  const hash = opts.hash ?? true
  const desc = opts.descriptor === false ? new Uint8Array(0) : appDescriptor(opts)
  const roleText = opts.role ? (opts.role === 'receiver' ? 'Zat-RX-%04X' : 'Zat-TX-%04X') : ''
  const marker = opts.testMode ? 'TEST_MODE=1 mock readings' : 'live P1 reader'
  const text = new TextEncoder().encode(`${roleText}\0${marker}\0`)

  const fixed = HEADER_SIZE + SEGMENT_HEADER + SEGMENT_HEADER + STUB_LEN
  const seg1Len =
    opts.targetLength !== undefined
      ? opts.targetLength - (hash ? 48 : 16) - fixed
      : desc.length + text.length + 64

  const seg1 = new Uint8Array(seg1Len)
  for (let i = 0; i < seg1Len; i++) seg1[i] = (i * 31 + 7) & 0xff
  seg1.set(desc, 0)
  if (seg1Len >= desc.length + text.length) seg1.set(text, desc.length)
  const seg2 = new Uint8Array(STUB_LEN).fill(0x5a)
  const segments = [
    { load: 0x3f400000, data: seg1 },
    { load: 0x40080000, data: seg2 },
  ]

  const pos = fixed + seg1Len
  const checksumOffset = pos + ((15 - (pos % 16)) % 16)
  const total = checksumOffset + 1 + (hash ? 32 : 0) + (opts.trailing ?? 0)
  const out = new Uint8Array(total)
  const dv = new DataView(out.buffer)
  out[0] = opts.magic ?? 0xe9
  out[1] = segments.length
  out[2] = 2
  out[3] = 0x2f
  dv.setUint32(4, 0x40080000, true)
  out[8] = 0xee
  dv.setUint16(12, opts.chipId ?? 0x0000, true)
  out[23] = hash ? 1 : 0

  let p = HEADER_SIZE
  let xor = 0xef
  for (const s of segments) {
    dv.setUint32(p, s.load, true)
    dv.setUint32(p + 4, s.data.length, true)
    p += SEGMENT_HEADER
    out.set(s.data, p)
    for (const b of s.data) xor ^= b
    p += s.data.length
  }
  out[checksumOffset] = opts.corruptChecksum ? (xor ^ 0x01) & 0xff : xor & 0xff
  if (hash) {
    out.set(SYNTH_SHA256(out.subarray(0, checksumOffset + 1)), checksumOffset + 1)
    if (opts.corruptHash) out[checksumOffset + 1] = ((out[checksumOffset + 1] ?? 0) ^ 0xff) & 0xff
  }
  return out
}

export function makePartitionTable(
  parts: readonly SynthPartition[] = DEFAULT_PARTITIONS,
  md5 = true,
): Uint8Array {
  const out = new Uint8Array(PARTITION_TABLE_SIZE).fill(0xff)
  const dv = new DataView(out.buffer)
  parts.forEach((p, i) => {
    const o = i * 32
    dv.setUint16(o, 0x50aa, true)
    out[o + 2] = p.type
    out[o + 3] = p.subtype
    dv.setUint32(o + 4, p.offset, true)
    dv.setUint32(o + 8, p.size, true)
    writeCString(out, o + 12, 16, p.label)
    dv.setUint32(o + 28, 0, true)
  })
  if (md5) {
    const o = parts.length * 32
    dv.setUint16(o, 0xebeb, true)
    out.set(SYNTH_MD5(out.subarray(0, o)), o + 16)
  }
  return out
}

export function makeBootloader(): Uint8Array {
  return makeAppImage({ role: null, hash: false, descriptor: false, targetLength: 0x1000 })
}

/** boot_app0 content (the otadata partition) as stored in merged.bin. */
export function makeBootApp0(): Uint8Array {
  const b = new Uint8Array(0x2000).fill(0xff)
  b.set([0x01, 0x00, 0x00, 0x00])
  return b
}

/** merged.bin: 0xFF-filled image from 0x0 through the end of the app, with the split parts at their offsets. */
export function makeMerged(
  bootloader: Uint8Array,
  partitions: Uint8Array,
  app: Uint8Array,
): Uint8Array {
  const out = new Uint8Array(0x10000 + app.length).fill(0xff)
  out.set(bootloader, 0x1000)
  out.set(partitions, 0x8000)
  out.set(makeBootApp0(), 0xe000)
  out.set(app, 0x10000)
  return out
}

export interface InputOptions extends AppOptions {
  partitions?: readonly SynthPartition[]
  /** Overwrite one byte of merged.bin (simulates a mixed build). */
  corruptMergedAt?: number
}

/** Complete synthetic IDE output for one variant. */
export function makeInputs(opts: InputOptions = {}): IdeInputs {
  const bootloader = makeBootloader()
  const partitions = makePartitionTable(opts.partitions)
  const app = makeAppImage(opts)
  const merged = makeMerged(bootloader, partitions, app)
  if (opts.corruptMergedAt !== undefined) merged[opts.corruptMergedAt] = 0x00
  return { bootloader, partitions, app, merged }
}

/** Synthetic config.h excerpts with the same #define layout as the real files. */
export const SYNTH_CONFIG_RX = [
  '#define LR22_LEVEL          "3"',
  '#define LR22_CHANNEL        "41"',
  '#define LR22_POWER_DBM      "10"',
  '#define NETWORK_ID          0xA101',
  '#define MQTT_BASE_TOPIC     "p1lora"            // topics',
  '',
].join('\n')

export const SYNTH_CONFIG_TX =
  SYNTH_CONFIG_RX.replace('"10"', '"20"') + '#define TEST_MODE           0\n'
