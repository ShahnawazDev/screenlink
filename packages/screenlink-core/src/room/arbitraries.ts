// Test-only fast-check arbitraries for room event sequences. Not exported from ../index.
import fc from 'fast-check'
import type { ControllerManifest, PhoneMessage } from '../schema'
import type { RoomConfigInput, RoomEvent } from './types'

/**
 * Small pools so random sequences collide: rejoins, duplicate votes, full rooms.
 * "constructor" and "__proto__" probe prototype safety wherever an id becomes an object key.
 */
export const PLAYERS = ['p1', 'p2', 'p3', 'p4', 'p5', 'constructor', '__proto__'] as const
export const BALLOTS = ['b1', 'b2', '__proto__'] as const
export const OPTIONS = ['o1', 'o2', 'o3', '__proto__'] as const
/** The room numbers questions q1, q2, …; q3 often doesn't exist yet, which covers unknown-question. */
export const QUESTIONS = ['q1', 'q2', 'q3'] as const

export const TEST_ROOM: RoomConfigInput = {
  roomId: 'room',
  maxSeats: 4,
  graceMs: 30_000,
  heartbeatTimeoutMs: 3_500,
  defaultRole: 'player',
  roles: { presenter: { max: 1, key: 'k' } },
  // Low limits, so random sequences reach the question limits too.
  maxQuestions: 4,
  maxQuestionsPerSeat: 1,
}

const player = fc.constantFrom(...PLAYERS)
const ballot = fc.constantFrom(...BALLOTS)
const option = fc.constantFrom(...OPTIONS)
const seq = fc.integer({ min: 0, max: 40 })
const env = (playerId: string) => ({ v: 1 as const, ts: 0, playerId })

export const pollManifest = (pollId: string, optionIds: readonly string[], locked = false): ControllerManifest => ({
  mode: 'poll',
  manifestId: `poll-${pollId}`,
  revision: 0,
  pollId,
  question: 'Which way?',
  options: optionIds.map((id) => ({ id, label: id })),
  locked,
})

export const cardsManifest = (roundId: string, cardIds: readonly string[]): ControllerManifest => ({
  mode: 'choice-cards',
  manifestId: `cards-${roundId}`,
  revision: 0,
  roundId,
  purpose: 'modifier',
  cards: cardIds.map((id) => ({ id, title: id })),
})

export const qaManifest = (canSubmit: boolean): ControllerManifest => ({
  mode: 'qa',
  manifestId: 'qa',
  revision: 0,
  sessionId: 'qa-1',
  prompt: 'Ask anything',
  canSubmit,
  questions: [],
})

export const joystickManifest: ControllerManifest = {
  mode: 'joystick',
  manifestId: 'stick',
  revision: 0,
  stick: { deadzone: 0.1 },
  buttons: [{ id: 'boost', label: 'Boost', kind: 'boost' }],
}

export const lobbyManifest = (selectedColorId: string | null, ready: boolean): ControllerManifest => ({
  mode: 'lobby',
  manifestId: 'lobby',
  revision: 0,
  title: 'Pick your racer',
  colors: [
    { id: 'ecto', label: 'Ecto', hex: '#a3e635', taken: false },
    { id: 'phantom', label: 'Phantom', hex: '#a78bfa', taken: true },
  ],
  selectedColorId,
  ready,
})

export const followManifest = (slideIndex: number): ControllerManifest => ({
  mode: 'follow',
  manifestId: 'follow',
  revision: 0,
  slideIndex,
  slideCount: 9,
  title: 'Slide',
})

export const laserManifest = (slideIndex: number): ControllerManifest => ({
  mode: 'laser-pad',
  manifestId: 'presenter',
  revision: 0,
  slideIndex,
  slideCount: 9,
  showPrevNext: true,
  haptics: { pulseMs: 25 },
  actions: [{ id: 'launch-poll', label: 'Launch Poll' }],
})

const arbOptionIds = fc.uniqueArray(option, { minLength: 2, maxLength: 4 })
const slide = fc.integer({ min: 0, max: 8 })

/**
 * Every controller mode, each hand-built to pass the schema. Polls and Q&A are weighted up: votes, questions
 * and upvotes only count while their manifest is showing, and the next morph usually replaces it.
 */
