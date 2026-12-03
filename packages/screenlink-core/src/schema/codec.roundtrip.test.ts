import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arbControllerManifest, arbHostMessage, arbPhoneMessage } from './arbitraries'
import { decodeHostMessage, decodePhoneMessage, encodeHostMessage, encodePhoneMessage } from './codec'
import type { HostMessage } from './manifest'

describe('codec round-trip', () => {
  // Property 1: For any valid ControllerManifest m, decode(encode(m)) deep-equals m. All 1,000 runs are manifests.
  it('For any valid ControllerManifest, decode(encode(m)) deep-equals m', () => {
    fc.assert(
      fc.property(arbControllerManifest, fc.nat(), (manifest, ts) => {
        const m: HostMessage = { v: 1, ts, type: 'MANIFEST', manifest }
        expect(decodeHostMessage(encodeHostMessage(m))).toEqual({ ok: true, value: m })
      }),
      { numRuns: 1000 },
    )
  })

  it('For any valid host message (manifest, notice, haptic, pong), decode(encode(m)) deep-equals m', () => {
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
