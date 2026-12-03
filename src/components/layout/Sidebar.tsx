import { ChevronsLeft, ChevronsRight } from 'lucide-react'
import { useState } from 'react'
import { NAV_ITEMS } from '../../lib/nav'
import { cn } from '../../lib/utils'
import { Button } from '../ui/button'
import { NavList } from './NavList'

const COLLAPSED_KEY = 'zat-sidebar-collapsed'

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function writeCollapsed(value: boolean): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, value ? '1' : '0')
  } catch {
    /* storage unavailable: collapse state lasts for this page view only */
  }
}

/** Persistent sidebar for ≥ 1024 px. Collapses to an icon rail; the state is remembered. */
export function Sidebar() {
  const [collapsed, setCollapsed] = useState(readCollapsed)

  const toggle = () => {
    setCollapsed((value) => {
      writeCollapsed(!value)
      return !value
    })
  }

  return (
    <aside
      className={cn(
        'border-border bg-background sticky top-14 hidden h-[calc(100vh-3.5rem)] shrink-0 flex-col justify-between border-r p-3 transition-[width] duration-200 lg:flex',
        collapsed ? 'w-16' : 'w-60',
      )}
      aria-label="Site navigation"
    >
      <NavList items={NAV_ITEMS} collapsed={collapsed} />
      <Button
        variant="ghost"
        size="sm"
        onClick={toggle}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className="justify-center"
      >
        {collapsed ? (
          <ChevronsRight className="h-4 w-4" aria-hidden="true" />
        ) : (
          <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
        )}
        {!collapsed && <span>Collapse</span>}
      </Button>
    </aside>
  )
}
