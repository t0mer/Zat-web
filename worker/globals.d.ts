// Injected by vite.config.ts `define` at build time.
declare const __APP_VERSION__: string
declare const __BUILT_AT__: string

// Optional secret (`wrangler secret put GITHUB_TOKEN`). Raises the GitHub API rate limit.
interface Env {
  GITHUB_TOKEN?: string
}
