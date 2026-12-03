import { describe, expect, it } from 'vitest'
import {
  isThemeMode,
  nextMode,
  readStoredMode,
  resolveIsDark,
  writeStoredMode,
} from '../src/lib/theme'

function memoryStorage(initial: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  } as unknown as Storage
}

describe('theme resolution', () => {
  it('resolves explicit modes regardless of the OS preference', () => {
    expect(resolveIsDark('dark', false)).toBe(true)
    expect(resolveIsDark('light', true)).toBe(false)
  })

  it('follows the OS preference in system mode', () => {
    expect(resolveIsDark('system', true)).toBe(true)
    expect(resolveIsDark('system', false)).toBe(false)
  })

  it('cycles system → light → dark → system', () => {
    expect(nextMode('system')).toBe('light')
    expect(nextMode('light')).toBe('dark')
    expect(nextMode('dark')).toBe('system')
  })
})

describe('theme persistence', () => {
  it('accepts only known modes', () => {
    expect(isThemeMode('dark')).toBe(true)
    expect(isThemeMode('purple')).toBe(false)
    expect(isThemeMode(null)).toBe(false)
  })

  it('reads a saved mode and ignores garbage', () => {
    expect(readStoredMode(memoryStorage({ 'zat-theme': 'dark' }))).toBe('dark')
    expect(readStoredMode(memoryStorage({ 'zat-theme': 'purple' }))).toBe('system')
  })

  it('falls back to system when storage throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    } as unknown as Storage
    expect(readStoredMode(broken)).toBe('system')
    expect(() => {
      writeStoredMode('dark', broken)
    }).not.toThrow()
  })

  it('round-trips a written mode', () => {
    const storage = memoryStorage()
    writeStoredMode('light', storage)
    expect(readStoredMode(storage)).toBe('light')
  })
})
