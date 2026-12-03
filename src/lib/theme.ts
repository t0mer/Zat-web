// Theme resolution and persistence. The inline-free bootstrap in public/theme-init.js
// must stay consistent with this file.

export type ThemeMode = 'system' | 'light' | 'dark'

export const THEME_STORAGE_KEY = 'zat-theme'
export const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark']

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark'
}

/** Reads the saved mode, falling back to "system" when storage is unavailable. */
export function readStoredMode(
  storage: Pick<Storage, 'getItem'> | undefined = safeStorage(),
): ThemeMode {
  try {
    const value = storage?.getItem(THEME_STORAGE_KEY)
    return isThemeMode(value) ? value : 'system'
  } catch {
    return 'system'
  }
}

/** Saves the mode. Storage can throw (private mode, disabled cookies); the choice then lasts for the page only. */
export function writeStoredMode(
  mode: ThemeMode,
  storage: Pick<Storage, 'setItem'> | undefined = safeStorage(),
): void {
  try {
    storage?.setItem(THEME_STORAGE_KEY, mode)
  } catch {
    /* ignored: see doc comment */
  }
}

/** Pure resolution of a mode into the dark/light decision. */
export function resolveIsDark(mode: ThemeMode, systemPrefersDark: boolean): boolean {
  if (mode === 'dark') return true
  if (mode === 'light') return false
  return systemPrefersDark
}

/** Next mode in the System → Light → Dark cycle. */
export function nextMode(mode: ThemeMode): ThemeMode {
  const index = THEME_MODES.indexOf(mode)
  return THEME_MODES[(index + 1) % THEME_MODES.length] ?? 'system'
}

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined' ? undefined : localStorage
  } catch {
    return undefined
  }
}
