/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDefines } from '../../scripts/lib/configH'
import {
  checkAirRates,
  checkCoreVersion,
  checkDefines,
  checkEntityKeys,
  checkSetupAp,
  extractFirmwareEntityKeys,
} from '../../scripts/lib/checkSync'

const FIXTURES = join(process.cwd(), 'tests', 'fixtures', 'zat')
const rx = parseDefines(readFileSync(join(FIXTURES, 'config-rx.h'), 'utf8'))
const tx = parseDefines(readFileSync(join(FIXTURES, 'config-tx.h'), 'utf8'))
const rxText = readFileSync(join(FIXTURES, 'config-rx.h'), 'utf8')

const AIR = [
  { level: 0, modulation: 'SF11/125k', bps: 336 },
  { level: 1, modulation: 'SF11/250k', bps: 1075 },
  { level: 2, modulation: 'SF11/500k', bps: 2148 },
  { level: 3, modulation: 'SF8/250k', bps: 6250 },
  { level: 4, modulation: 'SF8/500k', bps: 10417 },
  { level: 5, modulation: 'SF7/500k', bps: 18229 },
  { level: 6, modulation: 'SF6/500k', bps: 37500 },
  { level: 7, modulation: 'SF5/500k', bps: 62500 },
]

describe('checkDefines', () => {
  it('passes when the data matches both config.h files', () => {
    const [r] = checkDefines(tx, rx, [
      { define: 'LR22_CHANNEL', txDefault: '41', rxDefault: '41' },
      { define: 'NETWORK_ID', txDefault: '0xA101', rxDefault: '41217' },
      { define: 'LR22_POWER_DBM', txDefault: '20', rxDefault: '10' },
    ])
    expect(r?.status).toBe('pass')
  })

  it('fails on a changed default and names the define', () => {
    const [r] = checkDefines(tx, rx, [
      { define: 'LR22_POWER_DBM', txDefault: '20', rxDefault: '14' },
    ])
    expect(r?.status).toBe('fail')
    expect(r?.detail).toContain('LR22_POWER_DBM: RX config.h=10 data=14')
  })

  it('fails when a data define is missing from config.h', () => {
    const [r] = checkDefines(tx, rx, [{ define: 'NOT_THERE', rxDefault: '1' }])
    expect(r?.detail).toContain('NOT_THERE: not defined in RX config.h')
  })

  it('fails when config.h defines a value the data omits', () => {
    const [r] = checkDefines(tx, rx, [
      { define: 'TEST_MODE', txDefault: '0' },
      { define: 'TX_PERIOD_MS' },
    ])
    expect(r?.status).toBe('fail')
    expect(r?.detail).toContain('TX_PERIOD_MS: RX config.h defines it')
  })
})

describe('checkAirRates', () => {
  it('passes when every level and bit rate matches the comment table', () => {
    expect(checkAirRates(rxText, AIR)[0]?.status).toBe('pass')
  })

  it('fails on a wrong bit rate and on a missing level', () => {
    const bad = AIR.map((r) => (r.level === 3 ? { ...r, bps: 6000 } : r)).filter(
      (r) => r.level !== 7,
    )
    const [r] = checkAirRates(rxText, bad)
    expect(r?.status).toBe('fail')
    expect(r?.detail).toContain('level 3')
    expect(r?.detail).toContain('level 7 missing from site data')
  })

  it('fails when config.h has no table', () => {
    expect(checkAirRates('#define X 1\n', AIR)[0]?.status).toBe('fail')
  })
})

describe('entity keys', () => {
  const sources = [
    {
      name: 'P1LoRaReceiver.ino',
      text: '{"energy_t1", "Energy T1", F_ENERGY_T1, "kWh"},\n{"rssi", "LoRa RSSI", -1, "dBm"},',
    },
  ]

  it('extracts keys from the discovery table', () => {
    expect([...extractFirmwareEntityKeys(sources)].sort()).toEqual(['energy_t1', 'rssi'])
  })

  it('fails for a site key that is absent and warns for a firmware key the site lacks', () => {
    const results = checkEntityKeys(sources, ['energy_t1', 'power'])
    expect(results[0]?.status).toBe('fail')
    expect(results[0]?.detail).toContain('"power"')
    expect(results[1]?.status).toBe('warn')
    expect(results[1]?.detail).toContain('rssi')
  })
})

describe('setup AP', () => {
  const fw = [
    {
      name: 'a.ino',
      text: 'static const char *ssid = "Zat-RX-%04X"; static const char *tx = "Zat-TX-%04X";\n#define SETUP_AP_PASSWORD "Test-Pass-Synthetic-1"',
    },
  ]

  it('passes when the setup page shows the firmware password', () => {
    const r = checkSetupAp(fw, 'Join Zat-RX with password Test-Pass-Synthetic-1')
    expect(r.map((x) => x.status)).toEqual(['pass', 'pass'])
  })

  it('fails when the setup page shows a different password, without echoing either value', () => {
    const r = checkSetupAp(fw, 'password is old-one')
    expect(r[1]?.status).toBe('fail')
    expect(JSON.stringify(r)).not.toContain('Test-Pass-Synthetic-1')
    expect(JSON.stringify(r)).not.toContain('old-one')
  })

  it('warns when the password is not in the checked sources or no setup page exists', () => {
    expect(
      checkSetupAp([{ name: 'a.ino', text: 'Zat-RX-%04X Zat-TX-%04X' }], null)[1]?.status,
    ).toBe('warn')
    expect(checkSetupAp(fw, null)[1]?.status).toBe('warn')
  })

  it('fails when the SSID patterns are absent', () => {
    expect(checkSetupAp([{ name: 'a.ino', text: 'nothing' }], null)[0]?.status).toBe('fail')
  })
})

describe('core version', () => {
  it('fails without the guard and passes with guard plus site statement', () => {
    expect(checkCoreVersion([{ name: 'a.ino', text: '' }], ['3.3.12'])[0]?.status).toBe('fail')
    const ok = checkCoreVersion(
      [{ name: 'a.ino', text: '#if !ESP_ARDUINO_VERSION_VAL(3, 3, 12)\n#error x\n#endif' }],
      ['Use core 3.3.12'],
    )
    expect(ok.map((r) => r.status)).toEqual(['pass', 'pass'])
    expect(checkCoreVersion([{ name: 'a.ino', text: '' }], null)[1]?.status).toBe('warn')
  })
})
