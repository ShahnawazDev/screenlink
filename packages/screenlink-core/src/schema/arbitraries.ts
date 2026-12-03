// Test-only fast-check arbitraries. Deliberately NOT exported from ./index so app bundles never import fast-check.
import fc from 'fast-check'
import type { PhoneMessage } from './events'
import { type ControllerManifest, type HostMessage, NOTICE_CODES } from './manifest'
import { PROTOCOL_VERSION } from './primitives'

// Every character free text may carry (see primitives.ts), weighted towards the ones JSON escapes and
// the BMP characters that take 3 bytes in UTF-8, the most any allowed character costs per UTF-16 unit.
// DEL (0x7f) and the surrogates (0xd800-0xdfff) are refused, so the ranges step around them.
const charIn = (min: number, max: number) => fc.integer({ min, max }).map((c) => String.fromCharCode(c))
const textUnit = fc.oneof(
  { weight: 3, arbitrary: charIn(0x20, 0x7e) },
  { weight: 3, arbitrary: charIn(0x80, 0xd7ff) },
  { weight: 1, arbitrary: charIn(0xe000, 0xfffd) },
  { weight: 1, arbitrary: fc.constantFrom('"', '\\', '\t', '\n', '\r', '\u2028', '\u2029') },
)
const text = (minLength: number, maxLength: number) => fc.string({ unit: textUnit, minLength, maxLength })
const idChar = fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789_-')
const arbId = fc.string({ unit: idChar, minLength: 1, maxLength: 16 })

// JSON.stringify(-0) === "0", so -0 would break deep-equal round-trips.
const norm = (n: number) => (Object.is(n, -0) ? 0 : n)
const signedUnit = fc.double({ min: -1, max: 1, noNaN: true }).map(norm)
const unit = fc.double({ min: 0, max: 1, noNaN: true }).map(norm)
const arbSeq = fc.integer({ min: 0, max: 1_000_000 })
const arbTs = fc.integer({ min: 0, max: Number.MAX_SAFE_INTEGER })

const uniqueById = <T extends { id: string }>(item: fc.Arbitrary<T>, min: number, max: number) =>
  fc.uniqueArray(item, { minLength: min, maxLength: max, selector: (i) => i.id })

const base = { manifestId: arbId, revision: arbSeq }

const arbJoystick = fc.record(
  {
    mode: fc.constant('joystick' as const),
    ...base,
    stick: fc.record({ deadzone: fc.double({ min: 0, max: 0.99, noNaN: true }).map(norm) }),
    buttons: uniqueById(
      fc.record(
        { id: arbId, label: text(1, 24), kind: fc.constantFrom('action' as const, 'boost' as const) },
        { requiredKeys: ['id', 'label'] },
      ),
      1,
      4,
    ),
    tilt: fc.record({ enabled: fc.boolean() }),
  },
  { requiredKeys: ['mode', 'manifestId', 'revision', 'stick', 'buttons'] },
)

const arbPoll = fc.record({
  mode: fc.constant('poll' as const),
  ...base,
  pollId: arbId,
  question: text(1, 200),
  options: uniqueById(fc.record({ id: arbId, label: text(1, 60) }), 2, 6),
  locked: fc.boolean(),
})

const arbLaserPad = fc.integer({ min: 1, max: 500 }).chain((slideCount) =>
  fc.record({
    mode: fc.constant('laser-pad' as const),
    ...base,
    slideIndex: fc.integer({ min: 0, max: slideCount - 1 }),
    slideCount: fc.constant(slideCount),
    showPrevNext: fc.boolean(),
    haptics: fc.record({ pulseMs: fc.integer({ min: 0, max: 500 }) }),
    actions: uniqueById(fc.record({ id: arbId, label: text(1, 24) }), 0, 3),
  }, { requiredKeys: ['mode', 'manifestId', 'revision', 'slideIndex', 'slideCount', 'showPrevNext', 'haptics'] }),
)

const arbHex = fc.integer({ min: 0, max: 0xffffff }).map((n) => `#${n.toString(16).padStart(6, '0')}`)

const arbLobby = uniqueById(
  fc.record({ id: arbId, label: text(1, 24), hex: arbHex, taken: fc.boolean() }),
  2,
  8,
).chain((colors) =>
  fc.record({
    mode: fc.constant('lobby' as const),
    ...base,
    title: text(1, 60),
    colors: fc.constant(colors),
    selectedColorId: fc.option(fc.constantFrom(...colors.map((c) => c.id)), { nil: null }),
    ready: fc.boolean(),
  }),
)

const arbFollow = fc.integer({ min: 1, max: 500 }).chain((slideCount) =>
  fc.record(
    {
      mode: fc.constant('follow' as const),
      ...base,
      slideIndex: fc.integer({ min: 0, max: slideCount - 1 }),
      slideCount: fc.constant(slideCount),
      title: text(0, 120),
      caption: text(0, 200),
    },
    { requiredKeys: ['mode', 'manifestId', 'revision', 'slideIndex', 'slideCount', 'title'] },
  ),
)

const arbQa = fc.record({
  mode: fc.constant('qa' as const),
  ...base,
  sessionId: arbId,
  prompt: text(1, 120),
  canSubmit: fc.boolean(),
  questions: uniqueById(fc.record({ id: arbId, text: text(1, 280), votes: arbSeq }), 0, 10),
})

const arbChoiceCards = fc.record({
  mode: fc.constant('choice-cards' as const),
  ...base,
  roundId: arbId,
  purpose: fc.constantFrom('modifier' as const, 'qa-upvote' as const),
  cards: uniqueById(
    fc.record({ id: arbId, title: text(1, 40), body: text(0, 140) }, { requiredKeys: ['id', 'title'] }),
    2,
    4,
  ),
})

