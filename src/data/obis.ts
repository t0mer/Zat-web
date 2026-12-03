// OBIS codes the transmitter reads from each DSMR telegram.
//
// The codes and the decimal count per field live in the P1_FIELDS table in
// P1LoRaTransmitter/p1_packet.cpp:3-10 (the receiver copy is identical). The parser matches a
// telegram line by its OBIS code (P1LoRaTransmitter/p1_telegram.cpp:99-115, strcmp at :106),
// so any code missing from this table is ignored. Units are the stored units: energy is kept
// as Wh (3 decimals, kWh in the telegram), power as W, voltage as 0.1 V, current as 0.01 A.
// Table rows follow the P1_FIELDS order.

import type { ObisRow } from './types'

const PACKET = 'P1LoRaTransmitter/p1_packet.cpp'
const PARSER = 'P1LoRaTransmitter/p1_telegram.cpp:99-115'

export const OBIS_ROWS: ObisRow[] = [
  {
    code: '1-0:1.8.11',
    name: 'Energy imported, tariff 1 (T1)',
    unit: 'Wh',
    note: 'Stored with 3 decimals (kWh in the telegram).',
    source: `${PACKET}:4; ${PARSER}`,
  },
  {
    code: '1-0:1.8.12',
    name: 'Energy imported, tariff 2 (T2)',
    unit: 'Wh',
    note: 'Stored with 3 decimals (kWh in the telegram).',
    source: `${PACKET}:4; ${PARSER}`,
  },
  {
    code: '1-0:1.8.13',
    name: 'Energy imported, tariff 3 (T3)',
    unit: 'Wh',
    note: 'Stored with 3 decimals (kWh in the telegram).',
    source: `${PACKET}:4; ${PARSER}`,
  },
  {
    code: '1-0:2.8.11',
    name: 'Energy exported, tariff 1 (T1)',
    unit: 'Wh',
    note: 'Stored with 3 decimals (kWh in the telegram).',
    source: `${PACKET}:5; ${PARSER}`,
  },
  {
    code: '1-0:2.8.12',
    name: 'Energy exported, tariff 2 (T2)',
    unit: 'Wh',
    note: 'Stored with 3 decimals (kWh in the telegram).',
    source: `${PACKET}:5; ${PARSER}`,
  },
  {
    code: '1-0:2.8.13',
    name: 'Energy exported, tariff 3 (T3)',
    unit: 'Wh',
    note: 'Stored with 3 decimals (kWh in the telegram).',
    source: `${PACKET}:5; ${PARSER}`,
  },
  {
    code: '0-0:96.14.1',
    name: 'Active tariff',
    note: 'Stored as an integer with no decimals.',
    source: `${PACKET}:6; ${PARSER}`,
  },
  {
    code: '1-0:1.7.0',
    name: 'Active power import',
    unit: 'W',
    source: `${PACKET}:7; ${PARSER}`,
  },
  {
    code: '1-0:2.7.0',
    name: 'Active power export',
    unit: 'W',
    source: `${PACKET}:7; ${PARSER}`,
  },
  {
    code: '1-0:21.7.0',
    name: 'Active power import, L1',
    unit: 'W',
    source: `${PACKET}:7; ${PARSER}`,
  },
  {
    code: '1-0:41.7.0',
    name: 'Active power import, L2',
    unit: 'W',
    source: `${PACKET}:8; ${PARSER}`,
  },
  {
    code: '1-0:61.7.0',
    name: 'Active power import, L3',
    unit: 'W',
    source: `${PACKET}:8; ${PARSER}`,
  },
  {
    code: '1-0:32.7.0',
    name: 'Voltage, L1',
    unit: '0.1 V',
    note: 'Stored with 1 decimal.',
    source: `${PACKET}:9; ${PARSER}`,
  },
  {
    code: '1-0:52.7.0',
    name: 'Voltage, L2',
    unit: '0.1 V',
    note: 'Stored with 1 decimal.',
    source: `${PACKET}:9; ${PARSER}`,
  },
  {
    code: '1-0:72.7.0',
    name: 'Voltage, L3',
    unit: '0.1 V',
    note: 'Stored with 1 decimal.',
    source: `${PACKET}:9; ${PARSER}`,
  },
  {
    code: '1-0:31.7.0',
    name: 'Current, L1',
    unit: '0.01 A',
    note: 'Stored with 2 decimals.',
    source: `${PACKET}:10; ${PARSER}`,
  },
  {
    code: '1-0:51.7.0',
    name: 'Current, L2',
    unit: '0.01 A',
    note: 'Stored with 2 decimals.',
    source: `${PACKET}:10; ${PARSER}`,
  },
  {
    code: '1-0:71.7.0',
    name: 'Current, L3',
    unit: '0.01 A',
    note: 'Stored with 2 decimals.',
    source: `${PACKET}:10; ${PARSER}`,
  },
]
