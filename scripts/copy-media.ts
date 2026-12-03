#!/usr/bin/env tsx
/* eslint-disable @typescript-eslint/restrict-template-expressions -- numbers in messages are intentional; index guards are needed by tsconfig.app (noUncheckedIndexedAccess) */
/**
 * copy-media (spec 8.1): copy the firmware repo's assets and Home Assistant YAML
 * into public/media/ (flat), and zip any hardware/<board>/gerber folders found.
 * public/media is generated, so it is rebuilt from scratch on every run.
 * Reads from ZAT_REPO only; nothing there is modified.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join, relative } from 'node:path'
import JSZip from 'jszip'
import { planFlatCopy } from './lib/copyPlan'
import { SITE_ROOT, zatRepoPath } from './lib/io'

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(p))
    else if (entry.isFile()) out.push(p)
  }
  return out.sort()
}

async function zipFolder(dir: string): Promise<Uint8Array> {
  const zip = new JSZip()
  for (const file of walk(dir)) {
    zip.file(relative(dir, file).split('\\').join('/'), readFileSync(file))
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}

async function main(): Promise<void> {
  const zat = zatRepoPath()
  const outDir = join(SITE_ROOT, 'public', 'media')
  rmSync(outDir, { recursive: true, force: true })
  mkdirSync(outDir, { recursive: true })

  const sources: string[] = []
  const assets = join(zat, 'assets')
  if (existsSync(assets)) sources.push(...walk(assets))
  else console.warn(`WARN  no assets folder at ${assets}`)

  const ha = join(zat, 'homeassistant')
  if (existsSync(ha)) {
    for (const entry of readdirSync(ha, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith('.yaml')) sources.push(join(ha, entry.name))
    }
  } else {
    console.warn(`WARN  no homeassistant folder at ${ha}`)
  }

  const plan = planFlatCopy(sources)
  for (const [name, src] of plan) copyFileSync(src, join(outDir, name))
  console.log(`Copied ${plan.size} files into public/media/`)

  const hardware = join(zat, 'hardware')
  if (!existsSync(hardware)) {
    console.warn(`WARN  no hardware folder at ${hardware}; no Gerber archives generated`)
    return
  }
  for (const board of readdirSync(hardware, { withFileTypes: true })) {
    if (!board.isDirectory()) continue
    const gerber = join(hardware, board.name, 'gerber')
    if (!existsSync(gerber) || !statSync(gerber).isDirectory()) continue
    const name = `p1lora-${board.name}-gerber.zip`
    if (plan.has(name)) throw new Error(`basename collision in public/media: ${name}`)
    writeFileSync(join(outDir, name), await zipFolder(gerber))
    console.log(`Zipped ${board.name} Gerbers to public/media/${name}`)
  }
}

main().catch((err: unknown) => {
  console.error(`copy-media: ${err instanceof Error ? err.message : String(err)}`)
  process.exitCode = 1
})
