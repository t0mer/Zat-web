import { useMemo, useState } from 'react'
import { AIR_RATES } from '../../data/airRates'
import { CONFIG_DEFINES } from '../../data/config'
import { ENTITIES } from '../../data/entities'
import { MQTT_TOPICS } from '../../data/mqttTopics'
import { OBIS_ROWS } from '../../data/obis'
import { PACKET_FIELDS, PACKET_LENGTH } from '../../data/packet'
import { PIN_TABLE } from '../../data/pins'
import { TROUBLESHOOTING } from '../../data/troubleshooting'
import { cn } from '../../lib/utils'
import { DataTable, type Column } from './DataTable'

const mono = 'font-mono text-xs'

export function ConfigTable() {
  const columns: Column<(typeof CONFIG_DEFINES)[number]>[] = [
    { header: 'Define', cell: (r) => r.define, className: mono },
    { header: 'TX default', cell: (r) => r.txDefault ?? '—', className: mono },
    { header: 'RX default', cell: (r) => r.rxDefault ?? '—', className: mono },
    { header: 'Scope', cell: (r) => r.scope },
    { header: 'Build-flag override', cell: (r) => (r.overridable ? 'Yes' : 'No') },
    { header: 'Description', cell: (r) => r.description },
  ]
  return (
    <DataTable
      caption="Compile-time defines in config.h"
      columns={columns}
      rows={CONFIG_DEFINES}
      rowKey={(r) => r.define}
    />
  )
}

export function AirRateTable() {
  const columns: Column<(typeof AIR_RATES)[number]>[] = [
    { header: 'Level', cell: (r) => String(r.level), className: mono },
    { header: 'Modulation', cell: (r) => r.modulation },
    { header: 'Bits per second', cell: (r) => r.bps.toLocaleString('en-US') },
    { header: 'Notes', cell: (r) => r.description ?? '' },
  ]
  return (
    <DataTable
      caption="LoRa air-rate levels (from the config.h comment table; the LR22 application guide it cites is not in the repo, so these figures are not verified against it)"
      columns={columns}
      rows={AIR_RATES}
      rowKey={(r) => String(r.level)}
    />
  )
}

export function PinTable() {
  const columns: Column<(typeof PIN_TABLE)[number]>[] = [
    { header: 'Side', cell: (r) => r.side },
    { header: 'Pin', cell: (r) => r.pin, className: mono },
    { header: 'Signal', cell: (r) => r.signal },
    { header: 'Notes', cell: (r) => r.notes },
  ]
  return (
    <DataTable
      caption="Wiring pins"
      columns={columns}
      rows={PIN_TABLE}
      rowKey={(r) => `${r.side}-${r.pin}-${r.signal}`}
    />
  )
}

export function EntityTable() {
  const [query, setQuery] = useState('')
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return ENTITIES
    return ENTITIES.filter((e) =>
      [e.key, e.name, e.group, e.unit ?? '', e.description].some((v) =>
        v.toLowerCase().includes(q),
      ),
    )
  }, [query])
  const columns: Column<(typeof ENTITIES)[number]>[] = [
    { header: 'Key', cell: (r) => r.key, className: mono },
    { header: 'Name', cell: (r) => r.name },
    { header: 'Kind', cell: (r) => r.kind },
    { header: 'Unit', cell: (r) => r.unit ?? '—' },
    { header: 'Group', cell: (r) => (r.diagnostic ? `${r.group} (diagnostic)` : r.group) },
    { header: 'Description', cell: (r) => r.description },
  ]
  return (
    <div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-muted-foreground">Filter entities</span>
        <input
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
          }}
          placeholder="e.g. power, rssi, mqtt"
          className={cn(
            'border-border bg-card h-10 rounded-xl border px-3 text-sm',
            'focus-visible:outline-ring focus-visible:outline-2',
          )}
        />
      </label>
      <DataTable
        caption={`${String(rows.length)} of ${String(ENTITIES.length)} entities`}
        columns={columns}
        rows={rows}
        rowKey={(r) => r.key}
      />
    </div>
  )
}

