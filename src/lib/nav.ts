import {
  Cable,
  Cpu,
  House,
  Lock,
  Package,
  Radio,
  Settings,
  SlidersHorizontal,
  Wifi,
  Wrench,
  Zap,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
}

/** Sidebar order follows section 7.3 of the site spec. */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Home', icon: House },
  { to: '/hardware', label: 'Hardware', icon: Cpu },
  { to: '/wiring', label: 'Wiring', icon: Cable },
  { to: '/flash', label: 'Flash', icon: Zap },
  { to: '/setup', label: 'Setup', icon: Wifi },
  { to: '/management', label: 'Management', icon: Settings },
  { to: '/configuration', label: 'Configuration', icon: SlidersHorizontal },
  { to: '/home-assistant', label: 'Home Assistant', icon: House },
  { to: '/protocol', label: 'Radio protocol', icon: Radio },
  { to: '/security', label: 'Security', icon: Lock },
  { to: '/troubleshooting', label: 'Troubleshooting', icon: Wrench },
  { to: '/releases', label: 'Releases', icon: Package },
]

/** Bottom bar on phones: four primary pages plus "More" (section 7.2). */
export const MOBILE_PRIMARY_PATHS: readonly string[] = ['/', '/hardware', '/flash', '/setup']

export const MOBILE_PRIMARY: readonly NavItem[] = NAV_ITEMS.filter((item) =>
  MOBILE_PRIMARY_PATHS.includes(item.to),
)

export const MOBILE_MORE: readonly NavItem[] = NAV_ITEMS.filter(
  (item) => !MOBILE_PRIMARY_PATHS.includes(item.to),
)
