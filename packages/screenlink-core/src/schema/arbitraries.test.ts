import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arbControllerManifest, arbHostMessage, arbPhoneMessage } from './arbitraries'
import { PHONE_MESSAGE_TYPES, PhoneMessage } from './events'
import { CONTROLLER_MODES, ControllerManifest, HOST_MESSAGE_TYPES, HostMessage } from './manifest'

// Guards against an arbitrary drifting away from its schema and silently weakening the round-trip property.
describe('arbitraries stay in sync with schemas', () => {
  it('arbControllerManifest only produces valid manifests', () => {
    fc.assert(
      fc.property(arbControllerManifest, (m) => ControllerManifest.safeParse(m).success),
      { numRuns: 1000 },
    )
  })
  it('arbHostMessage only produces valid host messages', () => {
    fc.assert(
      fc.property(arbHostMessage, (m) => HostMessage.safeParse(m).success),
      { numRuns: 1000 },
    )
  })
  it('arbPhoneMessage only produces valid phone messages', () => {
    fc.assert(
      fc.property(arbPhoneMessage, (m) => PhoneMessage.safeParse(m).success),
      { numRuns: 1000 },
    )
  })
  it('arbControllerManifest covers every controller mode', () => {
    const seen = new Set<string>()
    fc.assert(fc.property(arbControllerManifest, (m) => void seen.add(m.mode)), { numRuns: 2000 })
    expect([...seen].sort()).toEqual([...CONTROLLER_MODES].sort())
  })
  it('arbHostMessage covers every host message type', () => {
    const seen = new Set<string>()
    fc.assert(fc.property(arbHostMessage, (m) => void seen.add(m.type)), { numRuns: 2000 })
    expect([...seen].sort()).toEqual([...HOST_MESSAGE_TYPES].sort())
  })
  it('arbPhoneMessage covers every phone message type', () => {
    const seen = new Set<string>()
    fc.assert(fc.property(arbPhoneMessage, (m) => void seen.add(m.type)), { numRuns: 2000 })
    expect([...seen].sort()).toEqual([...PHONE_MESSAGE_TYPES].sort())
  })
})