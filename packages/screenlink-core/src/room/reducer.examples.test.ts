import { describe, expect, it } from 'vitest'
import type { HostMessage, PhoneMessage } from '../schema'
import { TEST_ROOM, joystickManifest, pollManifest, qaManifest } from './arbitraries'
import { createRoomState, reduceAll, reduceRoom } from './reducer'
import type { RoomEffect, RoomEvent, RoomState } from './types'

type Body = PhoneMessage extends infer T ? (T extends PhoneMessage ? Omit<T, 'v' | 'ts'> : never) : never
const phone = (at: number, message: Body): RoomEvent => ({ type: 'phone', at, message: { v: 1, ts: 0, ...message } })
const join = (at: number, playerId: string, extra: { role?: string; key?: string } = {}) =>
  phone(at, { playerId, type: 'JOIN', displayName: playerId, ...extra })
const notices = (effects: readonly RoomEffect[], to: string) =>
  effects.flatMap((e) => (e.type === 'send' && e.to === to && e.message.type === 'NOTICE' ? [e.message.code] : []))
const manifestsTo = (effects: readonly RoomEffect[], to: string) =>
  effects.flatMap((e) => (e.type === 'send' && e.to === to && e.message.type === 'MANIFEST' ? [e.message] : [])) as Extract<HostMessage, { type: 'MANIFEST' }>[]

const start = (events: RoomEvent[]) => reduceAll(createRoomState(TEST_ROOM), events)
const seat = (s: RoomState, id: string) => s.seats.find((x) => x.id === id)

describe('seat lifecycle', () => {
  it('holds a ghost seat for the grace window, then frees it', () => {
    let { state } = start([join(0, 'p1'), { type: 'score', at: 10, playerId: 'p1', delta: 7 }])
    state = reduceRoom(state, { type: 'transport-closed', at: 1_000, playerId: 'p1' }).state
    expect(seat(state, 'p1')?.status).toBe('ghost')

    state = reduceRoom(state, { type: 'tick', at: 30_999 }).state
    expect(seat(state, 'p1')?.status).toBe('ghost')

    const step = reduceRoom(state, { type: 'tick', at: 31_000 })
    expect(seat(step.state, 'p1')).toBeUndefined()
    expect(step.effects).toContainEqual({ type: 'left', playerId: 'p1', reason: 'expired' })
  })

  it('a rejoin inside the grace window keeps the score and resends the manifest', () => {
    let { state } = start([
      join(0, 'p1'),
      { type: 'morph', at: 5, role: 'player', manifest: joystickManifest },
      { type: 'score', at: 10, playerId: 'p1', delta: 7 },
      { type: 'transport-closed', at: 1_000, playerId: 'p1' },
    ])
    const step = reduceRoom(state, phone(20_000, { playerId: 'p1', type: 'REJOIN', lastSeq: 3 }))
    state = step.state
    expect(seat(state, 'p1')).toMatchObject({ status: 'active', score: 7, ghostSince: null })
    expect(notices(step.effects, 'p1')).toEqual(['WELCOME_BACK'])
    expect(manifestsTo(step.effects, 'p1')[0]?.manifest.mode).toBe('joystick')
    expect(state.presence['p1']?.lastSeq).toBe(3)
  })

  it('a missed heartbeat ghosts the seat; any later message brings it back', () => {
    let { state } = start([join(0, 'p1')])
    state = reduceRoom(state, { type: 'tick', at: 3_501 }).state
    expect(seat(state, 'p1')?.status).toBe('ghost')
    state = reduceRoom(state, phone(4_000, { playerId: 'p1', type: 'HEARTBEAT' })).state
    expect(seat(state, 'p1')?.status).toBe('active')
  })

  it('a duplicate JOIN never adds a second seat, and tells the phone it is seated', () => {
    const { state, effects } = start([join(0, 'p1'), join(1, 'p1'), join(2, 'p1')])
    expect(state.seats).toHaveLength(1)
    expect(notices(effects, 'p1')).toEqual(['WELCOME', 'WELCOME_BACK', 'WELCOME_BACK'])
  })

  it('DISCONNECT with reason user frees the seat at once', () => {
    const { state, effects } = start([join(0, 'p1'), phone(5, { playerId: 'p1', type: 'DISCONNECT', reason: 'user' })])
    expect(state.seats).toHaveLength(0)
    expect(effects).toContainEqual({ type: 'left', playerId: 'p1', reason: 'user' })
  })

  it('rejects a JOIN when every seat, ghosts included, is taken', () => {
    const { state, effects } = start([
      join(0, 'p1'),
      join(1, 'p2'),
      join(2, 'p3'),
      join(3, 'p4'),
      { type: 'transport-closed', at: 4, playerId: 'p4' },
      join(5, 'p5'),
    ])
    expect(state.seats.map((s) => s.id)).toEqual(['p1', 'p2', 'p3', 'p4'])
    expect(notices(effects, 'p5')).toEqual(['ROOM_FULL'])
  })

  it('tells a phone without a seat to join again', () => {
    const { effects } = start([phone(0, { playerId: 'p9', type: 'HEARTBEAT' })])
    expect(notices(effects, 'p9')).toEqual(['SEAT_EXPIRED'])
  })
})

