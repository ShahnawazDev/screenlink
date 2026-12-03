// Test-only fast-check arbitraries for room event sequences. Not exported from ../index.
import fc from 'fast-check'
import type { ControllerManifest, PhoneMessage } from '../schema'
import type { RoomConfigInput, RoomEvent } from './types'

/** Small pools so random sequences collide: rejoins, duplicate votes, full rooms. "constructor" probes prototype safety. */
export const PLAYERS = ['p1', 'p2', 'p3', 'p4', 'p5', 'constructor'] as const
export const BALLOTS = ['b1', 'b2', '__proto__'] as const
export const OPTIONS = ['o1', 'o2', 'o3', 'o4'] as const
export const QUESTIONS = ['q1', 'q2', 'q3', 'q4'] as const

export const TEST_ROOM: RoomConfigInput = {
  roomId: 'room',
  maxSeats: 4,
  graceMs: 30_000,
  heartbeatTimeoutMs: 3_500,
  defaultRole: 'player',
  roles: { presenter: { max: 1, key: 'k' } },
  maxQuestions: 6,
  maxQuestionsPerSeat: 2,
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

const arbOptionIds = fc.uniqueArray(option, { minLength: 2, maxLength: 4 })

const arbManifest: fc.Arbitrary<ControllerManifest> = fc.oneof(
  fc.tuple(ballot, arbOptionIds, fc.constantFrom(false, false, false, true)).map(([id, opts, locked]) => pollManifest(id, opts, locked)),
  fc.tuple(ballot, arbOptionIds).map(([id, opts]) => cardsManifest(id, opts)),
  fc.boolean().map(qaManifest),
  fc.constant(joystickManifest),
)

const arbPhone: fc.Arbitrary<PhoneMessage> = fc.oneof(
  { weight: 4, arbitrary: fc.record({ player, role: fc.constantFrom(undefined, 'presenter', 'ghoul'), key: fc.constantFrom(undefined, 'k', 'nope') }).map(({ player: p, role, key }): PhoneMessage => ({ ...env(p), type: 'JOIN', displayName: p, ...(role ? { role } : {}), ...(key ? { key } : {}) })) },
  { weight: 2, arbitrary: fc.tuple(player, seq).map(([p, lastSeq]): PhoneMessage => ({ ...env(p), type: 'REJOIN', lastSeq })) },
  { weight: 2, arbitrary: fc.tuple(player, fc.constantFrom('user' as const, 'timeout' as const, 'transport' as const)).map(([p, reason]): PhoneMessage => ({ ...env(p), type: 'DISCONNECT', reason })) },
  { weight: 2, arbitrary: player.map((p): PhoneMessage => ({ ...env(p), type: 'HEARTBEAT' })) },
  { weight: 3, arbitrary: fc.tuple(player, seq).map(([p, s]): PhoneMessage => ({ ...env(p), seq: s, type: 'JOYSTICK', x: 0.5, y: -0.5 })) },
  { weight: 1, arbitrary: fc.tuple(player, seq).map(([p, s]): PhoneMessage => ({ ...env(p), seq: s, type: 'BUTTON', buttonId: 'boost', pressed: true })) },
  { weight: 4, arbitrary: fc.tuple(player, seq, ballot, option).map(([p, s, b, o]): PhoneMessage => ({ ...env(p), seq: s, type: 'POLL_VOTE', pollId: b, optionId: o })) },
  { weight: 2, arbitrary: fc.tuple(player, seq, ballot, option).map(([p, s, b, o]): PhoneMessage => ({ ...env(p), seq: s, type: 'CARD_VOTE', roundId: b, cardId: o })) },
  { weight: 2, arbitrary: fc.tuple(player, seq, fc.constantFrom('Why?', '  ', 'How?')).map(([p, s, text]): PhoneMessage => ({ ...env(p), seq: s, type: 'QA_SUBMIT', text })) },
  { weight: 2, arbitrary: fc.tuple(player, seq, fc.constantFrom(...QUESTIONS)).map(([p, s, q]): PhoneMessage => ({ ...env(p), seq: s, type: 'QA_UPVOTE', questionId: q })) },
)

/** One event with `at: 0`; arbRoomEvents assigns real times. */
const arbEvent: fc.Arbitrary<RoomEvent> = fc.oneof(
  { weight: 12, arbitrary: arbPhone.map((message): RoomEvent => ({ type: 'phone', at: 0, message })) },
  { weight: 2, arbitrary: player.map((playerId): RoomEvent => ({ type: 'transport-closed', at: 0, playerId })) },
  { weight: 3, arbitrary: fc.constant<RoomEvent>({ type: 'tick', at: 0 }) },
  {
    weight: 3,
    arbitrary: fc
      .tuple(fc.constantFrom('player', 'presenter'), arbManifest, fc.option(player, { nil: undefined }))
      .map(([role, manifest, playerId]): RoomEvent => ({ type: 'morph', at: 0, role, manifest, ...(playerId ? { playerId } : {}) })),
  },
  { weight: 2, arbitrary: fc.tuple(player, fc.integer({ min: -5, max: 10 })).map(([playerId, delta]): RoomEvent => ({ type: 'score', at: 0, playerId, delta })) },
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

export const arbRoomEvents = (maxLength = 80): fc.Arbitrary<RoomEvent[]> =>
  // size: 'max' lets lengths span the whole range; the default 'small' caps them near 10.
  fc.array(fc.tuple(arbGap, arbEvent, arbCopies), { minLength: 1, maxLength, size: 'max' }).map((list) => {
    let at = 0
    return list.flatMap(([gap, event, copies]) => {
      at += gap
      return Array.from({ length: copies }, () => ({ ...event, at }))
    })
  })
