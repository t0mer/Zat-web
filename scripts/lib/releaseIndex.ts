/* eslint-disable @typescript-eslint/no-unnecessary-condition -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * Pure helpers for fetch-firmware: choosing releases, naming and stripping
 * release assets, parsing SHA256SUMS and building public/firmware/index.json.
 * No network and no filesystem access, so everything here is unit-tested.
 */
import { isValidVersion, type Variant, type ZatManifest } from './manifest'

export const FIRMWARE_RELEASE_LIMIT = 10

export interface GhAsset {
  name: string
  browser_download_url: string
}

export interface GhRelease {
  tag_name: string
  html_url: string
  published_at: string | null
  draft: boolean
  prerelease: boolean
  assets: GhAsset[]
}

export interface SelectedRelease {
  version: string
  tag: string
  publishedAt: string | null
  prerelease: boolean
  notesUrl: string
  variants: Variant[]
  assets: Map<string, string>
}

export interface IndexVersion {
  version: string
  tag: string
  publishedAt: string | null
  prerelease: boolean
  notesUrl: string | null
  variants: Variant[]
}

export interface FirmwareIndex {
  generatedAt: string
  latest: string | null
  versions: IndexVersion[]
}

/** `v2026.12.0` -> `2026.12.0`; null for anything that is not a Zat release tag. */
export function versionFromTag(tag: string): string | null {
  if (!tag.startsWith('v')) return null
  const version = tag.slice(1)
  return isValidVersion(version) ? version : null
}

export function manifestAssetName(version: string, variant: Variant): string {
  return `zat-${version}-${variant}-manifest.json`
}

export function partAssetName(version: string, variant: Variant, key: string): string {
  return `zat-${version}-${variant}-${key}.bin`
}

/** Strip the `zat-<version>-<variant>-` prefix from an asset name. */
export function strippedName(assetName: string, version: string, variant: Variant): string {
  const prefix = `zat-${version}-${variant}-`
  return assetName.startsWith(prefix) ? assetName.slice(prefix.length) : assetName
}

/**
 * Choose the newest `limit` non-draft releases that carry at least one Zat
 * manifest asset. Pre-releases are kept and flagged.
 */
export function selectFirmwareReleases(
  releases: readonly GhRelease[],
  limit = FIRMWARE_RELEASE_LIMIT,
): SelectedRelease[] {
  const picked: SelectedRelease[] = []
  for (const rel of releases) {
    if (rel.draft) continue
    const version = versionFromTag(rel.tag_name)
    if (!version) continue
    const assets = new Map<string, string>()
    for (const a of rel.assets) assets.set(a.name, a.browser_download_url)
    const variants = (['receiver', 'transmitter', 'transmitter-test'] as const).filter((v) =>
      assets.has(manifestAssetName(version, v)),
    )
    if (variants.length === 0) continue
    picked.push({
      version,
      tag: rel.tag_name,
      publishedAt: rel.published_at,
      prerelease: rel.prerelease,
      notesUrl: rel.html_url,
      variants,
      assets,
    })
  }
  picked.sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0
    return tb - ta
  })
  return picked.slice(0, limit)
}

/** Parse `sha  filename` lines (sha256sum format). */
export function parseSha256Sums(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-f]{64})\s+\*?(\S+)\s*$/.exec(line.trim())
    if (m) out.set(m[2] ?? '', m[1] ?? '')
  }
  return out
}

/**
 * Rewrite manifest paths to the stripped names used under public/firmware, so
 * the manifest and the parts it points at live in the same folder.
 */
export function stripManifestPaths(
  manifest: ZatManifest,
  version: string,
  variant: Variant,
): ZatManifest {
  const strip = (p: string): string => strippedName(p, version, variant)
  return {
    ...manifest,
    builds: manifest.builds.map((b) => ({
      ...b,
      parts: b.parts.map((p) => ({ ...p, path: strip(p.path) })),
    })),
    zat: {
      ...manifest.zat,
      merged: { ...manifest.zat.merged, path: strip(manifest.zat.merged.path) },
      parts: manifest.zat.parts.map((p) => ({ ...p, path: strip(p.path) })),
    },
  }
}

/** Check that a manifest's version and variant agree with the release it came from. */
export function assertManifestIdentity(
  manifest: ZatManifest,
  version: string,
  variant: Variant,
): void {
  if (manifest.version !== version) {
    throw new Error(`manifest version ${manifest.version} does not match release ${version}`)
  }
  if (manifest.zat.variant !== variant) {
    throw new Error(
      `manifest variant ${manifest.zat.variant} does not match asset variant ${variant}`,
    )
  }
}

export function emptyIndex(generatedAt: string): FirmwareIndex {
  return { generatedAt, latest: null, versions: [] }
}

/**
 * Build index.json. `latest` is the newest non-pre-release, falling back to the
 * newest entry. The list keeps the order given (newest first).
 */
export function buildIndex(entries: readonly IndexVersion[], generatedAt: string): FirmwareIndex {
  if (entries.length === 0) return emptyIndex(generatedAt)
  const stable = entries.find((e) => !e.prerelease)
  return {
    generatedAt,
    latest: (stable ?? entries[0])?.version ?? null,
    versions: entries.map((e) => ({ ...e })),
  }
}
