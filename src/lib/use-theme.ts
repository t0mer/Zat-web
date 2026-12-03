import { useCallback, useEffect, useState } from 'react'
import { nextMode, readStoredMode, resolveIsDark, writeStoredMode, type ThemeMode } from './theme'

const DARK_QUERY = '(prefers-color-scheme: dark)'

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(DARK_QUERY).matches
}

/** Keeps the `.dark` class on <html> in sync with the mode, and follows OS changes in "system" mode. */
export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(readStoredMode)
  const [prefersDark, setPrefersDark] = useState(systemPrefersDark)

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY)
    const onChange = (event: MediaQueryListEvent) => {
      setPrefersDark(event.matches)
    }
    media.addEventListener('change', onChange)
    return () => {
      media.removeEventListener('change', onChange)
    }
  }, [])

  const isDark = resolveIsDark(mode, prefersDark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark)
  }, [isDark])

  const cycle = useCallback(() => {
    setMode((current) => {
      const next = nextMode(current)
      writeStoredMode(next)
      return next
    })
  }, [])

  return { mode, isDark, cycle }
}
