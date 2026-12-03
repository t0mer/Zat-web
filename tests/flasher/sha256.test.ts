import { describe, expect, it } from 'vitest'
import { hashMatches, sha256Hex } from '../../src/flasher/sha256'

const enc = (s: string) => new TextEncoder().encode(s)

describe('sha256Hex', () => {
  it('matches the FIPS 180-4 test vector for "abc"', async () => {
    expect(await sha256Hex(enc('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('hashes the empty input', async () => {
    expect(await sha256Hex(new Uint8Array(0))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )
  })

  it('verifies a matching digest case-insensitively and rejects a changed byte', async () => {
    const data = enc('zat')
    const digest = await sha256Hex(data)
    expect(await hashMatches(data, digest.toUpperCase())).toBe(true)
    expect(await hashMatches(enc('zaT'), digest)).toBe(false)
  })
})
