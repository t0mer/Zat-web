import { describe, expect, it } from 'vitest'
import { SERIAL_FILTERS } from '../../src/flasher/usbIds'

describe('SERIAL_FILTERS', () => {
  it('lists the six DevKit bridge IDs from spec 9.3', () => {
    expect(SERIAL_FILTERS).toEqual([
      { usbVendorId: 0x10c4, usbProductId: 0xea60 },
      { usbVendorId: 0x1a86, usbProductId: 0x7523 },
      { usbVendorId: 0x1a86, usbProductId: 0x55d4 },
      { usbVendorId: 0x1a86, usbProductId: 0x55d3 },
      { usbVendorId: 0x0403, usbProductId: 0x6001 },
      { usbVendorId: 0x0403, usbProductId: 0x6015 },
    ])
  })
})
