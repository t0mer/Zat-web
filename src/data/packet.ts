// Over-the-air packet layout of one transmitter -> receiver LoRa frame.
//
// Offsets: `start` and `end` are byte offsets from the start of the packet, both INCLUSIVE
// (a one-byte field has start === end). Multi-byte integers are little-endian.
//
// Source: P1LoRaTransmitter/p1_packet.h:4-16 (layout comment), p1_packet.h:48 (size),
// P1LoRaTransmitter/p1_packet.cpp:3-10 (field OBIS map), p1_packet.cpp:14-20 (bytes per field),
// p1_packet.cpp:69 (CRC-8 written to the last byte). The receiver keeps identical copies of
// p1_packet.h/.cpp, and the receiver README/troubleshooting depends on that.
//
// CRC-8: polynomial 0x07, init 0x00, no reflection, no final XOR, computed over bytes 0-57
// (58 bytes) and stored in byte 58 (p1_packet.cpp:30-40). Decoding rejects a packet when the
// size, magic (0xE1), version (1) or CRC does not match. It does NOT check the network ID.
// p1PacketFind() scans a radio burst for a valid packet, since the LR22 may append an RSSI byte.
//
// Sequence and loss logic: the transmitter increments `seq` (uint16) before every packet,
// including status packets (P1LoRaTransmitter.ino:31). The receiver computes the gap as a
// uint16 difference from the last seen seq (handles wrap-around). Gaps from 2 to 999 add
// (gap - 1) to the lost count; a gap of 1000 or more is treated as a transmitter restart
// (P1LoRaReceiver.ino:235-239).
//
// Scaling: energy in Wh, power in W, voltage in 0.1 V, current in 0.01 A. Values too large for
// their field are clamped to the field maximum (p1_packet.cpp:62-67).
//
// Source-file line references below point at P1LoRaTransmitter/p1_packet.h unless noted.

import type { PacketField } from './types'

/** Total packet length in bytes (p1_packet.h:48, enforced by static_assert in p1_packet.cpp). */
export const PACKET_LENGTH: number = 59