describe('roles', () => {
  it('gives the presenter role only with the right key, and only once', () => {
    const { state, effects } = start([
      join(0, 'p1', { role: 'presenter', key: 'nope' }),
      join(1, 'p2', { role: 'presenter', key: 'k' }),
      join(2, 'p3', { role: 'presenter', key: 'k' }),
      join(3, 'p4', { role: 'constructor' }),
    ])
    expect(state.seats.map((s) => [s.id, s.role])).toEqual([
      ['p1', 'player'],
      ['p2', 'presenter'],
      ['p3', 'player'],
      ['p4', 'player'],
    ])
    expect(notices(effects, 'p1')).toEqual(['ROLE_DENIED'])
    expect(notices(effects, 'p2')).toEqual(['WELCOME'])
  })
})

describe('inputs and votes', () => {
  it('drops stale joystick packets but takes an out-of-order vote', () => {
    const { effects, state } = start([
      join(0, 'p1'),
      { type: 'morph', at: 1, role: 'player', manifest: pollManifest('b1', ['o1', 'o2']) },
      phone(2, { playerId: 'p1', seq: 10, type: 'JOYSTICK', x: 0, y: 0 }),
      phone(3, { playerId: 'p1', seq: 9, type: 'JOYSTICK', x: 1, y: 0 }),
      phone(4, { playerId: 'p1', seq: 5, type: 'POLL_VOTE', pollId: 'b1', optionId: 'o2' }),
    ])
    expect(effects).toContainEqual({ type: 'rejected', playerId: 'p1', reason: 'stale-seq' })
    expect(state.ballots['b1']?.voters).toEqual({ p1: 'o2' })
  })

  it('answers a duplicate vote with the phantom-voter notice', () => {
    const { effects, state } = start([
      join(0, 'p1'),
      { type: 'morph', at: 1, role: 'player', manifest: pollManifest('b1', ['o1', 'o2']) },
      phone(2, { playerId: 'p1', seq: 1, type: 'POLL_VOTE', pollId: 'b1', optionId: 'o1' }),
      phone(3, { playerId: 'p1', seq: 2, type: 'POLL_VOTE', pollId: 'b1', optionId: 'o2' }),
    ])
    expect(notices(effects, 'p1')).toContain('DUPLICATE_VOTE')
    expect(state.ballots['b1']?.votes).toEqual({ o1: 1, o2: 0 })
  })

  it('locking a ballot updates the poll manifest and refuses later votes', () => {
    const { effects, state } = start([
      join(0, 'p1'),
      { type: 'morph', at: 1, role: 'player', manifest: pollManifest('b1', ['o1', 'o2']) },
      { type: 'lock-ballot', at: 2, ballotId: 'b1', locked: true },
      phone(3, { playerId: 'p1', seq: 1, type: 'POLL_VOTE', pollId: 'b1', optionId: 'o1' }),
    ])
    const last = manifestsTo(effects, 'p1').at(-1)?.manifest
    expect(last?.mode === 'poll' && last.locked).toBe(true)
    expect(notices(effects, 'p1')).toContain('BALLOT_CLOSED')
    expect(Object.keys(state.ballots['b1']!.voters)).toHaveLength(0)
  })

  it('ignores prototype-named ballots and players without throwing', () => {
    const { state } = start([
      join(0, 'constructor'),
      phone(1, { playerId: 'constructor', seq: 1, type: 'POLL_VOTE', pollId: '__proto__', optionId: 'o1' }),
      phone(2, { playerId: 'constructor', seq: 2, type: 'CARD_VOTE', roundId: 'constructor', cardId: 'o1' }),
    ])
    expect(Object.keys(state.ballots)).toHaveLength(0)
    expect(seat(state, 'constructor')?.status).toBe('active')
  })
})

