// Flash orchestration without React: index and manifest loading, hash-checked downloads.
import { classifyError } from './esp'
import type { ErrorKind } from './machine'
import {
  partsForMode,
  validateManifest,
  type FlashMode,
  type FlashPart,
  type Variant,
  type ZatManifest,
} from './manifest'
import type { WritePart } from './esp'
import { hashMatches } from './sha256'

export interface FirmwareVersion {
  version: string
  tag: string
  publishedAt: string
  prerelease: boolean
  variants: string[]
}

export interface FirmwareIndex {
  latest: string | null
  versions: FirmwareVersion[]
}

export class DownloadError extends Error {
  constructor(
    readonly kind: ErrorKind,
    message: string,
  ) {
    super(message)
    this.name = 'DownloadError'
  }
}

/** Reads /firmware/index.json. A missing file (the SPA fallback returns HTML) yields an empty index. */
export async function loadIndex(fetchFn: typeof fetch = fetch): Promise<FirmwareIndex> {
  const res = await fetchFn('/firmware/index.json', { cache: 'no-cache' })
  if (!res.ok) return { latest: null, versions: [] }
  try {
    const body = (await res.json()) as Partial<FirmwareIndex>
    const versions = Array.isArray(body.versions) ? body.versions : []
    return { latest: body.latest ?? null, versions }
  } catch {
    return { latest: null, versions: [] }
  }
}

export async function loadManifest(
  version: string,
  variant: Variant,
  fetchFn: typeof fetch = fetch,
): Promise<ZatManifest> {
  const res = await fetchFn(`/firmware/${version}/${variant}/manifest.json`, { cache: 'no-cache' })
  if (!res.ok)
    throw new DownloadError('downloadFailed', `manifest request failed (${String(res.status)})`)
  return validateManifest(await res.json())
}

/** Downloads each part and checks its SHA-256 against the manifest before anything is written. */
export async function downloadParts(
  version: string,
  variant: Variant,
  parts: readonly FlashPart[],
  fetchFn: typeof fetch = fetch,
): Promise<WritePart[]> {
  const out: WritePart[] = []
  for (const part of parts) {
    const res = await fetchFn(`/firmware/${version}/${variant}/${part.path}`)
    if (!res.ok)
      throw new DownloadError(
        'downloadFailed',
        `${part.path} request failed (${String(res.status)})`,
      )
    const data = new Uint8Array(await res.arrayBuffer())
    if (data.length !== part.size) {
      throw new DownloadError(
        'hashMismatch',
        `${part.path} is ${String(data.length)} bytes, manifest says ${String(part.size)}`,
      )
    }
    if (!(await hashMatches(data, part.sha256))) {
      throw new DownloadError(
        'hashMismatch',
        `${part.path} failed its SHA-256 check. Nothing was written.`,
      )
    }
    out.push({ path: part.path, offset: part.offset, data })
  }
  return out
}

/** Plan for a flash: which parts to write for the chosen mode, from an already validated manifest. */
export function planFlash(manifest: ZatManifest, mode: FlashMode): FlashPart[] {
  return partsForMode(manifest, mode)
}

export { classifyError }
