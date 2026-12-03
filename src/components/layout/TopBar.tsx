import { Menu, Search, Zap } from 'lucide-react'
import { GitHubIcon } from '../ui/github-icon'
import { Link } from 'react-router'
import { ThemeToggle } from '../theme-toggle'
import { Button, buttonVariants } from '../ui/button'
import { cn } from '../../lib/utils'

interface TopBarProps {
  onOpenDrawer: () => void
  onOpenSearch: () => void
}

export const GITHUB_URL = 'https://github.com/t0mer/Zat'

/** Sticky header with search, theme, GitHub link and the primary flash action. */
export function TopBar({ onOpenDrawer, onOpenSearch }: TopBarProps) {
  return (
    <header className="border-border bg-background/80 sticky top-0 z-20 border-b backdrop-blur">
      <div className="flex h-14 items-center gap-2 px-4 md:px-6">
        <Button
          variant="ghost"
          size="icon"
          className="hidden md:inline-flex lg:hidden"
          onClick={onOpenDrawer}
          aria-label="Open navigation"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </Button>
        <Link to="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="bg-primary text-primary-foreground flex h-7 w-7 items-center justify-center rounded-lg">
            <Zap className="h-4 w-4" aria-hidden="true" />
          </span>
          <span>Zat</span>
        </Link>

        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              onOpenSearch()
            }}
            aria-label="Search (Ctrl+K)"
            title="Search (Ctrl+K)"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
          </Button>
          <a
            href={GITHUB_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Zat on GitHub (opens in a new tab)"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'icon' }),
              'hidden sm:inline-flex',
            )}
          >
            <GitHubIcon className="h-4 w-4" />
          </a>
          <ThemeToggle />
          <Link
            to="/flash"
            className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'ml-1')}
          >
            <Zap className="h-4 w-4" aria-hidden="true" />
            <span className="hidden sm:inline">Flash firmware</span>
            <span className="sm:hidden">Flash</span>
          </Link>
        </div>
      </div>
    </header>
  )
}