describe('Q&A', () => {
  it('takes questions only while open, dedupes retransmits, ranks by upvotes and refreshes the manifest', () => {
    const { effects, state } = start([
      join(0, 'p1'),
      join(0, 'p2'),
      phone(1, { playerId: 'p1', seq: 1, type: 'QA_SUBMIT', text: 'too early?' }),
      { type: 'morph', at: 2, role: 'player', manifest: qaManifest(true) },
      phone(3, { playerId: 'p1', seq: 2, type: 'QA_SUBMIT', text: 'first' }),
      phone(4, { playerId: 'p1', seq: 2, type: 'QA_SUBMIT', text: 'first' }),
      phone(5, { playerId: 'p2', seq: 1, type: 'QA_SUBMIT', text: '  second  ' }),
      phone(6, { playerId: 'p1', seq: 3, type: 'QA_UPVOTE', questionId: 'q2' }),
      phone(7, { playerId: 'p1', seq: 4, type: 'QA_UPVOTE', questionId: 'q2' }),
    ])
    expect(notices(effects, 'p1')).toEqual(['WELCOME', 'QA_CLOSED', 'QUESTION_RECEIVED', 'DUPLICATE_VOTE'])
    expect(state.questions.map((q) => [q.id, q.text, q.upvoters])).toEqual([
      ['q1', 'first', []],
      ['q2', 'second', ['p1']],
    ])
    const last = manifestsTo(effects, 'p2').at(-1)?.manifest
    expect(last?.mode === 'qa' && last.questions).toEqual([
      { id: 'q2', text: 'second', votes: 1 },
      { id: 'q1', text: 'first', votes: 0 },
    ])
  })

  it('enforces the per-seat question limit', () => {
    const { effects } = start([
      join(0, 'p1'),
      { type: 'morph', at: 1, role: 'player', manifest: qaManifest(true) },
      phone(2, { playerId: 'p1', seq: 1, type: 'QA_SUBMIT', text: 'a' }),
      phone(3, { playerId: 'p1', seq: 2, type: 'QA_SUBMIT', text: 'b' }),
      phone(4, { playerId: 'p1', seq: 3, type: 'QA_SUBMIT', text: 'c' }),
    ])
    expect(notices(effects, 'p1').at(-1)).toBe('RATE_LIMITED')
  })
})

describe('manifests', () => {
  it('stamps a rising revision and lets a seat override clear on the next role morph', () => {
    const { effects, state } = start([
      join(0, 'p1'),
      { type: 'morph', at: 1, role: 'player', manifest: pollManifest('b1', ['o1', 'o2']), playerId: 'p1' },
      { type: 'morph', at: 2, role: 'player', manifest: joystickManifest },
    ])
    expect(manifestsTo(effects, 'p1').map((m) => m.manifest.revision)).toEqual([1, 2])
    expect(state.seatManifests).toEqual({})
  })
})
