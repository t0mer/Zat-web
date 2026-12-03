import { ExternalLink, Zap } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { buttonVariants } from '../components/ui/button'
import { cn } from '../lib/utils'
import { useDocumentTitle } from '../lib/use-document-title'

interface Release {
  tag: string
  name: string
  publishedAt: string
  htmlUrl: string
  bodyMarkdown: string
  prerelease: boolean
}

type State = { status: 'loading' } | { status: 'ready'; releases: Release[] } | { status: 'error' }

export function ReleasesPage() {
  useDocumentTitle('Releases · Zat')
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/releases', { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status))
        const body: unknown = await res.json()
        if (!Array.isArray(body)) throw new Error('unexpected payload')
        setState({ status: 'ready', releases: body as Release[] })
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        console.warn('releases unavailable', err)
        setState({ status: 'error' })
      })
    return () => {
      controller.abort()
    }
  }, [])

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold tracking-tight">Releases</h1>
        <p className="text-muted-foreground">
          Firmware published from the Zat repository. Each release can be flashed straight from this
          site.
        </p>
      </header>

      {state.status === 'loading' && (
        <p className="text-muted-foreground text-sm">Loading releases…</p>
      )}
      {state.status === 'error' && (
        <p role="alert" className="border-border rounded-2xl border p-4 text-sm">
          Release list is unavailable right now. Try again later or see the{' '}
          <a className="underline" href="https://github.com/t0mer/Zat/releases">
            GitHub releases page
          </a>
          .
        </p>
      )}
      {state.status === 'ready' && state.releases.length === 0 && (
        <p className="border-border text-muted-foreground rounded-2xl border border-dashed p-6 text-sm">
          No firmware has been published yet. See{' '}
          <Link className="underline" to="/build-from-source">
            build from source
          </Link>
          .
        </p>
      )}
      {state.status === 'ready' &&
        state.releases.map((release) => (
          <article
            key={release.tag}
            className="border-border bg-card flex flex-col gap-3 rounded-2xl border p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold">{release.name}</h2>
              {release.prerelease && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium">
                  Pre-release
                </span>
              )}
              <time className="text-muted-foreground text-sm" dateTime={release.publishedAt}>
                {formatDate(release.publishedAt)}
              </time>
            </div>
            <pre className="font-sans text-sm whitespace-pre-wrap">{release.bodyMarkdown}</pre>
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/flash?v=${encodeURIComponent(release.tag.replace(/^v/, ''))}`}
                className={cn(buttonVariants({ variant: 'primary', size: 'sm' }))}
              >
                <Zap className="h-4 w-4" aria-hidden="true" />
                Flash this version
              </Link>
              <a
                href={release.htmlUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Release notes
              </a>
            </div>
          </article>
        ))}
    </section>
  )
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' })
}
