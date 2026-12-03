/* eslint-disable @typescript-eslint/restrict-template-expressions, @typescript-eslint/no-unnecessary-condition -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * Pure comparison logic for check-sync (spec 8.3). The script does the file
 * reads and dynamic imports; everything here works on strings and rows.
 */
import { normalizeValue, parseAirRateComment, type Defines } from './configH'

export type CheckStatus = 'pass' | 'fail' | 'warn'

export interface CheckResult {
  name: string
  status: CheckStatus
  detail: string
}

export interface DefineRow {
  define: string
  txDefault?: string
  rxDefault?: string
}

export interface AirRateData {
  level: number
  modulation: string
  bps: number
}

export interface SourceText {
  name: string
  text: string
}

function summarise(name: string, problems: string[], okDetail: string): CheckResult {
  if (problems.length === 0) return { name, status: 'pass', detail: okDetail }
  return { name, status: 'fail', detail: problems.join('; ') }
}

/** Every site define that exists in config.h must carry the same default on both sides. */
export function checkDefines(tx: Defines, rx: Defines, rows: readonly DefineRow[]): CheckResult[] {
  const problems: string[] = []
  let compared = 0
  const sides: Array<{ label: string; cfg: Defines; key: 'txDefault' | 'rxDefault' }> = [
    { label: 'TX', cfg: tx, key: 'txDefault' },
    { label: 'RX', cfg: rx, key: 'rxDefault' },
  ]
  for (const row of rows) {
    for (const side of sides) {
      const expected = row[side.key]
      const raw = side.cfg.get(row.define)
      if (expected === undefined) {
        if (raw !== undefined)
          problems.push(
            `${row.define}: ${side.label} config.h defines it but data has no ${side.label} default`,
          )
        continue
      }
      if (raw === undefined) {
        problems.push(`${row.define}: not defined in ${side.label} config.h`)
        continue
      }
      compared++
      const actual = normalizeValue(raw)
      const want = normalizeValue(expected)
      if (actual !== want) {
        problems.push(`${row.define}: ${side.label} config.h=${actual} data=${want}`)
      }
    }
  }
  return [summarise('config.h defines', problems, `${compared} defaults match`)]
}

function normalizeModulation(s: string): string {
  const m = /SF\s*(\d+)\D*?(\d+)\s*k/i.exec(s)
  return m ? `SF${m[1]}/${m[2]}k` : s.trim()
}

/** The site air-rate table must match the comment table in config.h, level by level. */
export function checkAirRates(configText: string, rows: readonly AirRateData[]): CheckResult[] {
  const firmware = parseAirRateComment(configText)
  if (firmware.length === 0) {
    return [
      {
        name: 'air-rate table',
        status: 'fail',
        detail: 'no air-rate comment table found in config.h',
      },
    ]
  }
  const problems: string[] = []
  const byLevel = new Map(firmware.map((r) => [r.level, r]))
  for (const row of rows) {
    const fw = byLevel.get(row.level)
    if (!fw) {
      problems.push(`level ${row.level} is not in the config.h table`)
      continue
    }
    if (normalizeModulation(row.modulation) !== fw.modulation || row.bps !== fw.bps) {
      problems.push(
        `level ${row.level}: config.h ${fw.modulation} ${fw.bps} bps, data ${normalizeModulation(row.modulation)} ${row.bps} bps`,
      )
    }
  }
  for (const fw of firmware) {
    if (!rows.some((r) => r.level === fw.level))
      problems.push(`level ${fw.level} missing from site data`)
  }
  return [summarise('air-rate table', problems, `${rows.length} levels match config.h`)]
}

