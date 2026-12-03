/** GitHub releases proxy with a Cache API cache (spec 5.2). */

export interface ReleaseSummary {
  tag: string
  name: string
  publishedAt: string
  htmlUrl: string
  bodyMarkdown: string
  prerelease: boolean
}

/** Fields of GitHub's release JSON that we read. Anything else is ignored. */
interface GitHubRelease {
  tag_name?: unknown
  name?: unknown
  published_at?: unknown
  html_url?: unknown
  body?: unknown
  prerelease?: unknown
  draft?: unknown
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '')

/** Maps GitHub's release list to the public shape. Drafts and malformed entries are dropped. */
export function toReleaseSummaries(raw: unknown): ReleaseSummary[] {
  if (!Array.isArray(raw)) return []
  const out: ReleaseSummary[] = []
  for (const entry of raw as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue
    const item = entry as GitHubRelease
    if (item.draft === true) continue
    const tag = str(item.tag_name)
    if (!tag) continue
    out.push({
      tag,
      name: str(item.name) || tag,
      publishedAt: str(item.published_at),
      htmlUrl: str(item.html_url),
      bodyMarkdown: str(item.body),
      prerelease: item.prerelease === true,
    })
  }
  return out
}

/** Short TTL for fresh data, longer TTL so a stale copy can serve when GitHub is down. */
export const FRESH_SECONDS = 600
export const STALE_MAX_SECONDS = 86_400
export const CACHE_KEY_PATH = '/api/releases'

export interface ReleasesDeps {
  fetchFn: typeof fetch
  cache: Pick<Cache, 'match' | 'put'>
  repo: string
  token?: string
  now: () => number
}

/** Serves /api/releases: fresh cache, then upstream, then stale cache, then 502. */
export async function handleReleases(origin: string, deps: ReleasesDeps): Promise<Response> {
  const key = new Request(new URL(CACHE_KEY_PATH, origin).toString())
  const cached = await deps.cache.match(key)
  const cachedAt = cached ? Number(cached.headers.get('x-cached-at') ?? '0') : 0
  if (cached && deps.now() - cachedAt < FRESH_SECONDS * 1000) {
    return cached
  }

  try {
    const headers: Record<string, string> = {
      accept: 'application/vnd.github+json',
      'user-agent': 'zat-web',
    }
    if (deps.token) headers.authorization = `Bearer ${deps.token}`
    const upstream = await deps.fetchFn(
      `https://api.github.com/repos/${deps.repo}/releases?per_page=20`,
      { headers },
    )
    if (!upstream.ok) throw new Error(`github responded ${String(upstream.status)}`)
    const releases = toReleaseSummaries(await upstream.json())
    const response = jsonResponse(releases, deps.now())
    await deps.cache.put(key, response.clone())
    return response
  } catch {
    if (cached) return cached
    return new Response(JSON.stringify({ error: 'releases unavailable' }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    })
  }
}

function jsonResponse(body: unknown, cachedAt: number): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': `public, s-maxage=${String(FRESH_SECONDS)}, stale-while-revalidate=3600`,
      'x-cached-at': String(cachedAt),
    },
  })
}
