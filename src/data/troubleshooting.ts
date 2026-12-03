// Troubleshooting: serial log line -> likely cause -> checks.
//
// Causes and checks come from the README "Troubleshooting" table (README.md, lines 430-442).
// logPattern is the text as it appears in the firmware source, so the log parser can match it.
// Where the README shows a line with placeholders (<n>, …), the pattern here is the literal
// text from the source. Rows whose symptom is an absence of log output use the line whose
// absence signals the problem, and say so in `cause`.
//
// Known README/firmware mismatch, resolved in favour of the code:
//   README: "TX seq=… FAILED: LR22 busy"
//   Code:   "TX seq=<n> data FAILED: LR22 busy" or "TX seq=<n> status (no P1 data) FAILED: LR22 busy"
//           (P1LoRaTransmitter/P1LoRaTransmitter.ino:39-40). The pattern below is the shared
//           suffix, so it matches both forms.
// Also: the MQTT failure line is printed in two calls (P1LoRaReceiver.ino:179-187), so the
// serial line reads "MQTT connecting... failed, state <n>". Only "failed, state " is one literal.

import type { TroubleshootingItem } from './types'

export const TROUBLESHOOTING: TroubleshootingItem[] = [
  {
    id: 'lr22-no-answer',
    logPattern: 'LR22: no answer to +++ (check wiring, 9600 baud)',
    cause:
      "TXD and RXD swapped, wrong RX/TX pins, or the module is not powered. The board keeps running with the module's current settings.",
    fixSteps: [
      'Check that TXD and RXD are crossed between the module and the ESP32.',
      'Check the ESP32 pins: PIN_LR22_RX (26) and PIN_LR22_TX (27) in config.h.',
      'Check that the DX-LR22 has power.',
    ],
    source:
      'P1LoRaTransmitter/lr22.cpp:123 (message); P1LoRaTransmitter/P1LoRaTransmitter.ino:82; P1LoRaTransmitter/config.h:42-43; README.md:432',
  },
  {
    id: 'lr22-not-supported',
    logPattern: 'not supported here, skipped',
    cause:
      'The module firmware does not know that AT command. Harmless if the remaining settings match the other side.',
    fixSteps: [
      'If the other settings match between the transmitter and the receiver, no action is needed.',
    ],
    source: 'P1LoRaTransmitter/lr22.cpp:136 (message); README.md:433',
  },
  {
    id: 'tx-lr22-busy',
    logPattern: 'FAILED: LR22 busy',
    cause: 'The AUX line stayed high for 500 ms, so the packet was not sent.',
    fixSteps: ['Check the AUX wiring to PIN_LR22_AUX (GPIO 25).'],
    source:
      'P1LoRaTransmitter/P1LoRaTransmitter.ino:39-40 (message); P1LoRaTransmitter/lr22.cpp:159 (500 ms wait); P1LoRaTransmitter/config.h:44 (AUX pin); README.md:434',
  },
  {
    id: 'p1-bad-crc',
    logPattern: 'P1 telegram dropped: bad CRC',
    cause:
      'Noise on the line or a loose P1 cable. The count is also shown in Home Assistant as P1 CRC errors.',
    fixSteps: [
      'Check the P1 cable connection.',
      'Watch the P1 CRC errors count in Home Assistant to see if it keeps rising.',
    ],
    source:
      'P1LoRaTransmitter/P1LoRaTransmitter.ino:112 (message); P1LoRaReceiver/P1LoRaReceiver.ino:253 (p1_crc_errors published); README.md:435',
  },
  {
    id: 'tx-no-p1-data',
    logPattern: 'status (no P1 data)',
    cause:
      "The transmitter gets no valid telegrams. Possible causes are the P1 Data wiring, the pull-up, the Data Request resistor, the ground, or the meter's P1 port being disabled.",
    fixSteps: [
      'Check the P1 Data wiring to GPIO 16 and its pull-up to 3.3 V.',
      'Check the resistor between P1 pins 1 and 2 (Data Request).',
      'Check the ground connection.',
      "Check that the meter's P1 port is enabled.",
    ],
    source:
      'P1LoRaTransmitter/P1LoRaTransmitter.ino:39 (message); P1LoRaTransmitter/config.h:47 (GPIO 16); README.md:436',
  },
  {
    id: 'rx-other-network',
    logPattern: 'RX from another network',
    cause:
      'Another transmitter/receiver pair is using the same channel. Use different NETWORK_ID values.',
    fixSteps: [
      'Set a different NETWORK_ID on your pair, or move the other pair to another channel.',
    ],
    source: 'P1LoRaReceiver/P1LoRaReceiver.ino:230 (message); README.md:437',
  },
  {
    id: 'rx-no-valid-packet',
    logPattern: 'RX %u bytes, no valid packet',
    cause:
      'Bytes arrived but held no valid packet. Either another LoRa device is on the same channel and air rate, or the two sketches have different copies of p1_packet.*.',
    fixSteps: [
      'Check whether another LoRa device uses the same channel and air rate.',
      'Make sure both sketches have identical p1_packet.h and p1_packet.cpp.',
    ],
    source: 'P1LoRaReceiver/P1LoRaReceiver.ino:288 (message); README.md:438',
  },
  {
    id: 'rx-no-rx-lines',
    logPattern: 'RX seq=',
    cause:
      'No "RX seq=" line appears at all. Either the two sides use a different LR22_LEVEL or LR22_CHANNEL (the modules cannot hear each other), or the transmitter is not sending.',
    fixSteps: [
      'Check that LR22_LEVEL and LR22_CHANNEL match on both boards.',
      'Check the transmitter serial log for "TX seq=" lines.',
    ],
    source: 'P1LoRaReceiver/P1LoRaReceiver.ino:242 (message); README.md:439',
  },
  {
    id: 'mqtt-failed-state',
    logPattern: 'failed, state ',
    cause:
      'Wrong MQTT_HOST, port or credentials. The number after "failed, state" is the PubSubClient state code (for example 5 = not authorized).',
    fixSteps: [
      'Check MQTT_HOST, the port, and the MQTT user and password.',
      'Look up the PubSubClient state code in the log line (5 = not authorized).',
    ],
    source:
      'P1LoRaReceiver/P1LoRaReceiver.ino:179-187 (message split across print calls); README.md:440',
  },
  {
    id: 'meter-unavailable-link-on',
    logPattern: 'No meter data: entities unavailable',
    cause:
      'Status packets arrive but no meter data does. The cause is the same as "status (no P1 data)".',
    fixSteps: ['Follow the checks for "TX seq= status (no P1 data)" above.'],
    source: 'P1LoRaReceiver/P1LoRaReceiver.ino:296 (message); README.md:441',
  },
  {
    id: 'energy-sensors-empty',
    logPattern: 'P1 ok #',
    cause:
      'The meter uses different OBIS codes, so the energy fields are never set. A telegram that parses but reports fields=0x0 (or a mask without the energy bits) shows this. A missing "P1 ok #" line means no valid telegram at all.',
    fixSteps: [
      'Compare the OBIS codes in your meter telegram with the table in src/data/obis.ts (from P1_FIELDS in P1LoRaTransmitter/p1_packet.cpp:3-10).',
      'See the Hardware section of the README for the supported meters.',
    ],
    source:
      'P1LoRaTransmitter/P1LoRaTransmitter.ino:104 (message); P1LoRaTransmitter/p1_packet.cpp:3-10; README.md:442',
  },
]
