// LR22 <-> ESP32 wiring (both boards) and P1 RJ12 wiring (transmitter only).
// GPIO numbers come from config.h; the LR22 side is checked against lr22_esp32.h:14-25.
// The P1 table is copied from the README Wiring section and is not verified by code.
import type { PinRow } from './types'

export const PIN_TABLE: PinRow[] = [
  {
    side: 'LR22',
    pin: 'TXD',
    signal: 'UART data from module to ESP32 RX',
    notes: 'Goes to GPIO26 (PIN_LR22_RX). Source: lr22_esp32.h:15, README.md:120.',
    source: 'P1LoRaTransmitter/config.h:42',
  },
  {
    side: 'LR22',
    pin: 'RXD',
    signal: 'UART data from ESP32 TX to module',
    notes: 'Goes to GPIO27 (PIN_LR22_TX). Source: lr22_esp32.h:15, README.md:121.',
    source: 'P1LoRaTransmitter/config.h:43',
  },
  {
    side: 'LR22',
    pin: 'AUX',
    signal: 'Busy flag, high while the module sends, receives or switches mode',
    notes:
      'Goes to GPIO25 (PIN_LR22_AUX), read with digitalRead in lr22_esp32.h:25. Source: README.md:122.',
    source: 'P1LoRaTransmitter/config.h:44',
  },
  {
    side: 'LR22',
    pin: 'M0, M1',
    signal: 'Mode pins, not connected',
    notes: 'AT+SWITCH0 (default) makes them module outputs. Source: lr22.h:11, README.md:123.',
    source: 'P1LoRaTransmitter/lr22.h:11',
  },
  {
    side: 'LR22',
    pin: 'VCC',
    signal: 'Power, ESP32 VIN (5 V)',
    notes:
      'Not verifiable from code. README says the module board is marked 3.3-5.5 V. Source: README.md:124.',
    source: 'README.md:124',
  },
  {
    side: 'LR22',
    pin: 'GND',
    signal: 'Ground, ESP32 GND',
    notes: 'Not verifiable from code. Source: README.md:125.',
    source: 'README.md:125',
  },
  {
    side: 'ESP32',
    pin: 'GPIO26',
    signal: 'ESP32 RX (Serial1) from LR22 TXD',
    notes: 'PIN_LR22_RX. Serial1.begin uses this pin in lr22_esp32.h:15.',
    source: 'P1LoRaTransmitter/config.h:42',
  },
  {
    side: 'ESP32',
    pin: 'GPIO27',
    signal: 'ESP32 TX (Serial1) to LR22 RXD',
    notes: 'PIN_LR22_TX. Serial1.begin uses this pin in lr22_esp32.h:15.',
    source: 'P1LoRaTransmitter/config.h:43',
  },
  {
    side: 'ESP32',
    pin: 'GPIO25',
    signal: 'LR22 AUX input',
    notes: 'PIN_LR22_AUX. Configured as INPUT in lr22_esp32.h:14.',
    source: 'P1LoRaTransmitter/config.h:44',
  },
  {
    side: 'ESP32',
    pin: 'GPIO16',
    signal: 'RX2, P1 Data input (transmitter)',
    notes:
      'PIN_P1_RX. Serial2.begin(P1_BAUD, SERIAL_8N1, PIN_P1_RX, -1, true) in P1LoRaTransmitter.ino:74, so the UART is inverted in software. Needs a 1 kΩ pull-up to 3.3 V (README.md:92).',
    source: 'P1LoRaTransmitter/config.h:47',
  },
  {
    side: 'P1',
    pin: '1',
    signal: '+5V',
    notes:
      'RJ12 pin 1 feeds ESP32 5V (VIN) and, through a 1 kΩ resistor, RJ12 pin 2. Source: README.md:135.',
    source: 'README.md:135',
  },
  {
    side: 'P1',
    pin: '2',
    signal: 'Data Request',
    notes:
      'Pulled to pin 1 (+5V) through a 1 kΩ resistor. This enables the P1 output. Source: README.md:136.',
    source: 'README.md:136',
  },
  {
    side: 'P1',
    pin: '3',
    signal: 'Data GND',
    notes: 'ESP32 GND. Source: README.md:137.',
    source: 'README.md:137',
  },
  {
    side: 'P1',
    pin: '4',
    signal: 'Not used',
    notes: 'Source: README.md:138.',
    source: 'README.md:138',
  },
  {
    side: 'P1',
    pin: '5',
    signal: 'Data (open-collector output)',
    notes:
      'ESP32 GPIO16 (RX2, PIN_P1_RX), with a 1 kΩ pull-up to 3.3 V. Pulling up to 3.3 V, not 5 V, keeps the input safe. Source: README.md:139.',
    source: 'README.md:139',
  },
  {
    side: 'P1',
    pin: '6',
    signal: 'Power GND',
    notes: 'ESP32 GND. Source: README.md:140.',
    source: 'README.md:140',
  },
]
