// The ONLY module allowed to import esptool-js. The rest of the flasher and
// the UI talk to the small EspFlasher interface below. No React here.
//
// esptool-js 0.7.1 API used (verified against lib/*.d.ts):
//   new Transport(device: SerialPort)
//   new ESPLoader({ transport, baudrate, romBaudrate, terminal })
//   loader.main(mode?) -> Promise<string>             (connect + stub, returns chip description)
//   loader.chip.CHIP_NAME: string                      (e.g. "ESP32")
//   loader.chip.readMac(loader) -> Promise<string>
//   loader.detectFlashSize() -> Promise<string|undefined>  (e.g. "4MB")
//   loader.eraseFlash() -> Promise<number | Uint8Array>
//   loader.writeFlash(FlashOptions) where fileArray items are { data: Uint8Array, address: number }
//   loader.after('hard_reset')
//   transport.disconnect() -> Promise<void>

import { ESPLoader, Transport } from 'esptool-js'
import type { FlashOptions, IEspLoaderTerminal } from 'esptool-js'

export const ROM_BAUD = 115200
export const FAST_BAUD = 460800

export interface DeviceInfo {
  chip: string
  mac: string
  /** Detected flash size in MB (fractions for sizes under 1 MB), or null if unknown. */
  flashSizeMb: number | null
}

export interface WritePart {
  path: string
  offset: number
  data: Uint8Array
}

export interface WriteProgress {
  path: string
  written: number
  total: number
  /** 0 to 100 for this part. */
  percent: number
}

export interface EspFlasher {
  /** Opens the port and syncs with the ROM bootloader. Retries once at 115200. */
  connect(port: SerialPort): Promise<void>
  detect(): Promise<DeviceInfo>
  eraseFlash(): Promise<void>
  writeFlash(parts: WritePart[], onProgress: (p: WriteProgress) => void): Promise<void>
  hardReset(): Promise<void>
  /** Closes the transport. Never throws, so it is safe in a finally block. */
  close(): Promise<void>
}

// ---------- pure helpers (unit-tested) ----------

/** Parses esptool flash size strings ("4MB", "2MB-c1", "256KB") to MB. Null when unknown. */
export function parseFlashSizeMb(size: string | undefined | null): number | null {
  if (!size) return null
  const m = /^(\d+)(KB|MB)(?:-c1)?$/.exec(size.trim())
  if (!m) return null
  const n = Number(m[1])
  return m[2] === 'MB' ? n : n / 1024
}

/** Builds esptool's fileArray from parts, sorted by offset. Pure, no I/O. */
export function toFileArray(parts: readonly WritePart[]): { data: Uint8Array; address: number }[] {
  return [...parts]
    .sort((a, b) => a.offset - b.offset)
    .map((p) => ({ data: p.data, address: p.offset }))
}

/**
 * FlashOptions for a write: flash mode, frequency and size are kept from the
 * device (never rewritten), and data is compressed. eraseAll is always false
 * because Fresh install erases explicitly first and Update must keep NVS.
 */
export function buildFlashOptions(
  parts: readonly WritePart[],
  reportProgress: (fileIndex: number, written: number, total: number) => void,
): FlashOptions {
  return {
    fileArray: toFileArray(parts),
    flashMode: 'keep',
    flashFreq: 'keep',
    flashSize: 'keep',
    eraseAll: false,
    compress: true,
    reportProgress,
  }
}

/** Percent for a progress report, clamped to [0, 100]; 100 when total is 0. */
export function percentOf(written: number, total: number): number {
  if (total <= 0) return 100
  return Math.min(100, Math.max(0, (written / total) * 100))
}

export type ClassifiedKind =
  'portBusy' | 'permissionDenied' | 'disconnected' | 'bootloaderTimeout' | 'other'