export function MqttTopicTable() {
  const columns: Column<(typeof MQTT_TOPICS)[number]>[] = [
    { header: 'Topic', cell: (r) => r.topic, className: mono },
    { header: 'Direction', cell: (r) => r.direction },
    { header: 'Retained', cell: (r) => (r.retained ? 'Yes' : 'No') },
    { header: 'QoS', cell: (r) => (r.qos === undefined ? '—' : String(r.qos)) },
    { header: 'Description', cell: (r) => r.description },
  ]
  return (
    <DataTable
      caption="MQTT topics"
      columns={columns}
      rows={MQTT_TOPICS}
      rowKey={(r) => `${r.direction}-${r.topic}`}
    />
  )
}

const GROUP_CLASS: Record<(typeof PACKET_FIELDS)[number]['group'], string> = {
  header: 'bg-secondary/20',
  meter: 'bg-primary/25',
  status: 'bg-muted',
  crc: 'bg-red-500/20',
  other: 'bg-border',
}

/** Byte map of the radio packet: one cell per byte, coloured by field group. */
export function PacketMap() {
  const fieldAt = (index: number) => PACKET_FIELDS.find((f) => index >= f.start && index <= f.end)
  const cells = Array.from({ length: PACKET_LENGTH }, (_, i) => i)
  return (
    <figure className="my-6 flex flex-col gap-3">
      <div
        role="img"
        aria-label={`Radio packet, ${String(PACKET_LENGTH)} bytes, ${String(PACKET_FIELDS.length)} fields`}
        className="grid grid-cols-8 gap-1 sm:grid-cols-[repeat(12,minmax(0,1fr))] md:grid-cols-[repeat(15,minmax(0,1fr))]"
      >
        {cells.map((i) => {
          const field = fieldAt(i)
          return (
            <div
              key={i}
              title={field ? `${String(i)}: ${field.name}` : String(i)}
              className={cn(
                'flex h-8 items-center justify-center rounded-md font-mono text-[10px]',
                field ? GROUP_CLASS[field.group] : 'bg-muted',
              )}
            >
              {i}
            </div>
          )
        })}
      </div>
      <DataTable
        caption="Packet fields"
        columns={[
          {
            header: 'Bytes',
            cell: (r: (typeof PACKET_FIELDS)[number]) => `${String(r.start)}–${String(r.end)}`,
            className: mono,
          },
          { header: 'Field', cell: (r: (typeof PACKET_FIELDS)[number]) => r.name },
          { header: 'Type', cell: (r: (typeof PACKET_FIELDS)[number]) => r.type },
          { header: 'Description', cell: (r: (typeof PACKET_FIELDS)[number]) => r.description },
        ]}
        rows={PACKET_FIELDS}
        rowKey={(r) => `${String(r.start)}-${r.name}`}
      />
    </figure>
  )
}

export function ObisTable() {
  const columns: Column<(typeof OBIS_ROWS)[number]>[] = [
    { header: 'OBIS', cell: (r) => r.code, className: mono },
    { header: 'Name', cell: (r) => r.name },
    { header: 'Unit', cell: (r) => r.unit ?? '—' },
    { header: 'Note', cell: (r) => r.note ?? '' },
  ]
  return (
    <DataTable
      caption="DSMR telegram objects read"
      columns={columns}
      rows={OBIS_ROWS}
      rowKey={(r) => r.code}
    />
  )
}

/** Log-line to cause list, one collapsible card per item. */
export function TroubleshootingList() {
  return (
    <div className="my-6 flex flex-col gap-3">
      {TROUBLESHOOTING.map((item) => (
        <details
          key={item.id}
          id={item.id}
          className="group border-border bg-card rounded-2xl border p-4 shadow-sm open:shadow-md"
        >
          <summary className="cursor-pointer font-mono text-sm font-medium">
            {item.logPattern}
          </summary>
          <div className="mt-3 flex flex-col gap-2 text-sm">
            <p>
              <span className="font-medium">Cause: </span>
              {item.cause}
            </p>
            {item.fixSteps.length > 0 && (
              <ol className="list-decimal pl-5">
                {item.fixSteps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
          </div>
        </details>
      ))}
    </div>
  )
}
