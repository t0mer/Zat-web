import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/utils'

interface SheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  side: 'left' | 'bottom'
  title: string
  children: ReactNode
}

/** Off-canvas panel built on Radix Dialog: focus trap, Escape to close, aria wiring. */
export function Sheet({ open, onOpenChange, side, title, children }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="motion-safe:animate-in motion-safe:fade-in-0 fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          className={cn(
            'bg-card text-card-foreground fixed z-50 flex flex-col gap-4 p-6 shadow-md focus:outline-none',
            side === 'left' && 'border-border inset-y-0 left-0 w-72 max-w-[85vw] border-r',
            side === 'bottom' &&
              'border-border inset-x-0 bottom-0 max-h-[80vh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]',
          )}
        >
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-base font-semibold">{title}</Dialog.Title>
            <Dialog.Close
              className="text-muted-foreground hover:bg-muted focus-visible:outline-ring rounded-lg p-2 focus-visible:outline-2"
              aria-label="Close"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="sr-only">{title} navigation</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
