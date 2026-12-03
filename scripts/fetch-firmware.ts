#!/usr/bin/env tsx
/* eslint-disable @typescript-eslint/restrict-template-expressions -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * fetch-firmware (spec 6.6): download the newest published Zat releases into
 * public/firmware/<version>/<variant>/, verify every part against its manifest
 * and SHA256SUMS, and write public/firmware/index.json. Runs before vite build.
 *
 * No releases (or the repository not visible yet) writes an empty index and
 * succeeds. A release that fails verification fails the build.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DIGESTS, SITE_ROOT } from './lib/io'
import { verifyVariantFiles, PART_KEYS, type ZatManifest } from './lib/manifest'
import {
  FIRMWARE_RELEASE_LIMIT,
  assertManifestIdentity,
  buildIndex,
  emptyIndex,
  manifestAssetName,
  parseSha256Sums,
  partAssetName,
  selectFirmwareReleases,
  stripManifestPaths,
  type GhRelease,
  type IndexVersion,
} from './lib/releaseIndex'
import { toHex } from './lib/espImage'

const REPO = process.env['GITHUB_REPO'] ?? 't0mer/Zat'
const TOKEN = process.env['GITHUB_TOKEN']

function headers(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = {
    'User-Agent': 'zat-web-build',
    Accept: 'application/vnd.github+json',
    ...extra,
  }
  if (TOKEN) h['Authorization'] = `Bearer ${TOKEN}`
  return h
}

async function listReleases(): Promise<GhRelease[]> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=30`, {
    headers: headers(),
  })
  if (res.status === 404) {
    console.warn(`WARN  ${REPO} not found or not visible; publishing an empty firmware index`)
    return []
  }
  if (!res.ok) throw new Error(`GitHub releases request failed: HTTP ${res.status}`)
  return (await res.json()) as GhRelease[]
}

async function download(url: string): Promise<Uint8Array> {
  const res = await fetch(url, { headers: { 'User-Agent': 'zat-web-build' } })
  if (!res.ok) throw new Error(`download failed (HTTP ${res.status}): ${url}`)
  return new Uint8Array(await res.arrayBuffer())
}

async function main(): Promise<void> {
  const outRoot = join(SITE_ROOT, 'public', 'firmware')
  mkdirSync(outRoot, { recursive: true })
  const generatedAt = new Date().toISOString()

  const releases = await listReleases()
  const selected = selectFirmwareReleases(releases, FIRMWARE_RELEASE_LIMIT)

  // Remove version folders that are no longer published (the .gitkeep and index.json are kept).
  const keep = new Set(selected.map((s) => s.version))
  for (const entry of readdirSync(outRoot, { withFileTypes: true })) {
    if (entry.isDirectory() && !keep.has(entry.name))
      rmSync(join(outRoot, entry.name), { recursive: true, force: true })
  }

  if (selected.length === 0) {
    writeFileSync(
      join(outRoot, 'index.json'),
      JSON.stringify(emptyIndex(generatedAt), null, 2) + '\n',
    )
    console.log('No Zat firmware releases yet; wrote an empty index.')
    return
  }

  const entries: IndexVersion[] = []
  for (const rel of selected) {
    const sumsUrl = rel.assets.get('SHA256SUMS')
    const sums = sumsUrl ? parseSha256Sums(new TextDecoder().decode(await download(sumsUrl))) : null
    for (const variant of rel.variants) {
      const where = `${rel.tag} ${variant}`
      const fetchAsset = async (name: string): Promise<Uint8Array> => {
        const url = rel.assets.get(name)
        if (!url) throw new Error(`${where}: release asset ${name} is missing`)
        const bytes = await download(url)
        const listed = sums?.get(name)
        if (listed !== undefined && listed !== toHex(DIGESTS.sha256(bytes))) {
          throw new Error(`${where}: ${name} does not match SHA256SUMS`)
        }
        return bytes
      }

      const manifestRaw = new TextDecoder().decode(
        await fetchAsset(manifestAssetName(rel.version, variant)),
      )
      const manifest = stripManifestPaths(
        JSON.parse(manifestRaw) as ZatManifest,
        rel.version,
        variant,
      )
      try {
        assertManifestIdentity(manifest, rel.version, variant)
      } catch (err) {
        throw new Error(`${where}: ${(err as Error).message}`, { cause: err })
      }
      const files = {} as Record<(typeof PART_KEYS)[number], Uint8Array>
      for (const key of PART_KEYS)
        files[key] = await fetchAsset(partAssetName(rel.version, variant, key))
      try {
        verifyVariantFiles(manifest, files, DIGESTS)
      } catch (err) {
        throw new Error(`${where}: ${(err as Error).message}`, { cause: err })
      }

      const dir = join(outRoot, rel.version, variant)
      mkdirSync(dir, { recursive: true })
      for (const key of PART_KEYS) writeFileSync(join(dir, `${key}.bin`), files[key])
      writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n')
      console.log(`OK    ${where} (${PART_KEYS.length} parts verified)`)
    }
    entries.push({
      version: rel.version,
      tag: rel.tag,
      publishedAt: rel.publishedAt,
      prerelease: rel.prerelease,
      notesUrl: rel.notesUrl,
      variants: rel.variants,
    })
  }

  const index = buildIndex(entries, generatedAt)
  writeFileSync(join(outRoot, 'index.json'), JSON.stringify(index, null, 2) + '\n')
  console.log(
    `Wrote index.json: ${index.versions.length} version(s), latest ${index.latest ?? 'none'}.`,
  )
}

main().catch((err: unknown) => {
  console.error(`fetch-firmware: ${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
})
