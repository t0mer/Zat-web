import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from './components/layout/AppShell'
import { NAV_ITEMS } from './lib/nav'
import { ComingSoon } from './pages/ComingSoon'
import { DocPage } from './pages/DocPage'
import { FlashPage } from './pages/FlashPage'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'
import { ReleasesPage } from './pages/ReleasesPage'
import { DOC_PAGES } from './lib/docs'

/** Route element for every nav item. Pages that exist are wired; the rest stay placeholders. */
function elementFor(to: string, label: string) {
  if (to === '/flash') return <FlashPage />
  if (to === '/releases') return <ReleasesPage />
  if (DOC_PAGES[to]) return <DocPage path={to} title={label} />
  return <ComingSoon title={label} />
}

const navRoutes: RouteObject[] = NAV_ITEMS.filter((item) => item.to !== '/').map((item) => ({
  path: item.to.slice(1),
  element: elementFor(item.to, item.label),
}))

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Home /> },
      ...navRoutes,
      { path: 'build-from-source', element: <DocPage path="/flash" title="Build from source" /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])
