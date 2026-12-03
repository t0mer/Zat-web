/* eslint-disable @typescript-eslint/restrict-template-expressions, @typescript-eslint/no-unnecessary-condition -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * Pure parsing of the firmware's config.h files. Used by the build scripts to
 * read pairing defaults and by check-sync to compare site data with firmware.
 */

export type Defines = ReadonlyMap<string, string>

export interface ZatDefaults {
  networkId: string
  channel: string
  level: string
  powerDbm: string
}

export interface AirRateRow {
  level: number
  modulation: string
  bps: number
}

/** Collect every `#define NAME value` line. Trailing // comments are stripped. */
export function parseDefines(text: string): Map<string, string> {
  const out = new Map<string, string>()
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*#define\s+([A-Za-z_]\w*)\s+(.+?)\s*(?:\/\/.*)?$/.exec(line)
    if (m) out.set(m[1] ?? '', m[2] ?? '')
  }
  return out
}

/**
 * Normalise a C literal for comparison: drops quotes, integer suffixes and
 * converts hex and decimal integers to plain decimal strings.
 */
export function normalizeValue(raw: string): string {
  let v = raw.trim()
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1)
  v = v.replace(/(?<=\d)[uUlL]+$/, '')
  if (/^0x[0-9a-f]+$/i.test(v)) return String(parseInt(v, 16))
  if (/^-?\d+$/.test(v)) return String(Number(v))
  return v
}

function requireDefine(defines: Defines, name: string): string {
  const raw = defines.get(name)
  if (raw === undefined) throw new Error(`config.h has no #define ${name}`)
  return normalizeValue(raw)
}

/** Pairing defaults that the manifest records for the site (networkId is 4 hex digits). */
export function defaultsFromDefines(defines: Defines): ZatDefaults {
  const networkNumeric = Number(requireDefine(defines, 'NETWORK_ID'))
  if (!Number.isInteger(networkNumeric) || networkNumeric < 0 || networkNumeric > 0xffff) {
    throw new Error(`NETWORK_ID ${networkNumeric} is outside 0..0xFFFF`)
  }
  return {
    networkId: networkNumeric.toString(16).toUpperCase().padStart(4, '0'),
    channel: requireDefine(defines, 'LR22_CHANNEL'),
    level: requireDefine(defines, 'LR22_LEVEL'),
    powerDbm: requireDefine(defines, 'LR22_POWER_DBM'),
  }
}

/** True when a transmitter config.h has TEST_MODE enabled (a leftover from bench testing). */
export function testModeCommitted(defines: Defines): boolean {
  const raw = defines.get('TEST_MODE')
  return raw !== undefined && normalizeValue(raw) === '1'
}

/** Parse the air-rate comment table in config.h (lines like `0: SF11/125k  336 bps`). */
export function parseAirRateComment(text: string): AirRateRow[] {
  const rows: AirRateRow[] = []
  for (const m of text.matchAll(/(\d):\s*SF(\d+)\/(\d+)k\s+(\d+)\s*bps/g)) {
    rows.push({ level: Number(m[1]), modulation: `SF${m[2]}/${m[3]}k`, bps: Number(m[4]) })
  }
  return rows
}
