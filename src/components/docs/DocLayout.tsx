import { MDXProvider } from '@mdx-js/react'
import { ArrowLeft, ArrowRight, SquarePen } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { NAV_ITEMS } from '../../lib/nav'
import { GITHUB_REPO_URL } from '../../lib/docs'
import { cn } from '../../lib/utils'
import { Callout } from './Callout'
import { Figure } from './Figure'
import {
  AirRateTable,
  ConfigTable,
  EntityTable,
  MqttTopicTable,
  ObisTable,
  PacketMap,
  PinTable,
  TroubleshootingList,
} from './DataComponents'

/** Components available to every .mdx file without an import. */
const MDX_COMPONENTS = {
  Callout,
  Figure,
  ConfigTable,
  AirRateTable,
  PinTable,
  EntityTable,
  MqttTopicTable,
  PacketMap,
  ObisTable,
  TroubleshootingList,
}

/** Wraps MDX output with typography, the component map, and sidebar-order prev/next links. */
export function DocLayout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const index = NAV_ITEMS.findIndex((item) => item.to === pathname)
  const prev = index > 0 ? NAV_ITEMS[index - 1] : undefined
  const next = index >= 0 && index < NAV_ITEMS.length - 1 ? NAV_ITEMS[index + 1] : undefined

  return (
    <article className="[&_p]:text-foreground/90 [&_a]:text-secondary [&_code]:bg-muted [&_pre]:border-border [&_pre]:bg-card flex flex-col gap-4 [&_a]:underline-offset-4 [&_a:hover]:underline [&_code]:rounded [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em] [&_h1]:text-3xl [&_h1]:font-bold [&_h1]:tracking-tight [&_h2]:mt-10 [&_h2]:scroll-mt-20 [&_h2]:text-2xl [&_h2]:font-semibold [&_h3]:mt-6 [&_h3]:scroll-mt-20 [&_h3]:text-lg [&_h3]:font-semibold [&_li]:my-1 [&_ol]:list-decimal [&_ol]:pl-6 [&_p]:leading-relaxed [&_pre]:overflow-x-auto [&_pre]:rounded-2xl [&_pre]:border [&_pre]:p-4 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_ul]:list-disc [&_ul]:pl-6">
      <MDXProvider components={MDX_COMPONENTS}>{children}</MDXProvider>

      <div className="border-border mt-10 flex flex-wrap items-center justify-between gap-3 border-t pt-6 text-sm">
        <a
          href={`${GITHUB_REPO_URL}/blob/main/README.md`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-2"
        >
          <SquarePen className="h-4 w-4" aria-hidden="true" />
          Edit on GitHub
        </a>
      </div>
      <nav aria-label="Pagination" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {prev ? <PageLink to={prev.to} label={prev.label} direction="prev" /> : <span />}
        {next ? <PageLink to={next.to} label={next.label} direction="next" /> : <span />}
      </nav>
    </article>
  )
}

function PageLink({
  to,
  label,
  direction,
}: {
  to: string
  label: string
  direction: 'prev' | 'next'
}) {
  const isNext = direction === 'next'
  return (
    <Link
      to={to}
      className={cn(
        'border-border bg-card flex flex-col gap-1 rounded-2xl border p-4 shadow-sm transition-shadow hover:shadow-md',
        isNext && 'sm:items-end sm:text-right',
      )}
    >
      <span className="text-muted-foreground flex items-center gap-1 text-xs">
        {!isNext && <ArrowLeft className="h-3 w-3" aria-hidden="true" />}
        {isNext ? 'Next' : 'Previous'}
        {isNext && <ArrowRight className="h-3 w-3" aria-hidden="true" />}
      </span>
      <span className="font-medium">{label}</span>
    </Link>
  )
}