export const PACKET_FIELDS: PacketField[] = [
  {
    start: 0,
    end: 0,
    name: 'magic',
    type: 'uint8',
    group: 'header',
    description: 'Magic byte 0xE1. Packets without it are ignored.',
    source: 'P1LoRaTransmitter/p1_packet.h:5',
  },
  {
    start: 1,
    end: 1,
    name: 'version',
    type: 'uint8',
    group: 'header',
    description: 'Packet format version. Currently 1; a decoder rejects any other value.',
    source: 'P1LoRaTransmitter/p1_packet.h:6',
  },
  {
    start: 2,
    end: 3,
    name: 'networkId',
    type: 'uint16 LE',
    group: 'header',
    description:
      'Network ID set by NETWORK_ID. The receiver drops packets from other IDs ("RX from another network").',
    source: 'P1LoRaTransmitter/p1_packet.h:7',
  },
  {
    start: 4,
    end: 5,
    name: 'seq',
    type: 'uint16 LE',
    group: 'header',
    description:
      'Sequence number, incremented before every packet (status packets included). Wraps at 65535. Used for loss counting.',
    source: 'P1LoRaTransmitter/p1_packet.h:8; P1LoRaTransmitter/P1LoRaTransmitter.ino:26-31',
  },
  {
    start: 6,
    end: 8,
    name: 'presentMask',
    type: 'uint24 LE (bitmask)',
    group: 'status',
    description:
      'Bit i is set when P1 field i (see the meter fields below, in order) was in the telegram. 0 means a status packet with no meter data. Bits 18-23 are unused.',
    source: 'P1LoRaTransmitter/p1_packet.h:9; P1LoRaTransmitter/p1_packet.h:23-28',
  },
  {
    start: 9,
    end: 10,
    name: 'crcErrors',
    type: 'uint16 LE',
    group: 'status',
    description:
      'P1 telegrams dropped since the transmitter started (bad CRC or cut off). Wraps at 65535. Shown in Home Assistant as P1 CRC errors.',
    source: 'P1LoRaTransmitter/p1_packet.h:10; P1LoRaTransmitter/P1LoRaTransmitter.ino:32',
  },
  {
    start: 11,
    end: 14,
    name: 'energyImportT1',
    type: 'uint32 LE',
    group: 'meter',
    description: 'Energy imported, tariff 1 (OBIS 1-0:1.8.11). Stored in Wh.',
    source: 'P1LoRaTransmitter/p1_packet.h:11; P1LoRaTransmitter/p1_packet.cpp:4',
  },
  {
    start: 15,
    end: 18,
    name: 'energyImportT2',
    type: 'uint32 LE',
    group: 'meter',
    description: 'Energy imported, tariff 2 (OBIS 1-0:1.8.12). Stored in Wh.',
    source: 'P1LoRaTransmitter/p1_packet.h:11; P1LoRaTransmitter/p1_packet.cpp:4',
  },
  {
    start: 19,
    end: 22,
    name: 'energyImportT3',
    type: 'uint32 LE',
    group: 'meter',
    description: 'Energy imported, tariff 3 (OBIS 1-0:1.8.13). Stored in Wh.',
    source: 'P1LoRaTransmitter/p1_packet.h:11; P1LoRaTransmitter/p1_packet.cpp:4',
  },
  {
    start: 23,
    end: 26,
    name: 'energyExportT1',
    type: 'uint32 LE',
    group: 'meter',
    description: 'Energy exported, tariff 1 (OBIS 1-0:2.8.11). Stored in Wh.',
    source: 'P1LoRaTransmitter/p1_packet.h:11; P1LoRaTransmitter/p1_packet.cpp:5',
  },
  {
    start: 27,
    end: 30,
    name: 'energyExportT2',
    type: 'uint32 LE',
    group: 'meter',
    description: 'Energy exported, tariff 2 (OBIS 1-0:2.8.12). Stored in Wh.',
    source: 'P1LoRaTransmitter/p1_packet.h:11; P1LoRaTransmitter/p1_packet.cpp:5',
  },
  {
    start: 31,
    end: 34,
    name: 'energyExportT3',
    type: 'uint32 LE',
    group: 'meter',
    description: 'Energy exported, tariff 3 (OBIS 1-0:2.8.13). Stored in Wh.',
    source: 'P1LoRaTransmitter/p1_packet.h:11; P1LoRaTransmitter/p1_packet.cpp:5',
  },
  {
    start: 35,
    end: 35,
    name: 'tariff',
    type: 'uint8',
    group: 'meter',
    description: 'Active tariff (OBIS 0-0:96.14.1), no decimals.',
    source: 'P1LoRaTransmitter/p1_packet.h:12; P1LoRaTransmitter/p1_packet.cpp:6',
  },
  {
    start: 36,
    end: 37,
    name: 'powerImport',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Active power imported (OBIS 1-0:1.7.0). Stored in W, clamped to 65535.',
    source: 'P1LoRaTransmitter/p1_packet.h:13; P1LoRaTransmitter/p1_packet.cpp:7',
  },
  {
    start: 38,
    end: 39,
    name: 'powerExport',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Active power exported (OBIS 1-0:2.7.0). Stored in W, clamped to 65535.',
    source: 'P1LoRaTransmitter/p1_packet.h:13; P1LoRaTransmitter/p1_packet.cpp:7',
  },
  {
    start: 40,
    end: 41,
    name: 'powerL1',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Active power imported, phase L1 (OBIS 1-0:21.7.0). Stored in W.',
    source: 'P1LoRaTransmitter/p1_packet.h:13; P1LoRaTransmitter/p1_packet.cpp:7',
  },
  {
    start: 42,
    end: 43,
    name: 'powerL2',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Active power imported, phase L2 (OBIS 1-0:41.7.0). Stored in W.',
    source: 'P1LoRaTransmitter/p1_packet.h:13; P1LoRaTransmitter/p1_packet.cpp:8',
  },
  {
    start: 44,
    end: 45,
    name: 'powerL3',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Active power imported, phase L3 (OBIS 1-0:61.7.0). Stored in W.',
    source: 'P1LoRaTransmitter/p1_packet.h:13; P1LoRaTransmitter/p1_packet.cpp:8',
  },
  {
    start: 46,
    end: 47,
    name: 'voltageL1',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Voltage L1 (OBIS 1-0:32.7.0). Stored in 0.1 V.',
    source: 'P1LoRaTransmitter/p1_packet.h:14; P1LoRaTransmitter/p1_packet.cpp:9',
  },
  {
    start: 48,
    end: 49,
    name: 'voltageL2',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Voltage L2 (OBIS 1-0:52.7.0). Stored in 0.1 V.',
    source: 'P1LoRaTransmitter/p1_packet.h:14; P1LoRaTransmitter/p1_packet.cpp:9',
  },
  {
    start: 50,
    end: 51,
    name: 'voltageL3',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Voltage L3 (OBIS 1-0:72.7.0). Stored in 0.1 V.',
    source: 'P1LoRaTransmitter/p1_packet.h:14; P1LoRaTransmitter/p1_packet.cpp:9',
  },
  {
    start: 52,
    end: 53,
    name: 'currentL1',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Current L1 (OBIS 1-0:31.7.0). Stored in 0.01 A.',
    source: 'P1LoRaTransmitter/p1_packet.h:15; P1LoRaTransmitter/p1_packet.cpp:10',
  },
  {
    start: 54,
    end: 55,
    name: 'currentL2',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Current L2 (OBIS 1-0:51.7.0). Stored in 0.01 A.',
    source: 'P1LoRaTransmitter/p1_packet.h:15; P1LoRaTransmitter/p1_packet.cpp:10',
  },
  {
    start: 56,
    end: 57,
    name: 'currentL3',
    type: 'uint16 LE',
    group: 'meter',
    description: 'Current L3 (OBIS 1-0:71.7.0). Stored in 0.01 A.',
    source: 'P1LoRaTransmitter/p1_packet.h:15; P1LoRaTransmitter/p1_packet.cpp:10',
  },
  {
    start: 58,
    end: 58,
    name: 'crc8',
    type: 'uint8',
    group: 'crc',
    description:
      'CRC-8, polynomial 0x07, init 0, over bytes 0-57. Mismatch means the packet is rejected.',
    source: 'P1LoRaTransmitter/p1_packet.h:16; P1LoRaTransmitter/p1_packet.cpp:30-40, 69',
  },
]