/** Keys of the receiver's entity table, taken from `{"key", "Name", ...}` rows. */
export function extractFirmwareEntityKeys(sources: readonly SourceText[]): Set<string> {
  const keys = new Set<string>()
  for (const src of sources) {
    for (const m of src.text.matchAll(/\{\s*"([a-z0-9_]+)"\s*,\s*"/g)) keys.add(m[1] ?? '')
  }
  return keys
}

/** Every site entity key must appear quoted in the receiver sources. Extra firmware keys only warn. */
export function checkEntityKeys(
  sources: readonly SourceText[],
  siteKeys: readonly string[],
): CheckResult[] {
  const results: CheckResult[] = []
  const missing = siteKeys.filter((k) => !sources.some((s) => s.text.includes(`"${k}"`)))
  results.push(
    summarise(
      'entity keys in site data',
      missing.map((k) => `"${k}" not found in receiver sources`),
      `${siteKeys.length} keys found in receiver sources`,
    ),
  )
  const fwKeys = extractFirmwareEntityKeys(sources)
  const unknown = [...fwKeys].filter((k) => !siteKeys.includes(k))
  if (unknown.length > 0) {
    results.push({
      name: 'entity keys in firmware',
      status: 'warn',
      detail: `not in site data: ${unknown.join(', ')}`,
    })
  }
  return results
}

/** Setup AP patterns must exist in firmware; the password is compared to the setup page without printing it. */
export function checkSetupAp(
  sources: readonly SourceText[],
  setupPage: string | null,
): CheckResult[] {
  const results: CheckResult[] = []
  const all = sources.map((s) => s.text).join('\n')
  const missingPatterns = ['Zat-RX-%04X', 'Zat-TX-%04X'].filter((p) => !all.includes(p))
  results.push(
    summarise(
      'setup AP SSID pattern',
      missingPatterns.map((p) => `firmware has no "${p}" pattern`),
      'Zat-RX-%04X and Zat-TX-%04X present in firmware',
    ),
  )
  const pw = /#define\s+SETUP_AP_PASSWORD\s+"([^"]*)"/.exec(all)
  if (!pw) {
    results.push({
      name: 'setup AP password',
      status: 'warn',
      detail:
        'SETUP_AP_PASSWORD not defined in the checked sources (secrets.h is excluded by policy)',
    })
  } else if (setupPage === null) {
    results.push({
      name: 'setup AP password',
      status: 'warn',
      detail: 'no setup page found to compare against',
    })
  } else {
    const shown = setupPage.includes(pw[1] ?? '\u0000')
    results.push(
      shown
        ? {
            name: 'setup AP password',
            status: 'pass',
            detail: 'setup page shows the firmware password',
          }
        : {
            name: 'setup AP password',
            status: 'fail',
            detail: 'setup page does not show the firmware SETUP_AP_PASSWORD',
          },
    )
  }
  return results
}

/** The sketches must #error below ESP_ARDUINO_VERSION 3.3.12, and the site must say so. */
export function checkCoreVersion(
  sources: readonly SourceText[],
  siteTexts: readonly string[] | null,
): CheckResult[] {
  const results: CheckResult[] = []
  const guard = /ESP_ARDUINO_VERSION_VAL\(\s*3\s*,\s*3\s*,\s*12\s*\)/
  const hasGuard = sources.some((s) => guard.test(s.text))
  results.push(
    hasGuard
      ? {
          name: 'firmware core guard',
          status: 'pass',
          detail: 'ESP_ARDUINO_VERSION_VAL(3, 3, 12) found',
        }
      : {
          name: 'firmware core guard',
          status: 'fail',
          detail: 'no ESP_ARDUINO_VERSION_VAL(3, 3, 12) guard in the sketches',
        },
  )
  if (siteTexts === null) {
    results.push({
      name: 'site minimum core',
      status: 'warn',
      detail: 'no site source found to compare',
    })
  } else {
    const stated = siteTexts.some((t) => t.includes('3.3.12'))
    results.push(
      stated
        ? { name: 'site minimum core', status: 'pass', detail: 'site states 3.3.12' }
        : {
            name: 'site minimum core',
            status: 'fail',
            detail: 'site does not state the minimum core 3.3.12',
          },
    )
  }
  return results
}
