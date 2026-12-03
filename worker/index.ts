/**
 * Worker entry. Only /api/* reaches this code (run_worker_first); everything else
 * is served from static assets by the platform.
 */

const json = (body: unknown, init: ResponseInit = {}): Response => {
  const headers = new Headers(init.headers)
  headers.set('content-type', 'application/json; charset=utf-8')
  return new Response(JSON.stringify(body), { ...init, headers })
}

export default {
  fetch(request: Request): Response {
    const { pathname } = new URL(request.url)

    switch (pathname) {
      case '/api/health':
        if (request.method !== 'GET' && request.method !== 'HEAD') {
          return json({ error: 'method not allowed' }, { status: 405 })
        }
        return json({ ok: true, version: __APP_VERSION__, builtAt: __BUILT_AT__ })
      default:
        return json({ error: 'not found' }, { status: 404 })
    }
  },
} satisfies ExportedHandler<Env>
