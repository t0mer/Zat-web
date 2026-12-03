import { AlertTriangle, Info, Lightbulb, OctagonAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

export type CalloutType = 'info' | 'warning' | 'danger' | 'tip'

const STYLES: Record<CalloutType, { box: string; Icon: typeof Info; label: string }> = {
  info: { box: 'border-secondary/40 bg-secondary/5', Icon: Info, label: 'Note' },
  tip: { box: 'border-primary/40 bg-primary/5', Icon: Lightbulb, label: 'Tip' },
  warning: { box: 'border-amber-500/50 bg-amber-500/5', Icon: AlertTriangle, label: 'Warning' },
  danger: { box: 'border-red-500/50 bg-red-500/5', Icon: OctagonAlert, label: 'Danger' },
}

export function Callout({ type = 'info', children }: { type?: CalloutType; children?: ReactNode }) {
  const { box, Icon, label } = STYLES[type]
  return (
    <aside
      className={cn('my-6 flex gap-3 rounded-2xl border p-4 text-sm shadow-sm', box)}
      aria-label={label}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="flex flex-col gap-2 [&>p]:m-0">
        <span className="sr-only">{label}: </span>
        {children}
      </div>
    </aside>
  )
}
