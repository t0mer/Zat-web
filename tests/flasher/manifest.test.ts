import { describe, expect, it } from 'vitest'
import {
  ManifestError,
  assertNoNvsOverlap,
  partsForMode,
  validateManifest,
} from '../../src/flasher/manifest'
import { clone, makeManifest } from './fixtures'

describe('validateManifest', () => {
  it('accepts a well-formed receiver manifest', () => {
    expect(() => validateManifest(makeManifest())).not.toThrow()
  })

  it('rejects non-ESP32 chip families', () => {
    const m = clone(makeManifest()) as unknown as { builds: { chipFamily: string }[] }
    m.builds[0]!.chipFamily = 'ESP32-S3'
    expect(() => validateManifest(m)).toThrow(/unsupported chipFamily "ESP32-S3"/)
  })

  it('rejects a manifest missing one of the four split parts', () => {
    const m = clone(makeManifest())
    m.builds[0]!.parts = m.builds[0]!.parts.filter((p) => p.path !== 'boot_app0.bin')
    expect(() => validateManifest(m)).toThrow(/missing part boot_app0.bin/)
  })

  it('rejects a merged image that is not at offset 0', () => {
    const m = clone(makeManifest())
    m.zat.merged.offset = 0x1000
    expect(() => validateManifest(m)).toThrow(/merged.offset must be 0/)
  })

  it('rejects a malformed sha256', () => {
    const m = clone(makeManifest())
    m.zat.parts[0]!.sha256 = 'ABC'
    expect(() => validateManifest(m)).toThrow(/sha256 must be 64 lowercase hex/)
  })

  it('rejects absolute and parent-directory part paths', () => {
    const abs = clone(makeManifest())
    abs.builds[0]!.parts[0]!.path = '/etc/bootloader.bin'
    expect(() => validateManifest(abs)).toThrow(/relative path/)
    const up = clone(makeManifest())
    up.builds[0]!.parts[0]!.path = '../bootloader.bin'
    expect(() => validateManifest(up)).toThrow(/relative path/)
  })

  it('rejects a split part that overlaps the NVS range', () => {
    const m = clone(makeManifest())
    // partitions.bin (0xC00 bytes) moved to 0x8800 runs into the NVS at 0x9000.
    m.builds[0]!.parts[1]!.offset = 0x8800
    expect(() => validateManifest(m)).toThrow(ManifestError)
  })

  it('rejects non-object input', () => {
    expect(() => validateManifest(null)).toThrow(/JSON object/)
    expect(() => validateManifest('x')).toThrow(/JSON object/)
  })
})

describe('partsForMode', () => {
  it('fresh mode returns only the merged image at 0x0', () => {
    const parts = partsForMode(makeManifest(), 'fresh')
    expect(parts).toEqual([
      { path: 'merged.bin', offset: 0, size: 0x90000, sha256: 'd'.repeat(64) },
    ])
  })

  it('update mode returns the four split parts with offsets and hashes, never merged or NVS', () => {
    const parts = partsForMode(makeManifest(), 'update')
    expect(parts.map((p) => p.path)).toEqual([
      'bootloader.bin',
      'partitions.bin',
      'boot_app0.bin',
      'firmware.bin',
    ])
    expect(parts.map((p) => p.offset)).toEqual([0x1000, 0x8000, 0xe000, 0x10000])
    expect(parts[3]).toEqual({
      path: 'firmware.bin',
      offset: 0x10000,
      size: 0x80000,
      sha256: 'e'.repeat(64),
    })
    for (const p of parts) {
      expect(p.offset >= 0x9000 && p.offset < 0xe000 ? false : true).toBe(true)
    }
    assertNoNvsOverlap(parts, { offset: 0x9000, size: 0x5000 })
  })

  it('update mode refuses a manifest whose split parts hit the NVS range', () => {
    const m = makeManifest()
    m.builds[0]!.parts[3]!.offset = 0x9000 // firmware moved onto NVS
    expect(() => partsForMode(m, 'update')).toThrow(ManifestError)
  })
})

describe('assertNoNvsOverlap', () => {
  const nvs = { offset: 0x9000, size: 0x5000 } // [0x9000, 0xE000)

  it('allows a part that ends exactly where NVS starts', () => {
    expect(() => {
      assertNoNvsOverlap([{ path: 'p', offset: 0x8000, size: 0x1000 }], nvs)
    }).not.toThrow()
  })

  it('allows a part that starts exactly where NVS ends', () => {
    expect(() => {
      assertNoNvsOverlap([{ path: 'p', offset: 0xe000, size: 0x2000 }], nvs)
    }).not.toThrow()
  })

  it('rejects a part overlapping by a single byte at the start', () => {
    expect(() => {
      assertNoNvsOverlap([{ path: 'p', offset: 0x8000, size: 0x1001 }], nvs)
    }).toThrow(ManifestError)
  })

  it('rejects a part overlapping by a single byte at the end', () => {
    expect(() => {
      assertNoNvsOverlap([{ path: 'p', offset: 0xdfff, size: 0x10 }], nvs)
    }).toThrow(ManifestError)
  })

  it('rejects a part that fully contains the NVS range', () => {
    expect(() => {
      assertNoNvsOverlap([{ path: 'p', offset: 0x0, size: 0x20000 }], nvs)
    }).toThrow(ManifestError)
  })

  it('never flags zero-size parts, even inside the NVS range', () => {
    expect(() => {
      assertNoNvsOverlap([{ path: 'empty', offset: 0x9800, size: 0 }], nvs)
    }).not.toThrow()
  })

  it('treats a zero-size NVS range as no range', () => {
    expect(() => {
      assertNoNvsOverlap([{ path: 'p', offset: 0, size: 0x100000 }], { offset: 0x9000, size: 0 })
    }).not.toThrow()
  })

  it('flags the merged image when it is used in update mode', () => {
    const merged = { path: 'merged.bin', offset: 0, size: 0x90000 }
    expect(() => {
      assertNoNvsOverlap([merged], nvs)
    }).toThrow(/merged.bin.*overlaps the NVS/)
  })
})
