import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arbHostMessage, arbPhoneMessage } from './arbitraries'
import { decodeHostMessage, decodePhoneMessage, encodeHostMessage, encodePhoneMessage } from './codec'

describe('codec round-trip', () => {
  // Property 1: For any valid HostMessage m, decode(encode(m)) deep-equals m.
  it('For any valid ControllerManifest message, decode(encode(m)) deep-equals m', () => {
    fc.assert(
      fc.property(arbHostMessage, (m) => {
        expect(decodeHostMessage(encodeHostMessage(m))).toEqual({ ok: true, value: m })
      }),
      { numRuns: 1000 },
    )
  })

  // Property 2: For any valid PhoneMessage e, decode(encode(e)) deep-equals e.
  it('For any valid phone message, decode(encode(e)) deep-equals e', () => {
    fc.assert(
      fc.property(arbPhoneMessage, (e) => {
        expect(decodePhoneMessage(encodePhoneMessage(e))).toEqual({ ok: true, value: e })
      }),
      { numRuns: 1000 },
    )
  })
})