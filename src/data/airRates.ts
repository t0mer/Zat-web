// LR22 air-rate levels. The bps and modulation values come from the comment table in
// P1LoRaTransmitter/config.h:9-13 (same table in P1LoRaReceiver/config.h:9-13), which cites
// the DX-LR22-900T22D application guide 5.3.2. That guide is not in the repo, so the bps
// figures are unverified. The firmware only sends "AT+LEVEL<n>" (lr22.cpp:143) and has no
// rate table of its own, so the code and the comment agree on the level number only.
import type { AirRate } from './types'

export const AIR_RATES: AirRate[] = [
  {
    level: 0,
    modulation: 'SF11/125k',
    bps: 336,
    description: 'Comment table only (config.h:10). Code sends AT+LEVEL0 unchanged.',
    source: 'P1LoRaTransmitter/config.h:10',
  },
  {
    level: 1,
    modulation: 'SF11/250k',
    bps: 1075,
    description: 'Comment table only (config.h:11). Code sends AT+LEVEL1 unchanged.',
    source: 'P1LoRaTransmitter/config.h:11',
  },
  {
    level: 2,
    modulation: 'SF11/500k',
    bps: 2148,
    description: 'Comment table only (config.h:12). Code sends AT+LEVEL2 unchanged.',
    source: 'P1LoRaTransmitter/config.h:12',
  },
  {
    level: 3,
    modulation: 'SF8/250k',
    bps: 6250,
    description:
      'Default. Comment table only (config.h:13). The firmware sends a 59-byte reading in about 0.1 s.',
    source: 'P1LoRaTransmitter/config.h:13',
  },
  {
    level: 4,
    modulation: 'SF8/500k',
    bps: 10417,
    description: 'Comment table only (config.h:10). Code sends AT+LEVEL4 unchanged.',
    source: 'P1LoRaTransmitter/config.h:10',
  },
  {
    level: 5,
    modulation: 'SF7/500k',
    bps: 18229,
    description: 'Comment table only (config.h:11). Code sends AT+LEVEL5 unchanged.',
    source: 'P1LoRaTransmitter/config.h:11',
  },
  {
    level: 6,
    modulation: 'SF6/500k',
    bps: 37500,
    description: 'Comment table only (config.h:12). Code sends AT+LEVEL6 unchanged.',
    source: 'P1LoRaTransmitter/config.h:12',
  },
  {
    level: 7,
    modulation: 'SF5/500k',
    bps: 62500,
    description: 'Comment table only (config.h:13). Code sends AT+LEVEL7 unchanged.',
    source: 'P1LoRaTransmitter/config.h:13',
  },
]
