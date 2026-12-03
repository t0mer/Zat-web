#!/usr/bin/env tsx
/* eslint-disable @typescript-eslint/restrict-template-expressions -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * check-sync (spec 8.3): fail when the site's reference data drifts from the
 * firmware. Reads ZAT_REPO and the site's src/data files. Exits 1 on any FAIL.
 * A data file that does not exist yet is a WARN, not a pass.
 *
 * secrets.h is never read. SETUP_AP_PASSWORD is only compared when it is defined
 * in a checked source, and its value is never printed.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseDefines } from './lib/configH'
import {
  checkAirRates,
  checkCoreVersion,
  checkDefines,
  checkEntityKeys,
  checkSetupAp,
  type CheckResult,
  type DefineRow,
  type SourceText,
} from './lib/checkSync'
import { SITE_ROOT, zatRepoPath } from './lib/io'

const SKETCHES = ['P1LoRaReceiver', 'P1LoRaTransmitter']
const SOURCE_EXT = new Set(['.ino', '.cpp', '.h'])
const SITE_EXT = new Set(['.ts', '.tsx', '.mdx', '.md'])

function listFiles(dir: string, exts: Set<string>, skipNames: Set<string>): string[] {
  if (!existsSync(dir)) return []
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...listFiles(p, exts, skipNames))
    else if (exts.has(extname(e.name)) && !skipNames.has(e.name)) out.push(p)
  }
  return out.sort()
}

function readTexts(paths: string[], root: string): SourceText[] {
  return paths.map((p) => ({ name: p.slice(root.length + 1), text: readFileSync(p, 'utf8') }))
}

async function loadExport<T>(relPath: string, name: string): Promise<T[] | null> {
  const file = join(SITE_ROOT, 'src', 'data', relPath)
  if (!existsSync(file)) return null
  const mod = (await import(pathToFileURL(file).href)) as Record<string, unknown>
  const value = mod[name]
  if (!Array.isArray(value))
    throw new Error(`src/data/${relPath} does not export an array named ${name}`)
  return value as T[]
}

function print(results: CheckResult[]): number {
  let failures = 0
  for (const r of results) {
    const tag = r.status === 'pass' ? 'PASS' : r.status === 'warn' ? 'WARN' : 'FAIL'
    if (r.status === 'fail') failures++
    console.log(`${tag}  ${r.name}: ${r.detail}`)
  }
  return failures
}

async function main(): Promise<number> {
  const zat = zatRepoPath()
  const results: CheckResult[] = []

  const rxConfig = join(zat, 'P1LoRaReceiver', 'config.h')
  const txConfig = join(zat, 'P1LoRaTransmitter', 'config.h')
  if (!existsSync(rxConfig) || !existsSync(txConfig)) {
    console.error(`FAIL  firmware config.h not found under ${zat} (set ZAT_REPO)`)
    return 1
  }
  const rxText = readFileSync(rxConfig, 'utf8')
  const txText = readFileSync(txConfig, 'utf8')

  const firmwarePaths = SKETCHES.flatMap((s) =>
    listFiles(join(zat, s), SOURCE_EXT, new Set(['secrets.h'])),
  )
  const firmware = readTexts(firmwarePaths, zat)
  const receiverSources = readTexts(
    listFiles(join(zat, 'P1LoRaReceiver'), SOURCE_EXT, new Set(['secrets.h'])),
    zat,
  )
  const siteRoot = join(SITE_ROOT, 'src')
  const siteTexts = existsSync(siteRoot)
    ? listFiles(siteRoot, SITE_EXT, new Set()).map((p) => readFileSync(p, 'utf8'))
    : null
  const setupFiles = listFiles(join(siteRoot, 'content'), SITE_EXT, new Set()).filter((p) =>
    p.includes('setup'),
  )
  const setupPage = setupFiles.length > 0 ? readFileSync(setupFiles[0] ?? '', 'utf8') : null

  const defines = await loadExport<DefineRow>('config.ts', 'CONFIG_DEFINES')
  if (defines) {
    results.push(...checkDefines(parseDefines(txText), parseDefines(rxText), defines))
  } else {
    results.push({
      name: 'config defines',
      status: 'warn',
      detail: 'src/data/config.ts (CONFIG_DEFINES) not found; skipped',
    })
  }

  const airRates = await loadExport<{ level: number; modulation: string; bps: number }>(
    'airRates.ts',
    'AIR_RATES',
  )
  if (airRates) {
    results.push(...checkAirRates(rxText, airRates))
  } else {
    results.push({
      name: 'air-rate table',
      status: 'warn',
      detail: 'src/data/airRates.ts (AIR_RATES) not found; skipped',
    })
  }

  const entities = await loadExport<{ key: string }>('entities.ts', 'ENTITIES')
  if (entities) {
    results.push(
      ...checkEntityKeys(
        receiverSources,
        entities.map((e) => e.key),
      ),
    )
  } else {
    results.push({
      name: 'entity keys',
      status: 'warn',
      detail: 'src/data/entities.ts (ENTITIES) not found; skipped',
    })
  }

  results.push(...checkSetupAp(firmware, setupPage))
  results.push(...checkCoreVersion(firmware, siteTexts))

  const failures = print(results)
  console.log(
    failures === 0 ? '\ncheck-sync: no mismatches.' : `\ncheck-sync: ${failures} mismatch(es).`,
  )
  return failures === 0 ? 0 : 1
}

main().then(
  (code) => {
    process.exitCode = code
  },
  (err: unknown) => {
    console.error(`check-sync: ${err instanceof Error ? err.message : String(err)}`)
    process.exitCode = 1
  },
)
