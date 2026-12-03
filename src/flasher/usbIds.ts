// USB bridge filters for the Web Serial port picker (CLAUDE.md spec 9.3).
// Structurally compatible with the w3c SerialPortFilter type.

export interface UsbSerialFilter {
  usbVendorId: number
  usbProductId: number
}

export const SERIAL_FILTERS: readonly UsbSerialFilter[] = [
  { usbVendorId: 0x10c4, usbProductId: 0xea60 }, // Silicon Labs CP210x
  { usbVendorId: 0x1a86, usbProductId: 0x7523 }, // WCH CH340
  { usbVendorId: 0x1a86, usbProductId: 0x55d4 }, // WCH CH9102
  { usbVendorId: 0x1a86, usbProductId: 0x55d3 }, // WCH CH343
  { usbVendorId: 0x0403, usbProductId: 0x6001 }, // FTDI FT232R
  { usbVendorId: 0x0403, usbProductId: 0x6015 }, // FTDI FT231X
]
