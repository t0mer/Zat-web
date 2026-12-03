import { NavLink } from 'react-router'
import { cn } from '../../lib/utils'
import type { NavItem } from '../../lib/nav'

interface NavListProps {
  items: readonly NavItem[]
  onNavigate?: () => void
  collapsed?: boolean
}

/** Shared link list for the sidebar, drawer and "More" sheet. */
export function NavList({ items, onNavigate, collapsed = false }: NavListProps) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map(({ to, label, icon: Icon }) => (
        <li key={to}>
          <NavLink
            to={to}
            end={to === '/'}
            onClick={onNavigate}
            title={collapsed ? label : undefined}
            aria-label={collapsed ? label : undefined}
            className={({ isActive }) =>
              cn(
                'focus-visible:outline-ring flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors duration-150 focus-visible:outline-2',
                collapsed && 'justify-center px-0',
                isActive
                  ? 'bg-primary/15 text-foreground font-medium'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">{label}</span>}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}