const arbManifest: fc.Arbitrary<ControllerManifest> = fc.oneof(
  {
    weight: 2,
    arbitrary: fc
      .tuple(ballot, arbOptionIds, fc.constantFrom(false, false, false, true))
      .map(([id, opts, locked]) => pollManifest(id, opts, locked)),
  },
  { weight: 1, arbitrary: fc.tuple(ballot, arbOptionIds).map(([id, opts]) => cardsManifest(id, opts)) },
  { weight: 3, arbitrary: fc.boolean().map(qaManifest) },
  { weight: 1, arbitrary: fc.constant(joystickManifest) },
  { weight: 1, arbitrary: fc.tuple(fc.constantFrom(null, 'ecto'), fc.boolean()).map(([color, ready]) => lobbyManifest(color, ready)) },
  { weight: 1, arbitrary: slide.map(followManifest) },
  { weight: 1, arbitrary: slide.map(laserManifest) },
)

/** Mostly small whole deltas; sometimes fractions, NaN, infinities or extremes, which the room must ignore or clamp. */
const arbDelta = fc.oneof(
  { weight: 8, arbitrary: fc.integer({ min: -5, max: 10 }) },
  { weight: 1, arbitrary: fc.double() },
  {
    weight: 1,
    arbitrary: fc.constantFrom(Number.MAX_SAFE_INTEGER, -Number.MAX_SAFE_INTEGER, 0.5, Number.NaN, Number.POSITIVE_INFINITY),
  },
)

const arbQaSubmit = fc
  .tuple(player, seq, fc.constantFrom('Why?', '  ', 'How?'))
  .map(([p, s, text]): PhoneMessage => ({ ...env(p), seq: s, type: 'QA_SUBMIT', text }))
const arbQaUpvote = fc
  .tuple(player, seq, fc.constantFrom(...QUESTIONS))
  .map(([p, s, q]): PhoneMessage => ({ ...env(p), seq: s, type: 'QA_UPVOTE', questionId: q }))

const arbPhone: fc.Arbitrary<PhoneMessage> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ player, role: fc.constantFrom(undefined, 'presenter', 'ghoul'), key: fc.constantFrom(undefined, 'k', 'nope') }).map(({ player: p, role, key }): PhoneMessage => ({ ...env(p), type: 'JOIN', displayName: p, ...(role ? { role } : {}), ...(key ? { key } : {}) })) },
  { weight: 2, arbitrary: fc.tuple(player, seq).map(([p, lastSeq]): PhoneMessage => ({ ...env(p), type: 'REJOIN', lastSeq })) },
  { weight: 2, arbitrary: fc.tuple(player, fc.constantFrom('user' as const, 'timeout' as const, 'transport' as const)).map(([p, reason]): PhoneMessage => ({ ...env(p), type: 'DISCONNECT', reason })) },
  { weight: 2, arbitrary: player.map((p): PhoneMessage => ({ ...env(p), type: 'HEARTBEAT' })) },
  { weight: 3, arbitrary: fc.tuple(player, seq).map(([p, s]): PhoneMessage => ({ ...env(p), seq: s, type: 'JOYSTICK', x: 0.5, y: -0.5 })) },
  { weight: 1, arbitrary: fc.tuple(player, seq).map(([p, s]): PhoneMessage => ({ ...env(p), seq: s, type: 'BUTTON', buttonId: 'boost', pressed: true })) },
  { weight: 1, arbitrary: fc.tuple(player, seq, fc.boolean()).map(([p, s, active]): PhoneMessage => ({ ...env(p), seq: s, type: 'LASER_MOVE', x: 0.25, y: 0.75, active })) },
  { weight: 1, arbitrary: fc.tuple(player, seq, fc.constantFrom('prev' as const, 'next' as const)).map(([p, s, direction]): PhoneMessage => ({ ...env(p), seq: s, type: 'SLIDE_NAV', direction })) },
  { weight: 1, arbitrary: fc.tuple(player, seq, fc.boolean()).map(([p, s, ready]): PhoneMessage => ({ ...env(p), seq: s, type: 'LOBBY_UPDATE', colorId: 'ecto', ready })) },
  { weight: 4, arbitrary: fc.tuple(player, seq, ballot, option).map(([p, s, b, o]): PhoneMessage => ({ ...env(p), seq: s, type: 'POLL_VOTE', pollId: b, optionId: o })) },
  { weight: 2, arbitrary: fc.tuple(player, seq, ballot, option).map(([p, s, b, o]): PhoneMessage => ({ ...env(p), seq: s, type: 'CARD_VOTE', roundId: b, cardId: o })) },
  { weight: 2, arbitrary: arbQaSubmit },
  { weight: 2, arbitrary: arbQaUpvote },
)

