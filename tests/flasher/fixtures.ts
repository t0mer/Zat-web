// Shared test fixture: a realistic ESP32 manifest (spec 6.4 shape).
// Layout: bootloader 0x1000, partitions 0x8000, nvs 0x9000 (0x5000),
// otadata/boot_app0 0xE000, app0 0x10000. Hashes are dummy 64-char hex strings.
import type { ZatManifest } from '../../src/flasher/manifest'

const H = (c: string) => c.repeat(64)

export function makeManifest(overrides: Partial<ZatManifest['zat']> = {}): ZatManifest {
  return {
    name: 'Zat Receiver',
    version: '2026.12.0',
    new_install_prompt_erase: true,
    builds: [
      {
        chipFamily: 'ESP32',
        parts: [
          { path: 'bootloader.bin', offset: 0x1000 },
          { path: 'partitions.bin', offset: 0x8000 },
          { path: 'boot_app0.bin', offset: 0xe000 },
          { path: 'firmware.bin', offset: 0x10000 },
        ],
      },
    ],
    zat: {
      variant: 'receiver',
      role: 'receiver',
      testMode: false,
      defaults: { networkId: 'A101', channel: '41', level: '3', powerDbm: '10' },
      merged: { path: 'merged.bin', offset: 0, size: 0x90000, sha256: H('d') },
      parts: [
        { path: 'bootloader.bin', size: 0x4000, sha256: H('a') },
        { path: 'partitions.bin', size: 0xc00, sha256: H('b') },
        { path: 'boot_app0.bin', size: 0x2000, sha256: H('c') },
        { path: 'firmware.bin', size: 0x80000, sha256: H('e') },
      ],
      nvs: { offset: 0x9000, size: 0x5000 },
      appPartitionSize: 0x300000,
      idfVersion: 'v5.5.1',
      appDesc: { projectName: 'P1LoRaReceiver', version: '2026.12.0', buildDate: '2026-12-01' },
      source: 'arduino-ide',
      commit: 'abc1234',
      builtAt: '2026-12-01T10:00:00Z',
      ...overrides,
    },
  }
}

/** A deep copy so tests can mutate freely. */
export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}
