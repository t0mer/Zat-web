import { lazy, type ComponentType, type LazyExoticComponent } from 'react'

/** Route path → lazily loaded MDX page. Each chunk loads only when its route is opened. */
export const DOC_PAGES: Readonly<Record<string, LazyExoticComponent<ComponentType>>> = {
  '/hardware': lazy(() => import('../content/hardware.mdx')),
  '/wiring': lazy(() => import('../content/wiring.mdx')),
  '/setup': lazy(() => import('../content/setup.mdx')),
  '/management': lazy(() => import('../content/management.mdx')),
  '/configuration': lazy(() => import('../content/configuration.mdx')),
  '/home-assistant': lazy(() => import('../content/home-assistant.mdx')),
  '/protocol': lazy(() => import('../content/protocol.mdx')),
  '/security': lazy(() => import('../content/security.mdx')),
  '/troubleshooting': lazy(() => import('../content/troubleshooting.mdx')),
}

/** The flasher page embeds this MDX as its "Build from source" tab. */
export const BuildFromSource = lazy(() => import('../content/build-from-source.mdx'))

export const GITHUB_REPO_URL = 'https://github.com/t0mer/Zat'
