/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import {
  APP_OFFSET,
  EspImageError,
  checkAppFits,
  checkMergedConsistency,
  checkRole,
  findAppDescriptor,
  locateLayout,
  parseEspImage,
  parsePartitionTable,
  verifyPartitionMd5,
  sliceBootApp0,
} from '../../scripts/lib/espImage'
import {
  DEFAULT_PARTITIONS,
  SYNTH_MD5,
  SYNTH_SHA256,
  makeAppImage,
  makeInputs,
  makePartitionTable,
} from '../fixtures/makeImage'

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (err) {
    if (err instanceof EspImageError) return err.code
    throw err
  }
  return 'no-error'
}

describe('parseEspImage', () => {
  it('accepts a valid synthetic app with a verified appended SHA-256', () => {
    const app = makeAppImage({ role: 'receiver' })
    const img = parseEspImage(app, SYNTH_SHA256)
    expect(img.chipName).toBe('ESP32')
    expect(img.hashAppended).toBe(true)
    expect(img.hashVerified).toBe(true)
    expect(img.segments).toHaveLength(2)
    expect(img.length).toBe(app.length)
  })

  it('accepts an image without an appended hash and leaves hashVerified false', () => {
    const app = makeAppImage({ role: 'receiver', hash: false })
    const img = parseEspImage(app, SYNTH_SHA256)
    expect(img.hashAppended).toBe(false)
    expect(img.hashVerified).toBe(false)
  })

  it('rejects a bad magic byte', () => {
    expect(codeOf(() => parseEspImage(makeAppImage({ magic: 0x00 })))).toBe('bad-magic')
  })

  it('rejects an ESP32-S3 image (chip ID 0x0009)', () => {
    expect(codeOf(() => parseEspImage(makeAppImage({ chipId: 0x0009 })))).toBe('chip-id')
  })

  it('rejects an ESP32-S2 image (chip ID 0x0002)', () => {
    expect(codeOf(() => parseEspImage(makeAppImage({ chipId: 0x0002 })))).toBe('chip-id')
  })

  it('rejects a bad checksum byte', () => {
    expect(codeOf(() => parseEspImage(makeAppImage({ corruptChecksum: true }), SYNTH_SHA256))).toBe(
      'checksum',
    )
  })

  it('rejects an appended hash that does not match the contents', () => {
    expect(codeOf(() => parseEspImage(makeAppImage({ corruptHash: true }), SYNTH_SHA256))).toBe(
      'hash',
    )
  })

  it('rejects trailing bytes after the image', () => {
    expect(codeOf(() => parseEspImage(makeAppImage({ trailing: 4 })))).toBe('trailing-data')
  })

  it('rejects a truncated image', () => {
    const app = makeAppImage({ role: 'receiver' })
    expect(['segments', 'too-short']).toContain(
      codeOf(() => parseEspImage(app.subarray(0, app.length - 40))),
    )
  })

  it('reads the application descriptor fields', () => {
    const app = makeAppImage({ role: 'transmitter', version: '2026.12.3', idfVer: 'v5.5.1' })
    const desc = findAppDescriptor(app, parseEspImage(app))
    expect(desc).toMatchObject({
      version: '2026.12.3',
      idfVer: 'v5.5.1',
      date: 'Dec  3 2026',
      time: '12:00:00',
    })
    expect(desc?.projectName).toBe('P1LoRaTransmitter')
  })

  it('returns null when the image has no application descriptor', () => {
    const app = makeAppImage({ role: null, descriptor: false, hash: false })
    expect(findAppDescriptor(app, parseEspImage(app))).toBeNull()
  })
})

