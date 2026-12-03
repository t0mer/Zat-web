import { Command } from 'cmdk'
import { useNavigate } from 'react-router'
import { SEARCH_INDEX } from '../../lib/search-index'

interface SearchDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const GROUPS = ['Pages', 'Config', 'Entities', 'Troubleshooting'] as const

/** Command palette over page titles, config defines, entity keys and log patterns. */
export function SearchDialog({ open, onOpenChange }: SearchDialogProps) {
  const navigate = useNavigate()

  const go = (to: string) => {
    onOpenChange(false)
    void navigate(to)
  }

  return (
    <Command.Dialog
      open={open}
      onOpenChange={onOpenChange}
      label="Search Zat"
      className="border-border bg-card text-card-foreground fixed top-[15vh] left-1/2 z-50 w-[min(92vw,36rem)] -translate-x-1/2 overflow-hidden rounded-2xl border shadow-md"
    >
      <Command.Input
        placeholder="Search pages, config, entities, log messages…"
        className="border-border h-12 w-full border-b bg-transparent px-4 text-sm outline-none"
      />
      <Command.List className="max-h-[60vh] overflow-y-auto p-2">
        <Command.Empty className="text-muted-foreground px-3 py-6 text-center text-sm">
          No matches.
        </Command.Empty>
        {GROUPS.map((group) => {
          const items = SEARCH_INDEX.filter((e) => e.group === group)
          return (
            <Command.Group
              key={group}
              heading={group}
              className="text-muted-foreground text-xs [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5"
            >
              {items.map((entry) => (
                <Command.Item
                  key={entry.id}
                  value={`${entry.label} ${entry.keywords}`}
                  onSelect={() => {
                    go(entry.to)
                  }}
                  className="text-foreground aria-selected:bg-muted flex cursor-pointer flex-col rounded-lg px-3 py-2 text-sm"
                >
                  <span className="truncate font-mono text-xs">{entry.label}</span>
                  {entry.group !== 'Pages' && (
                    <span className="text-muted-foreground truncate text-xs">{entry.keywords}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          )
        })}
      </Command.List>
    </Command.Dialog>
  )
}
