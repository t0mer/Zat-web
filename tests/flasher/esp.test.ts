// Only the pure helpers in src/flasher/esp.ts are tested. The adapter itself
// needs a real ESP32 on a serial port and is verified manually (see report).
import { describe, expect, it } from 'vitest'
import {
  buildFlashOptions,
  classifyError,
  parseFlashSizeMb,
  percentOf,
  toFileArray,
  type WritePart,
} from '../../src/flasher/esp'

const part = (path: string, offset: number, bytes: number[]): WritePart => ({
  path,
  offset,
  data: new Uint8Array(bytes),
})

describe('parseFlashSizeMb', () => {
  it.each([
    ['4MB', 4],
    ['2MB-c1', 2],
    ['8MB', 8],
    ['16MB', 16],
    ['256KB', 0.25],
    ['512KB', 0.5],
  ])('%s -> %s MB', (input, expected) => {
    expect(parseFlashSizeMb(input)).toBe(expected)
  })

  it.each([undefined, null, '', 'detect', 'keep', '4GB', 'MB'])('returns null for %j', (input) => {
    expect(parseFlashSizeMb(input as string | undefined)).toBeNull()
  })
})

describe('toFileArray and buildFlashOptions', () => {
  it('sorts parts by offset and maps offset to esptool address', () => {
    const parts = [
      part('firmware.bin', 0x10000, [3]),
      part('bootloader.bin', 0x1000, [1]),
      part('partitions.bin', 0x8000, [2]),
    ]
    const arr = toFileArray(parts)
    expect(arr.map((f) => f.address)).toEqual([0x1000, 0x8000, 0x10000])
    expect(arr[0]!.data).toEqual(new Uint8Array([1]))
  })

  it('does not mutate the input order', () => {
    const parts = [part('b', 0x2000, [1]), part('a', 0x1000, [2])]
    toFileArray(parts)
    expect(parts.map((p) => p.path)).toEqual(['b', 'a'])
  })

  it('never rewrites flash parameters and never erases all', () => {
    const cb = () => {}
    const opts = buildFlashOptions([part('firmware.bin', 0x10000, [1])], cb)
    expect(opts.flashMode).toBe('keep')
    expect(opts.flashFreq).toBe('keep')
    expect(opts.flashSize).toBe('keep')
    expect(opts.eraseAll).toBe(false)
    expect(opts.compress).toBe(true)
    expect(opts.reportProgress).toBe(cb)
    expect(opts.fileArray).toEqual([{ data: new Uint8Array([1]), address: 0x10000 }])
  })
})

describe('percentOf', () => {
  it('computes and clamps percentages', () => {
    expect(percentOf(50, 200)).toBe(25)
    expect(percentOf(300, 200)).toBe(100)
    expect(percentOf(-1, 200)).toBe(0)
  })

  it('reports 100 for an empty part so progress never stalls', () => {
    expect(percentOf(0, 0)).toBe(100)
  })
})

describe('classifyError', () => {
  const named = (name: string, message = '') => Object.assign(new Error(message), { name })

  it('maps a Web Serial permission refusal', () => {
    expect(classifyError(named('NotAllowedError', 'denied')).kind).toBe('permissionDenied')
  })

  it('maps an open failure or busy port to portBusy with the Arduino IDE hint', () => {
    const c = classifyError(new Error('Failed to open serial port'))
    expect(c.kind).toBe('portBusy')
    expect(c.message).toMatch(/Arduino IDE/)
  })

  it('maps a lost device to disconnected with the recovery hint', () => {
    const c = classifyError(named('NetworkError', 'The device has been lost.'))
    expect(c.kind).toBe('disconnected')
    expect(c.message).toMatch(/Fresh install/)
  })

  it('maps esptool timeouts to bootloaderTimeout', () => {
    expect(classifyError(named('TimeoutError', 'Timed out waiting for packet header')).kind).toBe(
      'bootloaderTimeout',
    )
  })

  it('falls back to other and keeps the raw text as detail', () => {
    const c = classifyError(new Error('something odd'))
    expect(c.kind).toBe('other')
    expect(c.detail).toContain('something odd')
  })

  it('accepts non-Error values', () => {
    expect(classifyError('plain string').kind).toBe('other')
  })
})
