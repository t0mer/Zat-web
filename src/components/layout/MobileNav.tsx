import { EllipsisVertical } from 'lucide-react'
import { useState } from 'react'
import { MOBILE_MORE, MOBILE_PRIMARY } from '../../lib/nav'
import { cn } from '../../lib/utils'
import { Sheet } from '../ui/sheet'
import { NavList } from './NavList'
import { NavLink } from 'react-router'

/** Bottom navigation for < 768 px: four primary pages plus a "More" sheet. */
export function MobileNav() {
  const [moreOpen, setMoreOpen] = useState(false)

  return (
    <nav
      aria-label="Primary"
      className="border-border bg-background/90 fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-5">
        {MOBILE_PRIMARY.map(({ to, label, icon: Icon }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                cn(
                  'focus-visible:outline-ring flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] focus-visible:outline-2',
                  isActive ? 'text-foreground font-semibold' : 'text-muted-foreground',
                )
              }
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => {
              setMoreOpen(true)
            }}
            className="text-muted-foreground focus-visible:outline-ring flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] focus-visible:outline-2"
          >
            <EllipsisVertical className="h-5 w-5" aria-hidden="true" />
            <span>More</span>
          </button>
        </li>
      </ul>
      <Sheet open={moreOpen} onOpenChange={setMoreOpen} side="bottom" title="More pages">
        <NavList
          items={MOBILE_MORE}
          onNavigate={() => {
            setMoreOpen(false)
          }}
        />
      </Sheet>
    </nav>
  )
}
