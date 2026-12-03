/**
 * Thin wrapper around the gh CLI for release lookups and downloads. Every call
 * resolves (never rejects) with the exit code and output, so callers decide what
 * an error means.
 */
import { execFile } from 'node:child_process'
import { manifestAssetName, versionFromTag } from './releaseIndex'
import type { Variant } from './manifest'

export interface GhResult {
  code: number
  stdout: string
  stderr: string
}

export function gh(args: string[]): Promise<GhResult> {
  return new Promise((resolvePromise) => {
    execFile('gh', args, { maxBuffer: 16 << 20 }, (err, stdout, stderr) => {
      if (!err) {
        resolvePromise({ code: 0, stdout: stdout, stderr: stderr })
        return
      }
      const code = typeof err.code === 'number' ? err.code : -1
      resolvePromise({ code, stdout: stdout, stderr: stderr || err.message })
    })
  })
}

export type ReleaseState = 'exists' | 'missing' | 'unknown'

/** Whether a GitHub release exists for `tag`. 'unknown' when gh cannot answer (not installed, not authenticated). */
export async function releaseState(tag: string): Promise<{ state: ReleaseState; detail: string }> {
  const r = await gh(['release', 'view', tag, '--json', 'tagName'])
  if (r.code === 0) return { state: 'exists', detail: '' }
  if (/not found|could not find|release not found/i.test(r.stderr))
    return { state: 'missing', detail: '' }
  return { state: 'unknown', detail: r.stderr.trim() }
}

/** Newest release (not the excluded version) that has a manifest for `variant`. */
export async function findReleaseWithVariant(
  variant: Variant,
  excludeVersion: string,
): Promise<{ version: string; tag: string } | null> {
  const list = await gh([
    'release',
    'list',
    '--exclude-drafts',
    '--limit',
    '30',
    '--json',
    'tagName',
  ])
  if (list.code !== 0) throw new Error(`gh release list failed: ${list.stderr.trim()}`)
  const tags = (JSON.parse(list.stdout) as Array<{ tagName: string }>).map((r) => r.tagName)
  for (const tag of tags) {
    const version = versionFromTag(tag)
    if (!version || version === excludeVersion) continue
    const view = await gh(['release', 'view', tag, '--json', 'assets'])
    if (view.code !== 0) continue
    const assets = (JSON.parse(view.stdout) as { assets: Array<{ name: string }> }).assets.map(
      (a) => a.name,
    )
    if (assets.includes(manifestAssetName(version, variant))) return { version, tag }
  }
  return null
}

export async function downloadAsset(tag: string, name: string, dir: string): Promise<void> {
  const r = await gh(['release', 'download', tag, '--pattern', name, '--dir', dir, '--clobber'])
  if (r.code !== 0) throw new Error(`downloading ${name} from ${tag} failed: ${r.stderr.trim()}`)
}
