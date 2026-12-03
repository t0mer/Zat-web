import { createBrowserRouter, type RouteObject } from 'react-router'
import { AppShell } from './components/layout/AppShell'
import { NAV_ITEMS } from './lib/nav'
import { ComingSoon } from './pages/ComingSoon'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'

// Every route from section 7.3 of the spec. Only Home is real in phase 1a.
const placeholders: RouteObject[] = NAV_ITEMS.filter((item) => item.to !== '/').map((item) => ({
  path: item.to.slice(1),
  element: <ComingSoon title={item.label} />,
}))

export const router = createBrowserRouter([
  {
    element: <AppShell />,
    children: [
      { index: true, element: <Home /> },
      ...placeholders,
      { path: '*', element: <NotFound /> },
    ],
  },
])
