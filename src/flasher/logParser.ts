// Recognises firmware serial log lines (CLAUDE.md spec 9.5). Patterns are
// taken from the real firmware sources in /opt/dev/Zat (P1LoRaTransmitter and
// P1LoRaReceiver). Lines that are not recognised return null.

export type LogEvent =
  | { type: 'txSetupAp'; ssid: string; password: string }
  | { type: 'rxSetupAp'; ssid: string }
  | { type: 'lr22Ready'; changed: number }
  | { type: 'lr22NoAnswer' }
  | { type: 'lr22NotAnswering' }
  | { type: 'txData'; seq: number; busyFailure: boolean }
  | { type: 'txStatus'; seq: number; busyFailure: boolean }
  | { type: 'rxPacket'; seq: number; rssi: number }
  | { type: 'wifiConnected'; ip: string }
  | { type: 'wifiDisconnected' }
  | { type: 'mqttOk' }
  | { type: 'mqttFailed'; state: number }
  | { type: 'mqttDiscovery' }
  | { type: 'p1CrcDropped'; total: number | null }

interface Rule {
  re: RegExp
  build: (m: RegExpMatchArray) => LogEvent
}

const RULES: readonly Rule[] = [
  // Spec 9.5 pattern. Not present in the firmware sources in /opt/dev/Zat
  // (the setup portal code is not in the repo), so it is unverified.
  {
    re: /^Setup AP (Zat-TX-[0-9A-F]{4}) password=(\S+);/,
    build: (m) => ({ type: 'txSetupAp', ssid: m[1] ?? '', password: m[2] ?? '' }),
  },
  // Spec 9.5 pattern. Also unverified against firmware (see above).
  {
    re: /^Setup AP (Zat-RX-[0-9A-F]{4}) started/,
    build: (m) => ({ type: 'rxSetupAp', ssid: m[1] ?? '' }),
  },
  {
    re: /^LR22 ready \((\d+) setting/,
    build: (m) => ({ type: 'lr22Ready', changed: Number(m[1]) }),
  },
  {
    re: /^LR22: no answer to \+\+\+/,
    build: () => ({ type: 'lr22NoAnswer' }),
  },
  {
    re: /^LR22 not answering;/,
    build: () => ({ type: 'lr22NotAnswering' }),
  },
  // Transmitter: "TX seq=%u data" or "TX seq=%u status (no P1 data)", optionally
  // followed by " FAILED: LR22 busy".
  {
    re: /^TX seq=(\d+) data(?: (.*))?$/,
    build: (m) => ({
      type: 'txData',
      seq: Number(m[1]),
      busyFailure: (m[2] ?? '').includes('FAILED: LR22 busy'),
    }),
  },
  {
    re: /^TX seq=(\d+) status(?: (.*))?$/,
    build: (m) => ({
      type: 'txStatus',
      seq: Number(m[1]),
      busyFailure: (m[2] ?? '').includes('FAILED: LR22 busy'),
    }),
  },
  // Receiver: "RX seq=%u fields=0x%05lX RSSI=%d received=%lu lost=%lu"
  {
    re: /^RX seq=(\d+) .*RSSI=(-?\d+)/,
    build: (m) => ({ type: 'rxPacket', seq: Number(m[1]), rssi: Number(m[2]) }),
  },
  {
    re: /^WiFi connected, IP (\S+)/,
    build: (m) => ({ type: 'wifiConnected', ip: m[1] ?? '' }),
  },
  {
    re: /^WiFi disconnected$/,
    build: () => ({ type: 'wifiDisconnected' }),
  },
  // Receiver prints "MQTT connecting... " then "ok" or "failed, state N" on one line.
  {
    re: /^MQTT connecting\.\.\. ok$/,
    build: () => ({ type: 'mqttOk' }),
  },
  {
    re: /^MQTT connecting\.\.\. failed, state (-?\d+)$/,
    build: (m) => ({ type: 'mqttFailed', state: Number(m[1]) }),
  },
  {
    re: /^MQTT discovery published$/,
    build: () => ({ type: 'mqttDiscovery' }),
  },
  // Transmitter: "P1 telegram dropped: bad CRC (total %lu)"
  {
    re: /^P1 telegram dropped: bad CRC(?: \(total (\d+)\))?$/,
    build: (m) => ({ type: 'p1CrcDropped', total: m[1] === undefined ? null : Number(m[1]) }),
  },
]

/** Parses one serial line (trailing CR/LF tolerated). Returns null if unrecognised. */
export function parseLine(line: string): LogEvent | null {
  const text = line.replace(/[\r\n]+$/, '').trim()
  if (text.length === 0) return null
  for (const rule of RULES) {
    const m = text.match(rule.re)
    if (m) return rule.build(m)
  }
  return null
}
