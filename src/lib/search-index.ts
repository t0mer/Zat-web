import { CONFIG_DEFINES } from '../data/config'
import { ENTITIES } from '../data/entities'
import { TROUBLESHOOTING } from '../data/troubleshooting'
import { NAV_ITEMS } from './nav'

export interface SearchEntry {
  id: string
  label: string
  group: 'Pages' | 'Config' | 'Entities' | 'Troubleshooting'
  to: string
  /** Extra text the palette matches on but does not display. */
  keywords: string
}

/** Built from the typed data at build time. Nothing leaves the browser. */
export const SEARCH_INDEX: readonly SearchEntry[] = [
  ...NAV_ITEMS.map((item) => ({
    id: `page:${item.to}`,
    label: item.label,
    group: 'Pages' as const,
    to: item.to,
    keywords: item.to.slice(1).replace(/-/g, ' '),
  })),
  ...CONFIG_DEFINES.map((d) => ({
    id: `config:${d.define}`,
    label: d.define,
    group: 'Config' as const,
    to: '/configuration',
    keywords: d.description,
  })),
  ...ENTITIES.map((e) => ({
    id: `entity:${e.key}`,
    label: e.key,
    group: 'Entities' as const,
    to: '/home-assistant',
    keywords: `${e.name} ${e.description}`,
  })),
  ...TROUBLESHOOTING.map((t) => ({
    id: `trouble:${t.id}`,
    label: t.logPattern,
    group: 'Troubleshooting' as const,
    to: `/troubleshooting#${t.id}`,
    keywords: t.cause,
  })),
]
