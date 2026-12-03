/**
 * Worker entry. Only /api/* reaches this code (run_worker_first); everything else
 * is served from static assets by the platform.
 */
import { handleReleases } from './github'

const json = (body: unknown, init: ResponseInit = {}): Response => {
  const headers = new Headers(init.headers)
  headers.set('content-type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify(body), { ...init, headers })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    const isGet = request.method === 'GET' || request.method === 'HEAD'

    switch (url.pathname) {
      case '/api/health':
        if (!isGet) return json({ error: 'method not allowed' }, { status: 405 })
        return json({ ok: true, version: __APP_VERSION__, builtAt: __BUILT_AT__ })
      case '/api/releases':
        if (!isGet) return json({ error: 'method not allowed' }, { status: 405 })
        return handleReleases(url.origin, {
          fetchFn: fetch,
          cache: caches.default,
          repo: env.GITHUB_REPO,
          token: env.GITHUB_TOKEN,
          now: () => Date.now(),
        })
      default:
        return json({ error: 'not found' }, { status: 404 })
    }
  },
} satisfies ExportedHandler<Env>