describe('partition table', () => {
  it('parses the default layout and locates nvs, otadata, ota_0 and ota_1', () => {
    const table = parsePartitionTable(makePartitionTable())
    expect(table.entries).toHaveLength(DEFAULT_PARTITIONS.length)
    const layout = locateLayout(table)
    expect(layout.nvs.offset).toBe(0x9000)
    expect(layout.nvs.size).toBe(0x5000)
    expect(layout.otadata.offset).toBe(0xe000)
    expect(layout.ota0.offset).toBe(APP_OFFSET)
    expect(layout.ota1.offset).toBe(0x150000)
  })

  it('verifies the MD5 entry and detects a modified entry', () => {
    const bytes = makePartitionTable()
    expect(verifyPartitionMd5(parsePartitionTable(bytes), SYNTH_MD5)).toBe(true)
    const tampered = bytes.slice()
    tampered[12] = (tampered[12] ?? 0) ^ 0x01
    expect(verifyPartitionMd5(parsePartitionTable(tampered), SYNTH_MD5)).toBe(false)
  })

  it('rejects an entry with a bad magic', () => {
    const bytes = makePartitionTable()
    bytes[0] = 0x00
    expect(codeOf(() => parsePartitionTable(bytes))).toBe('bad-partition-magic')
  })

  it('rejects ota_0 that does not start at 0x10000', () => {
    const parts = DEFAULT_PARTITIONS.map((p) =>
      p.label === 'app0' ? { ...p, offset: 0x20000, size: 0x100000 } : p,
    )
    expect(codeOf(() => locateLayout(parsePartitionTable(makePartitionTable(parts))))).toBe(
      'ota0-offset',
    )
  })

  it('rejects a table without otadata', () => {
    const parts = DEFAULT_PARTITIONS.filter((p) => p.label !== 'otadata')
    expect(codeOf(() => locateLayout(parsePartitionTable(makePartitionTable(parts))))).toBe(
      'partition-missing',
    )
  })
})

describe('size gate', () => {
  const ota0 = 0x140000

  it('accepts an app of exactly 95% of ota_0', () => {
    expect(
      codeOf(() => {
        checkAppFits((ota0 * 95) / 100, ota0)
      }),
    ).toBe('no-error')
  })

  it('rejects an app one 16-byte block above 95% of ota_0', () => {
    expect(
      codeOf(() => {
        checkAppFits((ota0 * 95) / 100 + 16, ota0)
      }),
    ).toBe('size-gate')
  })

  it('builds a synthetic image at the exact gate size', () => {
    const app = makeAppImage({ role: 'receiver', hash: true, targetLength: (ota0 * 95) / 100 })
    expect(app.length).toBe((ota0 * 95) / 100)
    expect(parseEspImage(app, SYNTH_SHA256).length).toBe(app.length)
  })
})

describe('merged.bin consistency and role', () => {
  it('accepts merged.bin built from the same split images', () => {
    const inp = makeInputs({ role: 'receiver' })
    expect(() => {
      checkMergedConsistency(inp.merged, {
        bootloader: inp.bootloader,
        partitions: inp.partitions,
        app: inp.app,
      })
    }).not.toThrow()
  })

  it('rejects merged.bin whose app region came from another build', () => {
    const inp = makeInputs({ role: 'receiver' })
    const other = makeInputs({ role: 'receiver', testMode: true })
    expect(
      codeOf(() => {
        checkMergedConsistency(other.merged, {
          bootloader: inp.bootloader,
          partitions: inp.partitions,
          app: inp.app,
        })
      }),
    ).toBe('merged-mismatch')
  })

  it('rejects merged.bin with a corrupted partition table', () => {
    const inp = makeInputs({ role: 'receiver', corruptMergedAt: 0x8000 })
    expect(
      codeOf(() => {
        checkMergedConsistency(inp.merged, {
          bootloader: inp.bootloader,
          partitions: inp.partitions,
          app: inp.app,
        })
      }),
    ).toBe('merged-mismatch')
  })

  it('slices boot_app0 from the otadata partition', () => {
    const inp = makeInputs({ role: 'receiver' })
    const layout = locateLayout(parsePartitionTable(inp.partitions))
    expect(sliceBootApp0(inp.merged, layout.otadata).length).toBe(0x2000)
  })

  it('accepts the receiver role and rejects a transmitter image in the receiver slot', () => {
    const rx = makeAppImage({ role: 'receiver' })
    expect(
      codeOf(() => {
        checkRole(rx, 'receiver')
      }),
    ).toBe('no-error')
    expect(
      codeOf(() => {
        checkRole(rx, 'transmitter')
      }),
    ).toBe('role')
    expect(
      codeOf(() => {
        checkRole(makeAppImage({ role: null }), 'receiver')
      }),
    ).toBe('role')
  })

  it('exposes EspImageError with a machine-readable code', () => {
    try {
      checkRole(makeAppImage({ role: null }), 'receiver')
    } catch (err) {
      expect(err).toBeInstanceOf(EspImageError)
      expect((err as EspImageError).code).toBe('role')
    }
  })
})
