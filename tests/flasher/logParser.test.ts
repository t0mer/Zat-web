import { describe, expect, it } from 'vitest'
import { parseLine } from '../../src/flasher/logParser'

// Sample lines copied from the real firmware printf/println calls
// (P1LoRaTransmitter/P1LoRaTransmitter.ino, P1LoRaReceiver/P1LoRaReceiver.ino, lr22.cpp).
describe('parseLine: firmware output', () => {
  it('LR22 ready (transmitter and receiver)', () => {
    expect(parseLine('LR22 ready (2 setting(s) changed)')).toEqual({
      type: 'lr22Ready',
      changed: 2,
    })
    expect(parseLine('LR22 ready (0 setting(s) changed)\r')).toEqual({
      type: 'lr22Ready',
      changed: 0,
    })
  })

  it('LR22 no answer to +++ (lr22.cpp)', () => {
    expect(parseLine('LR22: no answer to +++ (check wiring, 9600 baud)')).toEqual({
      type: 'lr22NoAnswer',
    })
  })

  it('LR22 not answering (fallback at boot)', () => {
    expect(parseLine('LR22 not answering; sending anyway with its current settings')).toEqual({
      type: 'lr22NotAnswering',
    })
    expect(parseLine('LR22 not answering; listening anyway with its current settings')).toEqual({
      type: 'lr22NotAnswering',
    })
  })

  it('TX seq data line, with and without the LR22 busy suffix', () => {
    expect(parseLine('TX seq=42 data')).toEqual({ type: 'txData', seq: 42, busyFailure: false })
    expect(parseLine('TX seq=43 data FAILED: LR22 busy')).toEqual({
      type: 'txData',
      seq: 43,
      busyFailure: true,
    })
  })

  it('TX seq status line (no P1 data)', () => {
    expect(parseLine('TX seq=7 status (no P1 data)')).toEqual({
      type: 'txStatus',
      seq: 7,
      busyFailure: false,
    })
    expect(parseLine('TX seq=8 status (no P1 data) FAILED: LR22 busy')).toEqual({
      type: 'txStatus',
      seq: 8,
      busyFailure: true,
    })
  })

  it('RX packet line: seq and RSSI, including negative RSSI', () => {
    expect(parseLine('RX seq=1234 fields=0x0FFFF RSSI=-62 received=1200 lost=3')).toEqual({
      type: 'rxPacket',
      seq: 1234,
      rssi: -62,
    })
  })

  it('RX status with RSSI 0 still parses', () => {
    expect(parseLine('RX seq=5 fields=0x00000 RSSI=0 received=5 lost=0')).toEqual({
      type: 'rxPacket',
      seq: 5,
      rssi: 0,
    })
  })

  it('WiFi connected, IP and WiFi disconnected', () => {
    expect(parseLine('WiFi connected, IP 192.168.1.50')).toEqual({
      type: 'wifiConnected',
      ip: '192.168.1.50',
    })
    expect(parseLine('WiFi disconnected')).toEqual({ type: 'wifiDisconnected' })
  })

  it('MQTT connecting ok and failed with state code', () => {
    expect(parseLine('MQTT connecting... ok')).toEqual({ type: 'mqttOk' })
    expect(parseLine('MQTT connecting... failed, state 5')).toEqual({
      type: 'mqttFailed',
      state: 5,
    })
    expect(parseLine('MQTT connecting... failed, state -2')).toEqual({
      type: 'mqttFailed',
      state: -2,
    })
  })

  it('MQTT discovery published', () => {
    expect(parseLine('MQTT discovery published')).toEqual({ type: 'mqttDiscovery' })
  })

  it('P1 telegram dropped for bad CRC, with and without the running total', () => {
    expect(parseLine('P1 telegram dropped: bad CRC (total 12)')).toEqual({
      type: 'p1CrcDropped',
      total: 12,
    })
    expect(parseLine('P1 telegram dropped: bad CRC')).toEqual({ type: 'p1CrcDropped', total: null })
  })
})

describe('parseLine: spec 9.5 patterns (not present in the repo firmware, unverified)', () => {
  it('transmitter setup AP password line', () => {
    expect(
      parseLine('Setup AP Zat-TX-A101 password=Xk9-pq2Lm; hold BOOT for 2 seconds to reopen'),
    ).toEqual({ type: 'txSetupAp', ssid: 'Zat-TX-A101', password: 'Xk9-pq2Lm' })
  })

  it('receiver setup AP started line', () => {
    expect(parseLine('Setup AP Zat-RX-A101 started')).toEqual({
      type: 'rxSetupAp',
      ssid: 'Zat-RX-A101',
    })
  })
})

describe('parseLine: rejects non-matching lines', () => {
  it.each([
    '',
    '   ',
    'rst:0x1 (POWERON_RESET),boot:0x13',
    'TX seq= data',
    'TX seq=1 data-ish',
    'RX seq=1 without rssi',
    'MQTT connecting... timeout',
    'Wifi connected, IP 1.2.3.4',
    'LR22 ready',
    'prefix TX seq=1 data',
  ])('returns null for %j', (line) => {
    expect(parseLine(line)).toBeNull()
  })
})
