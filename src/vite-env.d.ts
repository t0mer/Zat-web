/// <reference types="vite/client" />

declare const __APP_VERSION__: string
declare const __BUILT_AT__: string

// MDX files compile to React components (see vite.config.ts).
declare module '*.mdx' {
  import type { ComponentType } from 'react'
  const Component: ComponentType
  export default Component
}
