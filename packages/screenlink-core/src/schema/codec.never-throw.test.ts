import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arbHostMessage, arbJunk, arbMutatedPacket, arbPhoneMessage } from './arbitraries'
import { type DecodeResult, decodeHostMessage, decodePhoneMessage } from './codec'
import { DECODE_ERROR_CODES } from './errors'
import { PhoneMessage } from './events'
import { HostMessage } from './manifest'

function assertWellFormed(r: DecodeResult<unknown>, schema: { safeParse(x: unknown): { success: boolean } }) {
  if (r.ok) {
    expect(schema.safeParse(r.value).success).toBe(true)
    return
  }
  expect(DECODE_ERROR_CODES).toContain(r.error.code)
  expect(typeof r.error.message).toBe('string')
  expect(Array.isArray(r.error.issues)).toBe(true)
  expect(JSON.parse(JSON.stringify(r.error))).toEqual(r.error)
}

const arbHostle = fc.oneof(arbJunk, arbMutatedPacket(arbHostMessage), arbMutatedPacket(arbPhoneMessage))

describe('codec never throws', () => {
  // Property 3: For any input x, decode*(x) returns a valid value or a well-formed DecodeError and never throws.
  it('For any input, decodeHostMessage returns ok or a structured error', () => {
    fc.assert(fc.property(arbHostle, (x) => assertWellFormed(decodeHostMessage(x), HostMessage)), {
      numRuns: 1000,
    })
  })

  it('For any input, decodePhoneMessage returns ok or a structured error', () => {
    fc.assert(fc.property(arbHostle, (x) => assertWellFormed(decodePhoneMessage(x), PhoneMessage)), {
      numRuns: 1000,
    })
  })
})