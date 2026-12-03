/**
 * Shared build pipeline for fw:import and fw:local: read IDE folders, build and
 * verify each variant, stage release files, and carry a missing variant forward
 * from the newest published release.
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertTestImageDiffers, buildVariant, type BuiltVariant } from './variantBuild'
import { findReleaseWithVariant, downloadAsset } from './gh'
import { DIGESTS, findIdeFiles, loadVariantConfig, readBytes, sha256 } from './io'
import { assertManifestIdentity, partAssetName, manifestAssetName } from './releaseIndex'
import {
  PART_KEYS,
  partFileName,
  verifyVariantFiles,
  type Variant,
  type ZatManifest,
} from './manifest'
import { toHex } from './espImage'

export interface BuildContext {
  zatRepo: string
  commit: string
  builtAt: string
}

export function buildVariants(
  version: string,
  dirs: ReadonlyMap<Variant, string>,
  ctx: BuildContext,
): BuiltVariant[] {
  const built: BuiltVariant[] = []
  for (const [variant, dir] of dirs) {
    const ide = findIdeFiles(dir)
    const cfg = loadVariantConfig(ctx.zatRepo, variant)
    built.push(
      buildVariant(
        variant,
        {
          bootloader: readBytes(ide.bootloader),
          partitions: readBytes(ide.partitions),
          app: readBytes(ide.app),
          merged: readBytes(ide.merged),
        },
        {
          version,
          defaults: cfg.defaults,
          commit: ctx.commit,
          builtAt: ctx.builtAt,
          digests: DIGESTS,
        },
      ),
    )
  }
  const tx = built.find((b) => b.variant === 'transmitter')
  const testBuild = built.find((b) => b.variant === 'transmitter-test')
  if (tx && testBuild) assertTestImageDiffers(tx.files.firmware, testBuild.files.firmware)
  return built
}

/** Download a variant from the newest other release and re-verify it before reuse. */
export async function carryForward(
  version: string,
  variant: Variant,
): Promise<BuiltVariant | null> {
  const src = await findReleaseWithVariant(variant, version)
  if (!src) return null
  const tmp = mkdtempSync(join(tmpdir(), 'zat-carry-'))
  try {
    const manifestName = manifestAssetName(src.version, variant)
    const partNames = PART_KEYS.map((k) => partAssetName(src.version, variant, k))
    for (const name of [manifestName, ...partNames]) await downloadAsset(src.tag, name, tmp)

    const manifest = JSON.parse(readFileSync(join(tmp, manifestName), 'utf8')) as ZatManifest
    assertManifestIdentity(manifest, src.version, variant)
    const files = {} as Record<(typeof PART_KEYS)[number], Uint8Array>
    for (const key of PART_KEYS) {
      files[key] = new Uint8Array(readFileSync(join(tmp, partAssetName(src.version, variant, key))))
    }
    verifyVariantFiles(manifest, files, DIGESTS)
    manifest.version = version
    manifest.zat.carriedFrom = src.version
    return {
      variant,
      files: files,
      manifest,
      warnings: [`${variant} carried forward from ${src.version} (${src.tag})`],
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

/** Write the release set: `zat-<v>-<variant>-<part>.bin`, manifests and SHA256SUMS. */
export function stageRelease(
  outDir: string,
  version: string,
  built: readonly BuiltVariant[],
): string[] {
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })
  const written: string[] = []
  const write = (name: string, data: Uint8Array | string): void => {
    writeFileSync(join(outDir, name), data)
    written.push(name)
  }
  for (const b of built) {
    for (const key of PART_KEYS) {
      write(`zat-${version}-${b.variant}-${key}.bin`, b.files[key])
    }
    write(manifestAssetName(version, b.variant), JSON.stringify(b.manifest, null, 2) + '\n')
  }
  const sums = written
    .slice()
    .sort()
    .map((name) => `${toHex(sha256(readFileSync(join(outDir, name))))}  ${name}`)
    .join('\n')
  write('SHA256SUMS', sums + '\n')
  return written
}

/** Write one variant as plain part names for the local dev site (public/firmware/<ver>/<variant>/). */
export function writeLocalVariant(outDir: string, b: BuiltVariant): void {
  mkdirSync(outDir, { recursive: true })
  for (const key of PART_KEYS) writeFileSync(join(outDir, partFileName(key)), b.files[key])
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(b.manifest, null, 2) + '\n')
}
