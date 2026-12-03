import { Monitor, Moon, Sun } from 'lucide-react'
import { useTheme } from '../lib/use-theme'
import type { ThemeMode } from '../lib/theme'
import { Button } from './ui/button'

const LABELS: Record<ThemeMode, string> = {
  system: 'Theme: follow system',
  light: 'Theme: light',
  dark: 'Theme: dark',
}

const ICONS: Record<ThemeMode, typeof Sun> = { system: Monitor, light: Sun, dark: Moon }

export function ThemeToggle() {
  const { mode, cycle } = useTheme()
  const Icon = ICONS[mode]
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={cycle}
      aria-label={LABELS[mode]}
      title={LABELS[mode]}
    >
      <Icon className="h-4 w-4" aria-hidden="true" />
    </Button>
  )
}
