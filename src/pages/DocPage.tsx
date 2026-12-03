import { Suspense } from 'react'
import { DocLayout } from '../components/docs/DocLayout'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { DOC_PAGES } from '../lib/docs'
import { useDocumentTitle } from '../lib/use-document-title'

/** Route element for an MDX page. The title is set from the route's nav label. */
export function DocPage({ path, title }: { path: string; title: string }) {
  const Page = DOC_PAGES[path]
  useDocumentTitle(`${title} · Zat`)
  if (!Page) throw new Error(`no MDX page registered for ${path}`)
  return (
    <ErrorBoundary>
      <Suspense fallback={<p className="text-muted-foreground text-sm">Loading…</p>}>
        <DocLayout>
          <Page />
        </DocLayout>
      </Suspense>
    </ErrorBoundary>
  )
}
