import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { HostMessage } from '../schema'
import { TEST_ROOM, arbRoomEvents } from './arbitraries'
import { createRoomState, reduceAll, reduceRoom } from './reducer'
import { effectiveManifest } from './selectors'
import type { RoomEffect, RoomEvent, RoomState } from './types'

function checkStep(before: RoomState, event: RoomEvent, after: RoomState, effects: readonly RoomEffect[]) {
  // Seat integrity: unique ids, within capacity, presence keys match seats.
  const ids = after.seats.map((s) => s.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(after.seats.length).toBeLessThanOrEqual(after.config.maxSeats)
  expect(Object.keys(after.presence).sort()).toEqual([...ids].sort())
  for (const s of after.seats) expect(s.status === 'ghost').toBe(s.ghostSince !== null)

  // Clocks never run backwards.
  expect(after.revision).toBeGreaterThanOrEqual(before.revision)
  expect(after.now).toBeGreaterThanOrEqual(before.now)

  // Ballot integrity: each count is the number of voters who chose it, and voters only choose listed options.
  for (const ballot of Object.values(after.ballots)) {
    expect(Object.keys(ballot.votes).sort()).toEqual([...ballot.optionIds].sort())
    const choices = Object.values(ballot.voters)
    for (const choice of choices) expect(ballot.optionIds).toContain(choice)
    for (const opt of ballot.optionIds) {
      const count = ballot.votes[opt]
      expect(Number.isInteger(count) && count! >= 0).toBe(true)
      expect(count).toBe(choices.filter((c) => c === opt).length)
    }
  }

  // Q&A integrity: one upvote per voter per question.
  for (const q of after.questions) expect(new Set(q.upvoters).size).toBe(q.upvoters.length)

  // Score integrity: only a score event aimed at a seat changes its score.
  for (const seat of after.seats) {
    const prev = before.seats.find((s) => s.id === seat.id)
    if (!prev) {
      expect(seat.score).toBe(0)
    } else if (event.type === 'score' && event.playerId === seat.id) {
      expect(seat.score).toBe(Math.max(0, prev.score + event.delta))
    } else {
      expect(seat.score).toBe(prev.score)
    }
  }

  // Every message the room sends is protocol-valid, and manifests go only to active seats,
  // the last one each seat receives being the manifest it should now show.
  const lastManifest = new Map<string, unknown>()
  for (const e of effects) {
    if (e.type !== 'send') continue
    expect(HostMessage.safeParse(e.message).success).toBe(true)
    if (e.message.type === 'MANIFEST') lastManifest.set(e.to, e.message.manifest)
  }
  for (const [to, manifest] of lastManifest) {
    expect(after.seats.find((s) => s.id === to)?.status).toBe('active')
    expect(manifest).toEqual(effectiveManifest(after, to))
  }
}

describe('room state machine invariants', () => {
  // Properties 1 and 2: for any sequence of room events, seats, ballots and scores stay consistent after every step.
  it('For any event sequence, seats stay unique and scores and tallies are never corrupted', () => {
    fc.assert(
      fc.property(arbRoomEvents(), (events) => {
        let state = createRoomState(TEST_ROOM)
        for (const event of events) {
          const step = reduceRoom(state, event)
          checkStep(state, event, step.state, step.effects)
          state = step.state
        }
      }),
      { numRuns: 1000 },
    )
  })

  // Property 4: the reducer is deterministic.
  it('For any event sequence, replaying it gives the same state and effects', () => {
    fc.assert(
      fc.property(arbRoomEvents(), (events) => {
        const a = reduceAll(createRoomState(TEST_ROOM), events)
        const b = reduceAll(createRoomState(TEST_ROOM), events)
        expect(b).toEqual(a)
      }),
      { numRuns: 1000 },
    )
  })

  it('the event generator reaches the interesting states', () => {
    const seen = new Set<string>()
    fc.assert(
      fc.property(arbRoomEvents(), (events) => {
        for (const e of reduceAll(createRoomState(TEST_ROOM), events).effects) {
          seen.add(e.type === 'rejected' ? `rejected:${e.reason}` : e.type === 'left' ? `left:${e.reason}` : e.type)
        }
      }),
      { numRuns: 300 },
    )
    for (const k of ['joined', 'ghosted', 'left:expired', 'left:user', 'rejected:duplicate-vote', 'rejected:room-full', 'rejected:stale-seq', 'input']) {
      expect(seen).toContain(k)
    }
  })
})
