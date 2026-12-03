// Shared shapes for the typed reference data. Every value is copied from the firmware
// (/opt/dev/Zat) or README; `source` records where it came from so check-sync can verify it.

export interface Source {
  /** Repo-relative path inside the Zat firmware repo, with line numbers when known. e.g. "P1LoRaReceiver/config.h:12" */
  source: string
}

export interface ConfigDefine extends Source {
  define: string
  /** Default in the transmitter sketch config.h, or undefined when it does not exist there. */
  txDefault?: string
  /** Default in the receiver sketch config.h, or undefined when it does not exist there. */
  rxDefault?: string
  scope: 'both' | 'tx' | 'rx'
  /** True when the define is wrapped in #ifndef and can be overridden with a build flag. */
  overridable: boolean
  description: string
}

export interface AirRate extends Source {
  level: number
  modulation: string
  bps: number
  description?: string
}

export interface PinRow extends Source {
  side: 'LR22' | 'P1' | 'ESP32' | 'Other'
  pin: string
  signal: string
  notes: string
}

export type EntityKind = 'sensor' | 'binary_sensor'

export interface Entity extends Source {
  key: string
  name: string
  kind: EntityKind
  unit?: string
  deviceClass?: string
  stateClass?: string
  diagnostic: boolean
  group: 'meter' | 'lora' | 'wifi' | 'mqtt' | 'diagnostic' | 'other'
  description: string
}

export interface MqttTopic extends Source {
  topic: string
  direction: 'publish' | 'subscribe'
  retained: boolean
  qos?: 0 | 1 | 2
  description: string
}

export interface PacketField extends Source {
  start: number
  end: number
  name: string
  type: string
  group: 'header' | 'meter' | 'status' | 'crc' | 'other'
  description: string
}

export interface ObisRow extends Source {
  code: string
  name: string
  unit?: string
  note?: string
}

export interface TroubleshootingItem extends Source {
  id: string
  logPattern: string
  cause: string
  fixSteps: string[]
}

export interface BomRow {
  ref: string
  value: string
  footprint?: string
  qty: number
  note?: string
}
