#!/usr/bin/env tsx
/* eslint-disable @typescript-eslint/restrict-template-expressions -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * fw:local: the same validation as fw:import, writing straight into
 * public/firmware/0.0.0-local/<variant>/ for testing the flasher before any
 * release exists. Creates nothing on GitHub.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { LOCAL_VERSION, VARIANTS } from './lib/manifest'
import { buildVariants, writeLocalVariant } from './lib/pipeline'
import { SITE_ROOT, discoverVariantDirs, gitState, zatRepoPath } from './lib/io'
import { buildIndex, type FirmwareIndex, type IndexVersion } from './lib/releaseIndex'
import { EspImageError } from './lib/espImage'

const USAGE = `Usage: npm run fw:local -- --from <dir> [--variant <name>=<dir>]

Validates Arduino IDE builds exactly like fw:import and writes them to
public/firmware/${LOCAL_VERSION}/<variant>/ (no GitHub release, no .release/ output).

Options:
  --from <dir>         Folder with receiver/, transmitter/, transmitter-test/ subfolders
  --variant <n=dir>    Explicit build folder for one variant (repeatable)
  -h, --help           Show this help

Environment:
  ZAT_REPO             Firmware checkout (default ../Zat relative to the site root)
`

function readIndex(path: string): FirmwareIndex | null {
  if (!existsSync(path)) return null
  return JSON.parse(readFileSync(path, 'utf8')) as FirmwareIndex
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      from: { type: 'string' },
      variant: { type: 'string', multiple: true },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  })
  if (values.help) {
    console.log(USAGE)
    return
  }
  if (!values.from && (values.variant ?? []).length === 0) {
    throw new Error('give --from <dir> or --variant <name>=<dir>')
  }
  const { dirs, unknownSubfolders } = discoverVariantDirs(values.from, values.variant ?? [])
  for (const name of unknownSubfolders) console.warn(`WARN  ignoring unknown subfolder "${name}"`)
  const missing = VARIANTS.filter((v) => !dirs.has(v))
  if (missing.length > 0) console.warn(`WARN  missing variants: ${missing.join(', ')}`)

  const zatRepo = zatRepoPath()
  const git = await gitState(zatRepo)
  const built = buildVariants(LOCAL_VERSION, dirs, {
    zatRepo,
    commit: git.commit,
    builtAt: new Date().toISOString(),
  })
  const outRoot = join(SITE_ROOT, 'public', 'firmware')
  for (const b of built) {
    for (const w of b.warnings) console.warn(`WARN  ${w}`)
    writeLocalVariant(join(outRoot, LOCAL_VERSION, b.variant), b)
    console.log(
      `Wrote public/firmware/${LOCAL_VERSION}/${b.variant}/ (${b.manifest.zat.defaults.networkId} ch ${b.manifest.zat.defaults.channel})`,
    )
  }

  // Keep the other entries of index.json; the local build goes first and is flagged as a pre-release.
  const indexPath = join(outRoot, 'index.json')
  const existing = readIndex(indexPath)
  const others: IndexVersion[] = (existing?.versions ?? []).filter(
    (v) => v.version !== LOCAL_VERSION,
  )
  const local: IndexVersion = {
    version: LOCAL_VERSION,
    tag: LOCAL_VERSION,
    publishedAt: null,
    prerelease: true,
    notesUrl: null,
    variants: built.map((b) => b.variant),
  }
  const index = buildIndex([local, ...others], new Date().toISOString())
  if (existing?.latest && existing.latest !== LOCAL_VERSION) index.latest = existing.latest
  writeFileSync(indexPath, JSON.stringify(index, null, 2) + '\n')
  console.log(`Updated public/firmware/index.json (latest ${index.latest}).`)
}

main().catch((err: unknown) => {
  if (err instanceof EspImageError) console.error(`error [${err.code}]: ${err.message}`)
  else console.error(`error: ${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
})
