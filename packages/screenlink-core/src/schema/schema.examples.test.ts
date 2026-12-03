import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { MAX_PACKET_BYTES, decodeHostMessage, decodePhoneMessage, encodeHostMessage } from './codec'
import { PhoneMessage } from './events'
import { ControllerManifest, type HostMessage } from './manifest'
import { cleanText, clipText, isCleanText } from './primitives'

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

describe('free text', () => {
  const submit = (text: string) =>
    PhoneMessage.safeParse({ v: 1, ts: 0, playerId: 'p1', seq: 0, type: 'QA_SUBMIT', text }).success

  it('accepts tabs, newlines and emoji, and refuses other control characters and unpaired surrogates', () => {
    expect(submit('line one\nline two\tand a ghost 👻')).toBe(true)
    expect(submit('bell\u0007')).toBe(false)
    expect(submit('nul\u0000')).toBe(false)
    expect(submit('del\u007f')).toBe(false)
    expect(submit('lone \ud83d high')).toBe(false)
    expect(submit('lone \udc7b low')).toBe(false)
  })

  it('rejects duplicate joystick button ids', () => {
    const buttons = [{ id: 'a', label: 'A' }, { id: 'a', label: 'B' }]
    expect(ControllerManifest.safeParse({ mode: 'joystick', ...base, stick: { deadzone: 0.1 }, buttons }).success).toBe(false)
  })

  it('a Q&A manifest at every limit still fits in one packet', () => {
    const ctl = '\u0001' // ids may hold control characters: 6 bytes each once JSON-escaped
    const worst = '\ud7ff' // the most a free-text character costs: 3 bytes per UTF-16 unit
    const manifest = {
      mode: 'qa',
      manifestId: ctl.repeat(64),
      revision: Number.MAX_SAFE_INTEGER,
      sessionId: ctl.repeat(64),
      prompt: worst.repeat(120),
      canSubmit: true,
      questions: Array.from({ length: 10 }, (_, i) => ({
        id: ctl.repeat(63) + String.fromCharCode(0x41 + i),
        text: worst.repeat(280),
        votes: Number.MAX_SAFE_INTEGER,
      })),
    }
    const raw = encodeHostMessage({ v: 1, ts: Number.MAX_SAFE_INTEGER, type: 'MANIFEST', manifest } as HostMessage)
    expect(new TextEncoder().encode(raw).byteLength).toBeLessThanOrEqual(MAX_PACKET_BYTES)
    expect(decodeHostMessage(raw).ok).toBe(true)
  })

  it('clipText never splits a surrogate pair', () => {
    expect(clipText('ab👻', 3)).toBe('ab')
    expect(clipText('ab👻', 4)).toBe('ab👻')
    expect(clipText('abc', 10)).toBe('abc')
  })

  it('For any string, cleanText returns acceptable free text within the limit', () => {
    const anyUnit = fc.integer({ min: 0, max: 0xffff }).map((c) => String.fromCharCode(c))
    fc.assert(
      fc.property(fc.string({ unit: anyUnit, maxLength: 400 }), fc.integer({ min: 0, max: 300 }), (s, max) => {
        const out = cleanText(s, max)
        expect(out.length).toBeLessThanOrEqual(max)
        expect(isCleanText(out)).toBe(true)
        if (isCleanText(s) && s.length <= max) expect(out).toBe(s)
      }),
      { numRuns: 1000 },
    )
  })
})
