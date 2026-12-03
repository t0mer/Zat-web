#!/usr/bin/env tsx
/* eslint-disable @typescript-eslint/restrict-template-expressions -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * fw:import: validate Arduino IDE builds for the three Zat variants, stage the
 * release assets under .release/<version>/, and (with --publish) create or
 * update the GitHub release. See spec 6.2 in CLAUDE.md.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { isValidVersion, VARIANTS, PART_KEYS } from './lib/manifest'
import { gh, releaseState } from './lib/gh'
import { buildVariants, carryForward, stageRelease } from './lib/pipeline'
import { SITE_ROOT, confirm, discoverVariantDirs, gitState, zatRepoPath } from './lib/io'
import { manifestAssetName } from './lib/releaseIndex'
import { EspImageError } from './lib/espImage'
import type { BuiltVariant } from './lib/variantBuild'

const USAGE = `Usage: npm run fw:import -- --version <YYYY.M.PATCH> --from <dir> [options]

Validates Arduino IDE exports and stages the release assets in .release/<version>/.

Options:
  --version <v>        Release version, YYYY.M.PATCH with no leading month zero (required)
  --from <dir>         Folder with receiver/, transmitter/, transmitter-test/ subfolders
  --variant <n=dir>    Explicit build folder for one variant (repeatable; overrides --from)
  --prerelease         Mark the GitHub release as a pre-release
  --notes <file>       Release notes (Markdown); the flash link line is appended
  --publish            Create or update the GitHub release with gh (otherwise print the command)
  --replace            Allow an existing release v<version>; uploads with --clobber
  --carry-forward      Reuse a missing variant from the newest other release
  --yes                Skip the y/N confirmation of pairing defaults
  --dry-run            Validate and print everything; write nothing and publish nothing
  -h, --help           Show this help

Environment:
  ZAT_REPO             Firmware checkout (default ../Zat relative to the site root)
  SITE_ORIGIN          Site URL used in the flash link line, e.g. https://example.invalid
`

interface Options {
  version?: string
  from?: string
  variant?: string[]
  prerelease?: boolean
  notes?: string
  publish?: boolean
  replace?: boolean
  'carry-forward'?: boolean
  yes?: boolean
  'dry-run'?: boolean
  help?: boolean
}

function fail(message: string): never {
  throw new Error(message)
}

function warn(message: string): void {
  console.warn(`WARN  ${message}`)
}

function printDefaults(built: readonly BuiltVariant[]): void {
  console.log('\nPairing defaults read from the committed config.h (both boards must match):')
  for (const b of built) {
    const d = b.manifest.zat.defaults
    console.log(
      `  ${b.variant.padEnd(18)} network=${d.networkId} channel=${d.channel} (${(850.15 + parseInt(d.channel, 16)).toFixed(2)} MHz) level=${d.level} power=${d.powerDbm} dBm`,
    )
  }
}

function flashLine(version: string): string | null {
  const origin = process.env['SITE_ORIGIN']
  if (!origin) return null
  return `Flash from your browser: ${origin.replace(/\/+$/, '')}/flash?v=${version}`
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    args: process.argv.slice(2),
    options: {
      version: { type: 'string' },
      from: { type: 'string' },
      variant: { type: 'string', multiple: true },
      prerelease: { type: 'boolean' },
      notes: { type: 'string' },
      publish: { type: 'boolean' },
      replace: { type: 'boolean' },
      'carry-forward': { type: 'boolean' },
      yes: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
    strict: true,
  }) as { values: Options }

  if (values.help) {
    console.log(USAGE)
    return
  }
  const version = values.version ?? fail('--version is required')
  if (!isValidVersion(version))
    fail(`--version "${version}" must be YYYY.M.PATCH with no leading zero on the month`)
  if (!values.from && (values.variant ?? []).length === 0)
    fail('give --from <dir> or --variant <name>=<dir>')

  const tag = `v${version}`
  const dryRun = values['dry-run'] === true
  const zatRepo = zatRepoPath()
  const { dirs, unknownSubfolders } = discoverVariantDirs(values.from, values.variant ?? [])
  for (const name of unknownSubfolders)
    warn(`ignoring unknown subfolder "${name}" (expected ${VARIANTS.join(', ')})`)
  const missing = VARIANTS.filter((v) => !dirs.has(v))
  if (missing.length > 0)
    warn(
      `missing variants: ${missing.join(', ')}${values['carry-forward'] ? '' : ' (not published; use --carry-forward to reuse them)'}`,
    )

  const release = await releaseState(tag)
  if (release.state === 'exists' && !values.replace) {
    fail(
      `release ${tag} already exists; releases are immutable (pass --replace to overwrite its assets)`,
    )
  }
  if (release.state === 'unknown') {
    if (values.publish) fail(`cannot check release ${tag} with gh: ${release.detail}`)
    warn(`could not check release ${tag} with gh (${release.detail || 'gh unavailable'})`)
  }

  const git = await gitState(zatRepo)
  if (git.dirtySketches.length > 0) {
    warn(
      `uncommitted changes in firmware sketch folders; the build is not reproducible from ${git.commit}:\n  ${git.dirtySketches.join('\n  ')}`,
    )
  }

  const builtAt = new Date().toISOString()
  const built = buildVariants(version, dirs, { zatRepo, commit: git.commit, builtAt })
  for (const b of built) for (const w of b.warnings) warn(w)
  if (missing.length > 0 && values['carry-forward']) {
    for (const name of missing) {
      const carried = await carryForward(version, name)
      if (carried) {
        built.push(carried)
        for (const w of carried.warnings) warn(w)
      } else {
        warn(`no earlier release has ${name}; it is not published`)
      }
    }
  }
  built.sort((a, b) => VARIANTS.indexOf(a.variant) - VARIANTS.indexOf(b.variant))
  console.log(
    `Validated ${built.length} variant(s) for ${tag}: ${built.map((b) => b.variant).join(', ')}`,
  )
  printDefaults(built)

  if (!values.yes) {
    const ok = await confirm('\nAre these pairing defaults correct for this release? [y/N] ')
    if (!ok) fail('aborted; nothing was written')
  }

  const outDir = join(SITE_ROOT, '.release', version)
  let files: string[]
  const notesPath = join(outDir, 'release-notes.md')
  if (!dryRun) {
    files = stageRelease(outDir, version, built)
    const userNotes = values.notes ? readFileSync(values.notes, 'utf8').trimEnd() : ''
    const flash = flashLine(version)
    if (!flash) warn('SITE_ORIGIN is not set; the release notes will have no flash link')
    const body = [userNotes, flash].filter((s) => s && s.length > 0).join('\n\n') + '\n'
    writeFileSync(notesPath, body)
    console.log(`Staged ${files.length} files in ${outDir}`)
  } else {
    files = built.flatMap((b) => [
      ...PART_KEYS.map((k) => `zat-${version}-${b.variant}-${k}.bin`),
      manifestAssetName(version, b.variant),
    ])
    files.push('SHA256SUMS')
    console.log('Dry run: nothing written, nothing published.')
  }

  const fileArgs = files.map((f) => join(outDir, f))
  const exists = release.state === 'exists'
  const ghArgs = exists
    ? ['release', 'upload', tag, ...fileArgs, '--clobber']
    : [
        'release',
        'create',
        tag,
        ...fileArgs,
        '--title',
        `Zat ${version}`,
        '--notes-file',
        notesPath,
        ...(values.prerelease ? ['--prerelease'] : []),
      ]
  console.log(`\ngh ${ghArgs.map((a) => (a.includes(' ') ? JSON.stringify(a) : a)).join(' ')}`)

  if (values.publish && !dryRun) {
    const r = await gh(ghArgs)
    if (r.code !== 0) fail(`gh failed: ${r.stderr.trim()}`)
    console.log(`Published ${tag}.`)
  } else if (!values.publish) {
    console.log('Run the command above, or re-run with --publish.')
  }
}

main().catch((err: unknown) => {
  if (err instanceof EspImageError) console.error(`error [${err.code}]: ${err.message}`)
  else console.error(`error: ${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
})