/** Maps an esptool or Web Serial error to a UI error kind (spec 9.7). Pure. */
export function classifyError(err: unknown): {
  kind: ClassifiedKind
  message: string
  detail: string
} {
  const e = err instanceof Error ? err : null
  const name = e?.name ?? ''
  const text = e ? `${e.name}: ${e.message}` : String(err)
  const lower = text.toLowerCase()
  const detail = text

  if (name === 'NotAllowedError' || lower.includes('permission')) {
    return {
      kind: 'permissionDenied',
      message: 'Permission to use the serial port was denied.',
      detail,
    }
  }
  if (
    name === 'InvalidStateError' ||
    lower.includes('failed to open') ||
    lower.includes('in use') ||
    lower.includes('busy')
  ) {
    return {
      kind: 'portBusy',
      message:
        'The serial port is busy. Close Arduino IDE or any other serial monitor, then try again.',
      detail,
    }
  }
  if (
    name === 'NetworkError' ||
    lower.includes('device has been lost') ||
    lower.includes('disconnected')
  ) {
    return {
      kind: 'disconnected',
      message:
        'The board disconnected during the write. Reconnect it and run a Fresh install. The board is not bricked; the ROM bootloader can always be reached.',
      detail,
    }
  }
  if (name === 'TimeoutError' || lower.includes('timed out') || lower.includes('timeout')) {
    return {
      kind: 'bootloaderTimeout',
      message:
        'The board did not enter the bootloader. Follow the BOOT button steps and try again.',
      detail,
    }
  }
  return { kind: 'other', message: 'Flashing failed.', detail }
}

// ---------- adapter (hardware; not unit-testable here) ----------

export interface EspFlasherOptions {
  /** Receives every line the loader logs (esptool terminal output). */
  onLog?: (line: string) => void
}

export function createEspFlasher(options: EspFlasherOptions = {}): EspFlasher {
  let transport: Transport | null = null
  let loader: ESPLoader | null = null

  const terminal: IEspLoaderTerminal = {
    clean: () => {},
    write: (data: string) => options.onLog?.(data),
    writeLine: (data: string) => options.onLog?.(data),
  }

  async function dropTransport(): Promise<void> {
    const t = transport
    transport = null
    loader = null
    if (t) await t.disconnect().catch(() => {})
  }

  async function openAt(port: SerialPort, baudrate: number): Promise<void> {
    transport = new Transport(port)
    loader = new ESPLoader({
      transport,
      baudrate,
      romBaudrate: ROM_BAUD,
      terminal,
    })
    await loader.main('default_reset')
  }

  return {
    async connect(port) {
      try {
        await openAt(port, FAST_BAUD)
      } catch (firstErr) {
        // Retry once at the ROM baud rate before the caller shows the BOOT guide.
        await dropTransport()
        try {
          await openAt(port, ROM_BAUD)
        } catch (secondErr) {
          await dropTransport()
          throw secondErr instanceof Error ? secondErr : firstErr
        }
      }
    },

    async detect() {
      if (!loader) throw new Error('not connected')
      const chip = loader.chip.CHIP_NAME
      let mac = 'unknown'
      try {
        mac = await loader.chip.readMac(loader)
      } catch {
        // Secure download mode blocks register reads; the MAC is informational only.
      }
      const flashSizeMb = parseFlashSizeMb(await loader.detectFlashSize())
      return { chip, mac, flashSizeMb }
    },

    async eraseFlash() {
      if (!loader) throw new Error('not connected')
      await loader.eraseFlash()
    },

    async writeFlash(parts, onProgress) {
      if (!loader) throw new Error('not connected')
      const options = buildFlashOptions(parts, (fileIndex, written, total) => {
        const part = parts[fileIndex]
        if (!part) return
        onProgress({ path: part.path, written, total, percent: percentOf(written, total) })
      })
      await loader.writeFlash(options)
    },

    async hardReset() {
      if (!loader) throw new Error('not connected')
      await loader.after('hard_reset')
    },

    async close() {
      await dropTransport()
    },
  }
}
