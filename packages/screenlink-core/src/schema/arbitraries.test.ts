import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { arbControllerManifest, arbHostMessage, arbPhoneMessage } from './arbitraries'
import { PHONE_MESSAGE_TYPES, PhoneMessage } from './events'
import { CONTROLLER_MODES, ControllerManifest, HOST_MESSAGE_TYPES, HostMessage, NOTICE_CODES } from './manifest'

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
  it('arbHostMessage covers every notice code', () => {
    const seen = new Set<string>()
    fc.assert(
      fc.property(arbHostMessage, (m) => {
        if (m.type === 'NOTICE') seen.add(m.code)
      }),
      { numRuns: 4000 },
    )
    expect([...seen].sort()).toEqual([...NOTICE_CODES].sort())
  })
  it('generates every optional field both present and absent', () => {
    const seen = new Map<string, Set<boolean>>()
    const mark = (field: string, present: boolean) => seen.set(field, (seen.get(field) ?? new Set<boolean>()).add(present))
    fc.assert(
      fc.property(arbControllerManifest, (m) => {
        if (m.mode === 'joystick') {
          mark('joystick.tilt', m.tilt !== undefined)
          for (const b of m.buttons) mark('joystick.buttons.kind', b.kind !== undefined)
        }
        if (m.mode === 'laser-pad') mark('laser-pad.actions', m.actions !== undefined)
        if (m.mode === 'choice-cards') for (const c of m.cards) mark('choice-cards.cards.body', c.body !== undefined)
        if (m.mode === 'follow') mark('follow.caption', m.caption !== undefined)
        if (m.mode === 'lobby') mark('lobby.selectedColorId', m.selectedColorId !== null)
      }),
      { numRuns: 3000 },
    )
    fc.assert(
      fc.property(arbPhoneMessage, (e) => {
        if (e.type === 'LASER_MOVE') mark('LASER_MOVE.active', e.active !== undefined)
        if (e.type === 'JOIN') {
          mark('JOIN.role', e.role !== undefined)
          mark('JOIN.key', e.key !== undefined)
        }
      }),
      { numRuns: 3000 },
    )
    expect(seen.size).toBe(9)
    for (const [field, states] of seen) expect([field, [...states].sort()]).toEqual([field, [false, true]])
  })
  it('arbPhoneMessage covers every phone message type', () => {
    const seen = new Set<string>()
    fc.assert(fc.property(arbPhoneMessage, (m) => void seen.add(m.type)), { numRuns: 2000 })
    expect([...seen].sort()).toEqual([...PHONE_MESSAGE_TYPES].sort())
  })
})