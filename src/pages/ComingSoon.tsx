import { Construction } from 'lucide-react'
import { useLocation } from 'react-router'

/** Stand-in for routes whose content is ported in phase 1b. */
export function ComingSoon({ title }: { title: string }) {
  const { pathname } = useLocation()
  return (
    <section className="border-border flex flex-col gap-4 rounded-2xl border border-dashed p-8 text-center">
      <Construction className="text-muted-foreground mx-auto h-8 w-8" aria-hidden="true" />
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="text-muted-foreground text-sm">
        This page is not written yet. It will be ported from the README (<code>{pathname}</code>).
      </p>
    </section>
  )
}
