/**
 * Node-side helpers for the firmware and media scripts: paths, digests, IDE
 * folder discovery, config.h loading, read-only git state and a y/N prompt.
 * Only scripts import this module; tests use the pure libraries.
 */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import {
  defaultsFromDefines,
  parseDefines,
  testModeCommitted,
  type Defines,
  type ZatDefaults,
} from './configH'
import { VARIANTS, isVariant, type Variant } from './manifest'

/** scripts/lib/io.ts -> site root (/opt/dev/Zat-web). */
export const SITE_ROOT = fileURLToPath(new URL('../../', import.meta.url))

/** Firmware checkout: $ZAT_REPO, default ../Zat relative to the site root. Read-only. */
export function zatRepoPath(): string {
  return resolve(process.env['ZAT_REPO'] ?? join(SITE_ROOT, '..', 'Zat'))
}

export function sha256(data: Uint8Array): Uint8Array {
  return new Uint8Array(createHash('sha256').update(data).digest())
}

export function md5(data: Uint8Array): Uint8Array {
  return new Uint8Array(createHash('md5').update(data).digest())
}

export const DIGESTS = { sha256, md5 } as const

export function readBytes(path: string): Uint8Array {
  return new Uint8Array(readFileSync(path))
}

export interface IdeFiles {
  bootloader: string
  partitions: string
  app: string
  merged: string
}

/** Find the four files the Arduino IDE writes, by suffix, in one build folder. */
export function findIdeFiles(dir: string): IdeFiles {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`not a directory: ${dir}`)
  const names = readdirSync(dir)
  const pick = (suffix: string): string => {
    const hits = names.filter((n) => n.endsWith(suffix))
    if (hits.length === 0)
      throw new Error(`${dir}: no *${suffix} file (export with Sketch > Export Compiled Binary)`)
    if (hits.length > 1)
      throw new Error(`${dir}: more than one *${suffix} file: ${hits.join(', ')}`)
    return join(dir, hits[0] ?? '')
  }
  return {
    bootloader: pick('.ino.bootloader.bin'),
    partitions: pick('.ino.partitions.bin'),
    app: pick('.ino.bin'),
    merged: pick('.ino.merged.bin'),
  }
}

export interface VariantDirs {
  dirs: Map<Variant, string>
  unknownSubfolders: string[]
}

/**
 * Map variant names to build folders: subfolders of `root` named after a
 * variant, plus explicit `name=dir` overrides (which win).
 */
export function discoverVariantDirs(
  root: string | undefined,
  overrides: readonly string[],
): VariantDirs {
  const dirs = new Map<Variant, string>()
  const unknownSubfolders: string[] = []
  if (root) {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      if (isVariant(entry.name)) dirs.set(entry.name, join(root, entry.name))
      else unknownSubfolders.push(entry.name)
    }
  }
  for (const spec of overrides) {
    const eq = spec.indexOf('=')
    const name = eq < 0 ? '' : spec.slice(0, eq)
    const dir = eq < 0 ? '' : spec.slice(eq + 1)
    if (!isVariant(name) || !dir) {
      throw new Error(`--variant expects <${VARIANTS.join('|')}>=<dir>, got "${spec}"`)
    }
    dirs.set(name, resolve(dir))
  }
  return { dirs, unknownSubfolders }
}

export interface VariantConfig {
  defaults: ZatDefaults
  defines: Defines
  configPath: string
}

/**
 * Pairing defaults from the committed config.h of the variant's sketch. A
 * transmitter config with TEST_MODE 1 is a leftover and is refused.
 */
export function loadVariantConfig(zatRepo: string, variant: Variant): VariantConfig {
  const sketch = variant === 'receiver' ? 'P1LoRaReceiver' : 'P1LoRaTransmitter'
  const configPath = join(zatRepo, sketch, 'config.h')
  if (!existsSync(configPath)) throw new Error(`missing firmware config: ${configPath}`)
  const defines = parseDefines(readFileSync(configPath, 'utf8'))
  if (variant !== 'receiver' && testModeCommitted(defines)) {
    throw new Error(`${configPath} has TEST_MODE 1 committed; set it back to 0 before importing`)
  }
  return { defaults: defaultsFromDefines(defines), defines, configPath }
}

function runGit(args: string[]): Promise<{ code: number; stdout: string }> {
  return new Promise((resolvePromise) => {
    execFile('git', args, { maxBuffer: 1 << 20 }, (err, stdout) => {
      resolvePromise({ code: err ? 1 : 0, stdout: stdout })
    })
  })
}

/** Read-only: HEAD commit and uncommitted changes in the two sketch folders. */
export async function gitState(
  zatRepo: string,
): Promise<{ commit: string; dirtySketches: string[] }> {
  const head = await runGit(['-C', zatRepo, 'rev-parse', 'HEAD'])
  const status = await runGit([
    '-C',
    zatRepo,
    'status',
    '--porcelain',
    '--',
    'P1LoRaReceiver',
    'P1LoRaTransmitter',
  ])
  return {
    commit: head.code === 0 ? head.stdout.trim() : 'unknown',
    dirtySketches:
      status.code === 0 ? status.stdout.split('\n').filter((l) => l.trim() !== '') : [],
  }
}

/** Ask y/N on the terminal. Closed or non-interactive stdin means no. */
export function confirm(question: string): Promise<boolean> {
  return new Promise((resolvePromise) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    let answered = false
    rl.on('close', () => {
      if (!answered) resolvePromise(false)
    })
    rl.question(question, (answer) => {
      answered = true
      rl.close()
      resolvePromise(/^y(es)?$/i.test(answer.trim()))
    })
  })
}
