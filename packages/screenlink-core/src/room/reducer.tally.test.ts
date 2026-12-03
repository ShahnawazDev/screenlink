import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { PhoneMessage } from '../schema'
import { pollManifest } from './arbitraries'
import { createRoomState, reduceAll } from './reducer'
import type { RoomEvent } from './types'

const POLL = 'poll-1'

const arbScenario = fc
  .record({
    voters: fc.uniqueArray(fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f', 'g', 'constructor'), { minLength: 1, maxLength: 8 }),
    options: fc.uniqueArray(fc.constantFrom('o1', 'o2', 'o3', 'o4', 'o5', 'o6'), { minLength: 2, maxLength: 6 }),
  })
  .chain(({ voters, options }) =>
    fc.record({
      voters: fc.constant(voters),
      options: fc.constant(options),
      // Each packet: who sends it (including strangers), which option (including invalid ones), which poll, which seq.
      packets: fc.array(
        fc.record({
          voter: fc.oneof({ weight: 9, arbitrary: fc.constantFrom(...voters) }, { weight: 1, arbitrary: fc.constant('stranger') }),
          option: fc.oneof({ weight: 9, arbitrary: fc.constantFrom(...options) }, { weight: 1, arbitrary: fc.constant('nope') }),
          pollId: fc.oneof({ weight: 9, arbitrary: fc.constant(POLL) }, { weight: 1, arbitrary: fc.constant('other-poll') }),
          seq: fc.integer({ min: 0, max: 20 }),
        }),
        { maxLength: 60, size: 'max' },
      ),
    }),
  )

describe('poll tally conservation', () => {
  // Property 3: sum(optionVotes) === uniqueVoters under duplicate and out-of-order vote packets,
  // and each voter keeps the option of their first valid packet.
  it('For any vote packets, sum(votes) equals unique voters and first valid vote wins', () => {
    fc.assert(
      fc.property(arbScenario, ({ voters, options, packets }) => {
        const joins: RoomEvent[] = voters.map((id, i) => ({
          type: 'phone',
          at: i,
          message: { v: 1, ts: 0, playerId: id, type: 'JOIN', displayName: id },
        }))
        const morph: RoomEvent = { type: 'morph', at: 100, role: 'player', manifest: pollManifest(POLL, options) }
        const votes: RoomEvent[] = packets.map((p, i) => {
          const message: PhoneMessage = { v: 1, ts: 0, playerId: p.voter, seq: p.seq, type: 'POLL_VOTE', pollId: p.pollId, optionId: p.option }
          return { type: 'phone', at: 200 + i, message }
        })
        const { state } = reduceAll(createRoomState({ roomId: 'r', maxSeats: 20 }), [...joins, morph, ...votes])

        const ballot = state.ballots[POLL]!
        const total = Object.values(ballot.votes).reduce((a, b) => a + b, 0)
        expect(total).toBe(Object.keys(ballot.voters).length)
        for (const count of Object.values(ballot.votes)) expect(count).toBeGreaterThanOrEqual(0)

        const expected: Record<string, string> = {}
        for (const p of packets) {
          const valid = p.voter !== 'stranger' && p.pollId === POLL && (options as string[]).includes(p.option)
          if (valid && !Object.hasOwn(expected, p.voter)) expected[p.voter] = p.option
        }
        expect(ballot.voters).toEqual(expected)
      }),
      { numRuns: 1000 },
    )
  })
})