export const arbControllerManifest: fc.Arbitrary<ControllerManifest> = fc.oneof(
  arbJoystick,
  arbPoll,
  arbLaserPad,
  arbChoiceCards,
  arbLobby,
  arbFollow,
  arbQa,
)

const hostEnv = { v: fc.constant(PROTOCOL_VERSION), ts: arbTs }

export const arbHostMessage: fc.Arbitrary<HostMessage> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ ...hostEnv, type: fc.constant('MANIFEST' as const), manifest: arbControllerManifest }) },
  {
    weight: 1,
    arbitrary: fc.record({
      ...hostEnv,
      type: fc.constant('NOTICE' as const),
      code: fc.constantFrom(...NOTICE_CODES),
      tone: fc.constantFrom('info' as const, 'success' as const, 'warn' as const, 'error' as const),
      text: text(1, 160),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      ...hostEnv,
      type: fc.constant('HAPTIC' as const),
      pattern: fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 10 }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ ...hostEnv, type: fc.constant('PONG' as const) }) },
)

const env = { v: fc.constant(PROTOCOL_VERSION), ts: arbTs, playerId: arbId }
const inp = { ...env, seq: arbSeq }

export const arbPhoneMessage: fc.Arbitrary<PhoneMessage> = fc.oneof(
  fc.record({ ...inp, type: fc.constant('JOYSTICK' as const), x: signedUnit, y: signedUnit }),
  fc.record({ ...inp, type: fc.constant('BUTTON' as const), buttonId: arbId, pressed: fc.boolean() }),
  fc.record({ ...inp, type: fc.constant('POLL_VOTE' as const), pollId: arbId, optionId: arbId }),
  fc.record(
    { ...inp, type: fc.constant('LASER_MOVE' as const), x: unit, y: unit, active: fc.boolean() },
    { requiredKeys: ['v', 'ts', 'playerId', 'seq', 'type', 'x', 'y'] },
  ),
  fc.record({ ...inp, type: fc.constant('LOBBY_UPDATE' as const), colorId: arbId, ready: fc.boolean() }),
  fc.record({ ...inp, type: fc.constant('SLIDE_NAV' as const), direction: fc.constantFrom('prev' as const, 'next' as const) }),
  fc.record({ ...inp, type: fc.constant('QA_SUBMIT' as const), text: text(1, 280) }),
  fc.record({ ...inp, type: fc.constant('QA_UPVOTE' as const), questionId: arbId }),
  fc.record({ ...inp, type: fc.constant('CARD_VOTE' as const), roundId: arbId, cardId: arbId }),
  fc.record(
    { ...env, type: fc.constant('JOIN' as const), displayName: text(1, 24), role: arbId, key: text(1, 128) },
    { requiredKeys: ['v', 'ts', 'playerId', 'type', 'displayName'] },
  ),
  fc.record({ ...env, type: fc.constant('HEARTBEAT' as const) }),
  fc.record({
    ...env,
    type: fc.constant('DISCONNECT' as const),
    reason: fc.constantFrom('user' as const, 'timeout' as const, 'transport' as const),
  }),
  fc.record({ ...env, type: fc.constant('REJOIN' as const), lastSeq: arbSeq }),
)

/** Anything a hostile or buggy peer could send. */
export const arbJunk: fc.Arbitrary<unknown> = fc.oneof(
  fc.anything(),
  fc.string(),
  fc.json(),
  fc.constant('{"__proto__":{"polluted":true},"v":1,"type":"MANIFEST"}'),
  fc.constant('{"constructor":{"prototype":{"polluted":true}},"v":1,"type":"JOIN"}'),
  fc.integer({ min: 16 * 1024 + 1, max: 16 * 1024 + 64 }).map((n) => 'a'.repeat(n)),
)

type Op = 'delete' | 'replace' | 'addKey' | 'flipV' | 'truncate'

function collectPaths(value: unknown, prefix: string[] = [], out: string[][] = []): string[][] {
  if (typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      out.push([...prefix, k])
      collectPaths(v, [...prefix, k], out)
    }
  }
  return out
}

function mutate(source: unknown, op: Op, pick: number, junk: unknown): string {
  const original = JSON.stringify(source)
  if (op === 'truncate') return original.slice(0, pick % original.length)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const clone: any = JSON.parse(original)
  if (op === 'flipV') {
    clone.v = 2
    return JSON.stringify(clone)
  }
  const paths = collectPaths(clone)
  const path = paths[pick % paths.length]
  if (!path) return original
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let parent: any = clone
  for (const k of path.slice(0, -1)) parent = parent[k]
  const key = path[path.length - 1] as string
  if (op === 'delete') {
    if (Array.isArray(parent)) parent.splice(Number(key), 1)
    else delete parent[key]
  } else if (op === 'replace') {
    parent[key] = junk
  } else if (Array.isArray(parent)) {
    parent.push(junk)
  } else {
    parent.__extra = junk
  }
  return JSON.stringify(clone)
}

/** A valid packet with exactly one mutation, to exercise near-valid input. */
export const arbMutatedPacket = (source: fc.Arbitrary<unknown>): fc.Arbitrary<string> =>
  fc
    .tuple(
      source,
      fc.nat(),
      fc.constantFrom<Op>('delete', 'replace', 'addKey', 'flipV', 'truncate'),
      fc.jsonValue(),
    )
    .map(([msg, pick, op, junk]) => mutate(msg, op, pick, junk))