/** One event with `at: 0`; arbRoomEvents assigns real times. */
const arbEvent: fc.Arbitrary<RoomEvent> = fc.oneof(
  { weight: 12, arbitrary: arbPhone.map((message): RoomEvent => ({ type: 'phone', at: 0, message })) },
  { weight: 2, arbitrary: player.map((playerId): RoomEvent => ({ type: 'transport-closed', at: 0, playerId })) },
  { weight: 3, arbitrary: fc.constant<RoomEvent>({ type: 'tick', at: 0 }) },
  {
    weight: 3,
    // Half the morphs go to a whole role, half to one seat. Most seats are players, so most morphs target them.
    arbitrary: fc
      .tuple(fc.constantFrom('player', 'player', 'player', 'presenter'), arbManifest, fc.oneof(fc.constant(undefined), player))
      .map(([role, manifest, playerId]): RoomEvent => ({ type: 'morph', at: 0, role, manifest, ...(playerId ? { playerId } : {}) })),
  },
  { weight: 2, arbitrary: fc.tuple(player, arbDelta).map(([playerId, delta]): RoomEvent => ({ type: 'score', at: 0, playerId, delta })) },
  { weight: 1, arbitrary: fc.tuple(ballot, fc.boolean()).map(([ballotId, locked]): RoomEvent => ({ type: 'lock-ballot', at: 0, ballotId, locked })) },
)

/** Mostly small gaps, sometimes past the heartbeat timeout, sometimes past the grace window. */
const arbGap = fc.oneof(
  { weight: 8, arbitrary: fc.integer({ min: 0, max: 1_500 }) },
  { weight: 1, arbitrary: fc.integer({ min: 3_600, max: 6_000 }) },
  { weight: 1, arbitrary: fc.integer({ min: 30_000, max: 40_000 }) },
)

/** How many copies of an event arrive: a repeat is a retransmitted or replayed packet. */
const arbCopies = fc.oneof({ weight: 6, arbitrary: fc.constant(1) }, { weight: 1, arbitrary: fc.integer({ min: 2, max: 3 }) })

/**
 * Q&A opened for every player, then a few questions and upvotes. Single random events rarely line up
 * "a question exists" with "the voter is looking at Q&A", so this chunk makes upvotes and the question
 * limits reachable.
 */
const arbQaBurst: fc.Arbitrary<RoomEvent[]> = fc
  .array(fc.oneof(arbQaSubmit, arbQaUpvote), { minLength: 2, maxLength: 6 })
  .map((messages) => [
    { type: 'morph', at: 0, role: 'player', manifest: qaManifest(true) },
    ...messages.map((message): RoomEvent => ({ type: 'phone', at: 0, message })),
  ])

const arbChunk: fc.Arbitrary<RoomEvent[]> = fc.oneof(
  { weight: 12, arbitrary: fc.tuple(arbEvent, arbCopies).map(([event, copies]) => Array.from({ length: copies }, () => event)) },
  { weight: 1, arbitrary: arbQaBurst },
)

/** Up to `maxLength` chunks: one event (maybe repeated) or a short Q&A burst, each after a random gap. */
export const arbRoomEvents = (maxLength = 80): fc.Arbitrary<RoomEvent[]> =>
  // size: 'max' lets lengths span the whole range; the default 'small' caps them near 10.
  fc.array(fc.tuple(arbGap, arbChunk), { minLength: 1, maxLength, size: 'max' }).map((list) => {
    let at = 0
    return list.flatMap(([gap, chunk]) => {
      at += gap
      return chunk.map((event) => ({ ...event, at }))
    })
  })
