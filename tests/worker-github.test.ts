import { describe, expect, it } from 'vitest'
import { handleReleases, toReleaseSummaries, type ReleasesDeps } from '../worker/github'

const RAW = [
  {
    tag_name: 'v2026.12.0',
    name: 'Zat 2026.12.0',
    published_at: '2026-12-01T10:00:00Z',
    html_url: 'https://github.com/t0mer/Zat/releases/tag/v2026.12.0',
    body: 'notes',
    prerelease: false,
    draft: false,
  },
  { tag_name: 'v2026.12.1', draft: true },
  { name: 'no tag' },
  'not an object',
]

function memoryCache() {
  const store = new Map<string, Response>()
  return {
    store,
    match: (req: Request) => Promise.resolve(store.get(req.url)?.clone()),
    put: (req: Request, res: Response) => {
      store.set(req.url, res)
      return Promise.resolve()
    },
  }
}

function deps(
  overrides: Partial<ReleasesDeps> & { fetchFn: ReleasesDeps['fetchFn'] },
): ReleasesDeps {
  return {
    cache: memoryCache(),
    repo: 't0mer/Zat',
    now: () => 1_000_000,
    ...overrides,
  }
}

describe('toReleaseSummaries', () => {
  it('keeps published releases and drops drafts and malformed entries', () => {
    const out = toReleaseSummaries(RAW)
    expect(out.map((r) => r.tag)).toEqual(['v2026.12.0'])
    expect(out[0]?.prerelease).toBe(false)
  })

  it('returns an empty list for a non-array body', () => {
    expect(toReleaseSummaries({ message: 'rate limited' })).toEqual([])
  })
})

describe('handleReleases', () => {
  it('fetches upstream once and serves the cache while fresh', async () => {
    let calls = 0
    const d = deps({
      fetchFn: () => {
        calls++
        return Promise.resolve(new Response(JSON.stringify(RAW), { status: 200 }))
      },
    })
    const first = await handleReleases('https://zat.example', d)
    expect(first.status).toBe(200)
    expect(await first.json()).toHaveLength(1)
    const second = await handleReleases('https://zat.example', d)
    expect(second.status).toBe(200)
    expect(calls).toBe(1)
  })

  it('serves the stale copy when GitHub fails', async () => {
    const cache = memoryCache()
    await handleReleases('https://zat.example', {
      ...deps({
        fetchFn: () => Promise.resolve(new Response(JSON.stringify(RAW), { status: 200 })),
      }),
      cache,
      now: () => 0,
    })
    const later = await handleReleases('https://zat.example', {
      ...deps({ fetchFn: () => Promise.resolve(new Response('nope', { status: 503 })) }),
      cache,
      now: () => 10_000_000,
    })
    expect(later.status).toBe(200)
    expect(await later.json()).toHaveLength(1)
  })

  it('returns 502 when GitHub fails and nothing is cached', async () => {
    const res = await handleReleases('https://zat.example', {
      ...deps({ fetchFn: () => Promise.reject(new Error('offline')) }),
    })
    expect(res.status).toBe(502)
  })

  it('sends the token only when one is configured', async () => {
    const seen: string[] = []
    const fetchFn = ((_: RequestInfo | URL, init?: RequestInit) => {
      seen.push(JSON.stringify(init?.headers))
      return Promise.resolve(new Response('[]', { status: 200 }))
    }) as typeof fetch
    await handleReleases('https://zat.example', deps({ fetchFn, token: 'abc' }))
    expect(seen[0]).toContain('Bearer abc')
  })
})
