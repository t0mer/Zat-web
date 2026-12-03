/* eslint-disable @typescript-eslint/restrict-template-expressions -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
import { describe, expect, it } from 'vitest'
import {
  FIRMWARE_RELEASE_LIMIT,
  buildIndex,
  emptyIndex,
  parseSha256Sums,
  selectFirmwareReleases,
  stripManifestPaths,
  strippedName,
  versionFromTag,
  type GhRelease,
  type IndexVersion,
} from '../../scripts/lib/releaseIndex'
import { planFlatCopy } from '../../scripts/lib/copyPlan'
import type { ZatManifest } from '../../scripts/lib/manifest'

function release(
  version: string,
  overrides: Partial<GhRelease> = {},
  variants = ['receiver'],
): GhRelease {
  const assets = variants.map((v) => ({
    name: `zat-${version}-${v}-manifest.json`,
    browser_download_url: `https://example.invalid/${version}/${v}`,
  }))
  return {
    tag_name: `v${version}`,
    html_url: `https://example.invalid/releases/v${version}`,
    published_at: '2026-01-01T00:00:00Z',
    draft: false,
    prerelease: false,
    assets,
    ...overrides,
  }
}

describe('versionFromTag', () => {
  it('accepts YYYY.M.PATCH tags and rejects a leading month zero or other shapes', () => {
    expect(versionFromTag('v2026.12.0')).toBe('2026.12.0')
    expect(versionFromTag('v2026.5.3')).toBe('2026.5.3')
    expect(versionFromTag('v2026.05.0')).toBeNull()
    expect(versionFromTag('v2026.13.0')).toBeNull()
    expect(versionFromTag('2026.5.3')).toBeNull()
    expect(versionFromTag('vnightly')).toBeNull()
  })
})

describe('selectFirmwareReleases', () => {
  it('skips drafts, non-Zat releases and bad tags, and keeps pre-releases flagged', () => {
    const picked = selectFirmwareReleases([
      release('2026.5.0', { draft: true }),
      release('2026.5.1', {}, []),
      { ...release('2026.5.2'), tag_name: 'nightly' },
      release('2026.5.3', { prerelease: true, published_at: '2026-01-02T00:00:00Z' }),
      release('2026.5.4', { published_at: '2026-01-03T00:00:00Z' }, ['receiver', 'transmitter']),
    ])
    expect(picked.map((p) => p.version)).toEqual(['2026.5.4', '2026.5.3'])
    const rel = picked.find((p) => p.version === '2026.5.4')
    expect(rel?.variants).toEqual(['receiver', 'transmitter'])
    expect(picked.find((p) => p.version === '2026.5.3')?.prerelease).toBe(true)
  })

  it('takes only the newest ten releases', () => {
    const many = Array.from({ length: 12 }, (_, i) =>
      release(`2026.5.${i}`, {
        published_at: `2026-05-${String(i + 1).padStart(2, '0')}T00:00:00Z`,
      }),
    )
    const picked = selectFirmwareReleases(many)
    expect(FIRMWARE_RELEASE_LIMIT).toBe(10)
    expect(picked).toHaveLength(10)
    expect(picked[0]?.version).toBe('2026.5.11')
  })

  it('returns nothing when no release carries Zat manifests', () => {
    expect(selectFirmwareReleases([release('2026.5.0', {}, [])])).toEqual([])
  })
})

describe('asset naming and stripping', () => {
  it('strips the zat-<version>-<variant>- prefix only when present', () => {
    expect(strippedName('zat-2026.12.0-receiver-firmware.bin', '2026.12.0', 'receiver')).toBe(
      'firmware.bin',
    )
    expect(strippedName('firmware.bin', '2026.12.0', 'receiver')).toBe('firmware.bin')
  })

  it('rewrites manifest paths to the stripped names', () => {
    const manifest = {
      version: '2026.12.0',
      builds: [
        {
          chipFamily: 'ESP32',
          parts: [{ path: 'zat-2026.12.0-receiver-bootloader.bin', offset: 4096 }],
        },
      ],
      zat: {
        merged: { path: 'zat-2026.12.0-receiver-merged.bin', offset: 0, size: 1, sha256: 'x' },
        parts: [{ path: 'zat-2026.12.0-receiver-firmware.bin', size: 1, sha256: 'x' }],
      },
    } as unknown as ZatManifest
    const out = stripManifestPaths(manifest, '2026.12.0', 'receiver')
    expect(out.builds[0]?.parts[0]?.path).toBe('bootloader.bin')
    expect(out.zat.merged.path).toBe('merged.bin')
    expect(out.zat.parts[0]?.path).toBe('firmware.bin')
  })

  it('parses sha256sum lines', () => {
    const sha = 'a'.repeat(64)
    const sums = parseSha256Sums(`${sha}  zat-2026.12.0-receiver-firmware.bin\n`)
    expect(sums.get('zat-2026.12.0-receiver-firmware.bin')).toBe(sha)
  })
})

describe('index.json', () => {
  it('writes an empty index with no versions when no release exists', () => {
    expect(emptyIndex('2026-12-03T00:00:00Z')).toEqual({
      generatedAt: '2026-12-03T00:00:00Z',
      latest: null,
      versions: [],
    })
    expect(buildIndex([], 'now').versions).toEqual([])
  })

  it('chooses the newest stable release as latest', () => {
    const entries: IndexVersion[] = [
      {
        version: '2026.12.1',
        tag: 'v2026.12.1',
        publishedAt: null,
        prerelease: true,
        notesUrl: null,
        variants: ['receiver'],
      },
      {
        version: '2026.12.0',
        tag: 'v2026.12.0',
        publishedAt: null,
        prerelease: false,
        notesUrl: null,
        variants: ['receiver'],
      },
    ]
    expect(buildIndex(entries, 'now').latest).toBe('2026.12.0')
  })
})

describe('planFlatCopy', () => {
  it('maps every basename to its source', () => {
    const plan = planFlatCopy([
      '/a/assets/zat.png',
      '/a/assets/screenshots/ha.png',
      '/a/homeassistant/dashboard.yaml',
    ])
    expect([...plan.keys()]).toEqual(['zat.png', 'ha.png', 'dashboard.yaml'])
  })

  it('fails loudly on a basename collision', () => {
    expect(() => planFlatCopy(['/a/assets/x/zat.png', '/a/assets/y/zat.png'])).toThrow(
      /basename collision.*zat\.png/,
    )
  })
})
