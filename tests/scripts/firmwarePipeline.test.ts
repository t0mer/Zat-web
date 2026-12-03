/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  defaultsFromDefines,
  normalizeValue,
  parseAirRateComment,
  parseDefines,
  testModeCommitted,
} from '../../scripts/lib/configH'
import { EspImageError, parseEspImage } from '../../scripts/lib/espImage'
import { DIGESTS_FOR_TESTS } from '../fixtures/digests'
import { verifyVariantFiles, type PartFiles } from '../../scripts/lib/manifest'
import { assertTestImageDiffers, buildVariant } from '../../scripts/lib/variantBuild'
import { makeAppImage, makeInputs, SYNTH_SHA256 } from '../fixtures/makeImage'

const FIXTURES = join(process.cwd(), 'tests', 'fixtures', 'zat')
const readFixture = (name: string): string => readFileSync(join(FIXTURES, name), 'utf8')

const BUILD = {
  version: '2026.12.0',
  commit: 'abc1234',
  builtAt: '2026-12-03T00:00:00.000Z',
  digests: DIGESTS_FOR_TESTS,
}

function codeOf(fn: () => unknown): string {
  try {
    fn()
  } catch (err) {
    if (err instanceof EspImageError) return err.code
    throw err
  }
  return 'no-error'
}

describe('config.h parsing', () => {
  it('normalises C literals', () => {
    expect(normalizeValue('0xA101')).toBe('41217')
    expect(normalizeValue('5000UL')).toBe('5000')
    expect(normalizeValue('"41"')).toBe('41')
    expect(normalizeValue('p1lora')).toBe('p1lora')
  })

  it('reads pairing defaults from the fixture config.h', () => {
    const rx = defaultsFromDefines(parseDefines(readFixture('config-rx.h')))
    expect(rx).toEqual({ networkId: 'A101', channel: '41', level: '3', powerDbm: '10' })
    const tx = defaultsFromDefines(parseDefines(readFixture('config-tx.h')))
    expect(tx.powerDbm).toBe('20')
  })

  it('detects TEST_MODE 1 but not TEST_MODE 0', () => {
    expect(testModeCommitted(parseDefines('#define TEST_MODE 1\n'))).toBe(true)
    expect(testModeCommitted(parseDefines(readFixture('config-tx.h')))).toBe(false)
  })

  it('parses the air-rate comment table into both columns', () => {
    const rows = parseAirRateComment(readFixture('config-rx.h'))
    expect(rows).toHaveLength(8)
    expect(rows.find((r) => r.level === 4)).toEqual({
      level: 4,
      modulation: 'SF8/500k',
      bps: 10417,
    })
  })
})

describe('buildVariant', () => {
  const defaults = defaultsFromDefines(parseDefines(readFixture('config-rx.h')))

  it('builds a receiver set with spec offsets and a verified round trip', () => {
    const built = buildVariant('receiver', makeInputs({ role: 'receiver' }), { ...BUILD, defaults })
    expect(built.manifest.builds[0]?.parts.map((p) => p.offset)).toEqual([
      0x1000, 0x8000, 0xe000, 0x10000,
    ])
    expect(built.manifest.zat.nvs).toEqual({ offset: 0x9000, size: 0x5000 })
    expect(built.manifest.zat.testMode).toBe(false)
    expect(built.manifest.zat.defaults.networkId).toBe('A101')
    expect(built.manifest.zat.parts.map((p) => p.path)).toEqual([
      'bootloader.bin',
      'partitions.bin',
      'boot_app0.bin',
      'firmware.bin',
    ])
    expect(built.warnings).toEqual([])
  })

  it('flags a descriptor with an IDF version older than 5.5', () => {
    const built = buildVariant('receiver', makeInputs({ role: 'receiver', idfVer: 'v5.1.2' }), {
      ...BUILD,
      defaults,
    })
    expect(built.warnings).toHaveLength(1)
  })

  it('refuses a transmitter image in the receiver folder', () => {
    expect(
      codeOf(() =>
        buildVariant('receiver', makeInputs({ role: 'transmitter' }), { ...BUILD, defaults }),
      ),
    ).toBe('role')
  })

  it('refuses a merged.bin from a different build', () => {
    expect(
      codeOf(() =>
        buildVariant('receiver', makeInputs({ role: 'receiver', corruptMergedAt: 0x10020 }), {
          ...BUILD,
          defaults,
        }),
      ),
    ).toBe('merged-mismatch')
  })

  it('refuses an app image without an appended hash', () => {
    expect(
      codeOf(() =>
        buildVariant('receiver', makeInputs({ role: 'receiver', hash: false }), {
          ...BUILD,
          defaults,
        }),
      ),
    ).toBe('hash')
  })

  it('refuses an invalid version string', () => {
    expect(() =>
      buildVariant('receiver', makeInputs({ role: 'receiver' }), {
        ...BUILD,
        version: '2026.05.0',
        defaults,
      }),
    ).toThrow(/YYYY\.M\.PATCH/)
  })

  it('marks transmitter-test as test mode and passes the role check for the transmitter', () => {
    const txDefaults = defaultsFromDefines(parseDefines(readFixture('config-tx.h')))
    const test = buildVariant(
      'transmitter-test',
      makeInputs({ role: 'transmitter', testMode: true }),
      { ...BUILD, defaults: txDefaults },
    )
    expect(test.manifest.zat.testMode).toBe(true)
    expect(test.manifest.name).toContain('test mode')
  })
})

describe('cross-variant and verification rules', () => {
  it('refuses identical transmitter and transmitter-test app images', () => {
    const same = makeAppImage({ role: 'transmitter' })
    expect(
      codeOf(() => {
        assertTestImageDiffers(same, same.slice())
      }),
    ).toBe('test-mode')
    expect(
      codeOf(() => {
        assertTestImageDiffers(same, makeAppImage({ role: 'transmitter', testMode: true }))
      }),
    ).toBe('no-error')
  })

  it('rejects a tampered firmware part against its manifest hash', () => {
    const defaults = defaultsFromDefines(parseDefines(readFixture('config-rx.h')))
    const built = buildVariant('receiver', makeInputs({ role: 'receiver' }), { ...BUILD, defaults })
    const files: PartFiles = { ...built.files }
    const tampered = files.firmware.slice()
    tampered[100] = (tampered[100] ?? 0) ^ 0x55
    expect(
      codeOf(() => {
        verifyVariantFiles(built.manifest, { ...files, firmware: tampered }, DIGESTS_FOR_TESTS)
      }),
    ).toBe('hash')
  })

  it('verifies the appended hash through the digest function', () => {
    const app = makeAppImage({ role: 'receiver' })
    const flipped = app.slice()
    flipped[100] = (flipped[100] ?? 0) ^ 0x01
    expect(codeOf(() => parseEspImage(flipped, SYNTH_SHA256))).toBe('checksum')
  })
})
