import { describe, expect, it } from 'vitest'
import { MAX_PACKET_BYTES, decodeHostMessage, decodePhoneMessage } from './codec'
import { PhoneMessage } from './events'
import { ControllerManifest } from './manifest'

const base = { manifestId: 'm1', revision: 0 }
const opt = (id: string) => ({ id, label: id })
const poll = (options: unknown[]) => ({ mode: 'poll', ...base, pollId: 'p', question: 'q?', options, locked: false })
const host = (manifest: unknown, extra: object = {}) =>
  JSON.stringify({ v: 1, ts: 0, type: 'MANIFEST', manifest, ...extra })
const joystick = { v: 1, ts: 0, playerId: 'p1', seq: 0, type: 'JOYSTICK', x: 0, y: 0 }

describe('manifest bounds', () => {
  it('rejects 1 and 7 poll options, accepts 2 and 6', () => {
    const n = (k: number) => Array.from({ length: k }, (_, i) => opt(`o${i}`))
    expect(ControllerManifest.safeParse(poll(n(1))).success).toBe(false)
    expect(ControllerManifest.safeParse(poll(n(7))).success).toBe(false)
    expect(ControllerManifest.safeParse(poll(n(2))).success).toBe(true)
    expect(ControllerManifest.safeParse(poll(n(6))).success).toBe(true)
  })
  it('rejects duplicate option ids with INVALID_PAYLOAD', () => {
    const r = decodeHostMessage(host(poll([opt('a'), opt('a')])))
    expect(r.ok === false && r.error.code).toBe('INVALID_PAYLOAD')
  })
  it('rejects duplicate card ids', () => {
    const cards = [{ id: 'a', title: 't' }, { id: 'a', title: 'u' }]
    const m = { mode: 'choice-cards', ...base, roundId: 'r', purpose: 'modifier', cards }
    expect(ControllerManifest.safeParse(m).success).toBe(false)
  })
  it('rejects slideIndex === slideCount', () => {
    const m = { mode: 'laser-pad', ...base, slideIndex: 3, slideCount: 3, showPrevNext: true, haptics: { pulseMs: 10 } }
    expect(ControllerManifest.safeParse(m).success).toBe(false)
    expect(ControllerManifest.safeParse({ ...m, slideIndex: 2 }).success).toBe(true)
  })
  it('rejects joystick with 0 or 5 buttons and deadzone of 1', () => {
    const j = (buttons: unknown[], deadzone = 0.1) => ({ mode: 'joystick', ...base, stick: { deadzone }, buttons })
    const b = (id: string) => ({ id, label: id })
    expect(ControllerManifest.safeParse(j([])).success).toBe(false)
    expect(ControllerManifest.safeParse(j(['a', 'b', 'c', 'd', 'e'].map(b))).success).toBe(false)
    expect(ControllerManifest.safeParse(j([b('a')], 1)).success).toBe(false)
  })
})

describe('numbers and keys', () => {
  it('rejects NaN and Infinity', () => {
    expect(PhoneMessage.safeParse({ ...joystick, x: NaN }).success).toBe(false)
    expect(PhoneMessage.safeParse({ ...joystick, x: Infinity }).success).toBe(false)
  })
  it('rejects 1e999 (parses to Infinity) sent as JSON', () => {
    const r = decodePhoneMessage('{"v":1,"ts":0,"playerId":"p","seq":0,"type":"JOYSTICK","x":1e999,"y":0}')
    expect(r.ok).toBe(false)
  })
  it('rejects out-of-range joystick and laser coordinates', () => {
    expect(PhoneMessage.safeParse({ ...joystick, x: 1.01 }).success).toBe(false)
    expect(PhoneMessage.safeParse({ ...joystick, type: 'LASER_MOVE', x: -0.1, y: 0 }).success).toBe(false)
  })
  it('rejects unknown keys', () => {
    expect(PhoneMessage.safeParse({ ...joystick, extra: 1 }).success).toBe(false)
  })
  it('resists prototype pollution', () => {
    const r = decodePhoneMessage('{"__proto__":{"polluted":true},"v":1,"type":"JOIN"}')
    expect(r.ok).toBe(false)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})

describe('decode error codes', () => {
  const code = (r: ReturnType<typeof decodeHostMessage>) => (r.ok ? 'OK' : r.error.code)
  it('NOT_A_STRING', () => expect(code(decodeHostMessage({ v: 1 }))).toBe('NOT_A_STRING'))
  it('INVALID_JSON', () => expect(code(decodeHostMessage('{nope'))).toBe('INVALID_JSON'))
  it('UNSUPPORTED_VERSION', () => expect(code(decodeHostMessage('{"v":2,"type":"MANIFEST"}'))).toBe('UNSUPPORTED_VERSION'))
  it('UNKNOWN_TYPE', () => expect(code(decodeHostMessage('{"v":1,"type":"NOPE"}'))).toBe('UNKNOWN_TYPE'))
  it('UNKNOWN_TYPE for a phone type sent to the phone decoder direction mismatch', () =>
    expect(code(decodeHostMessage(JSON.stringify(joystick)))).toBe('UNKNOWN_TYPE'))
  it('PACKET_TOO_LARGE for 17 KiB, before parsing', () =>
    expect(code(decodeHostMessage('a'.repeat(17 * 1024)))).toBe('PACKET_TOO_LARGE'))
  it('PACKET_TOO_LARGE counts UTF-8 bytes, not characters', () => {
    const multibyte = '"' + '\u20ac'.repeat(MAX_PACKET_BYTES / 3 + 1) + '"'
    expect(code(decodeHostMessage(multibyte))).toBe('PACKET_TOO_LARGE')
  })
  it('survives deeply nested arrays', () => {
    expect(code(decodeHostMessage('['.repeat(16000)))).toBe('INVALID_JSON')
    expect(decodeHostMessage('['.repeat(5000) + ']'.repeat(5000)).ok).toBe(false)
  })
})