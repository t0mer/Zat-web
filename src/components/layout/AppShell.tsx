import { useState } from 'react'
import { Outlet } from 'react-router'
import { MobileNav } from './MobileNav'
import { NavList } from './NavList'
import { Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { Sheet } from '../ui/sheet'
import { NAV_ITEMS } from '../../lib/nav'

/** Responsive frame: sidebar (≥1024), drawer (768–1023), bottom bar (<768). */
export function AppShell() {
  const [drawerOpen, setDrawerOpen] = useState(false)

  return (
    <div className="flex min-h-screen flex-col">
      <TopBar
        onOpenDrawer={() => {
          setDrawerOpen(true)
        }}
      />
      <div className="flex flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 px-4 pt-6 pb-24 md:px-6 md:pb-10 lg:px-10">
          <div className="mx-auto w-full max-w-3xl">
            <Outlet />
          </div>
        </main>
      </div>
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen} side="left" title="Navigation">
        <NavList
          items={NAV_ITEMS}
          onNavigate={() => {
            setDrawerOpen(false)
          }}
        />
      </Sheet>
      <MobileNav />
    </div>
  )
}
