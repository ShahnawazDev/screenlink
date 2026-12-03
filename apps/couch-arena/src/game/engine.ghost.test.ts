// Spec 05-bugfix-ghost-it: property tests for ghost cars.
import { type PhoneMessage, RoomHost } from '@screenlink/core'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { ARENA, MODIFIER_IDS, type ModifierId } from '../config'
import { Match } from '../host/match'
import { type Car, type Controls, createWorld, spawnCar, stepWorld } from './engine'

const R = ARENA.carRadius
const STEP = 1 / 120

/** Cars clustered around one point so they overlap often; any of them may be a ghost. */
const arbScene = fc
  .record({
    n: fc.integer({ min: 2, max: 4 }),
    cx: fc.double({ min: R, max: ARENA.width - R, noNaN: true }),
    cy: fc.double({ min: R, max: ARENA.height - R, noNaN: true }),
  })
  .chain(({ n, cx, cy }) =>
    fc.record({
      cars: fc.tuple(
        ...Array.from({ length: n }, (_, i) =>
          fc
            .record({
              dx: fc.double({ min: -50, max: 50, noNaN: true }),
              dy: fc.double({ min: -50, max: 50, noNaN: true }),
              vx: fc.double({ min: -900, max: 900, noNaN: true }),
              vy: fc.double({ min: -900, max: 900, noNaN: true }),
              angle: fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
              immuneUntil: fc.constantFrom(0, 5),
              ghost: fc.boolean(),
              stick: fc.record({
                x: fc.double({ min: -1, max: 1, noNaN: true }),
                y: fc.double({ min: -1, max: 1, noNaN: true }),
                boost: fc.boolean(),
              }),
            })
            .map(({ dx, dy, stick, ...rest }) => ({
              car: { ...spawnCar(`c${i}`, i), ...rest, x: cx + dx, y: cy + dy } satisfies Car,
              stick,
            })),
        ),
      ),
      it: fc.option(fc.integer({ min: 0, max: n - 1 }), { nil: null }),
      mod: fc.constantFrom<ModifierId | null>(null, ...MODIFIER_IDS),
      progress: fc.double({ min: 0, max: 1, noNaN: true }),
    }),
  )

describe('ghost cars (bugfix 05)', () => {
  // Property 1: for any scene, a ghost is never tagged, never tags, and moves exactly as if alone in the arena.
  it('For any scene, ghosts are intangible: no tags, no pair crashes, no push from other cars', () => {
    fc.assert(
      fc.property(arbScene, ({ cars, it: itIndex, mod, progress }) => {
        fc.pre(cars.some((c) => c.car.ghost))
        const controls = new Map<string, Controls>(cars.map((c) => [c.car.id, c.stick]))
        const world = { ...createWorld(), cars: cars.map((c) => ({ ...c.car })), itId: itIndex === null ? null : cars[itIndex]!.car.id }
        const events = stepWorld(world, controls, STEP, mod, progress)
        const ghosts = cars.filter((c) => c.car.ghost).map((c) => c.car)
        const ghostIds = new Set(ghosts.map((g) => g.id))

        for (const e of events) {
          if (e.type === 'tag') {
            expect(ghostIds.has(e.from)).toBe(false)
            expect(ghostIds.has(e.to)).toBe(false)
          }
        }
        for (const ghost of ghosts) {
          const solo = { ...createWorld(), cars: [{ ...ghost }] }
          const soloEvents = stepWorld(solo, controls, STEP, mod, progress)
          const after = world.cars.find((c) => c.id === ghost.id)!
          const alone = solo.cars[0]!
          expect([after.x, after.y, after.vx, after.vy, after.angle]).toEqual([alone.x, alone.y, alone.vx, alone.vy, alone.angle])
          expect(events.filter((e) => e.type === 'crash' && e.id === ghost.id)).toEqual(soloEvents)
        }
      }),
      { numRuns: 1000 },
    )
  })

  // Property 2 (unchanged behavior): two overlapping live cars are pushed apart and IT passes on contact.
  it('For any two overlapping live cars, they end at least 2R apart and IT passes', () => {
    fc.assert(
      fc.property(
        fc.record({
          x: fc.double({ min: 400, max: 1200, noNaN: true }),
          y: fc.double({ min: 300, max: 600, noNaN: true }),
          dist: fc.double({ min: 0.5, max: 2 * R - 2, noNaN: true }),
          dir: fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
          v: fc.array(fc.double({ min: -20, max: 20, noNaN: true }), { minLength: 4, maxLength: 4 }),
          itIsA: fc.boolean(),
        }),
        ({ x, y, dist, dir, v, itIsA }) => {
          const a: Car = { ...spawnCar('a', 0), x, y, vx: v[0]!, vy: v[1]!, angle: 0 }
          const b: Car = { ...spawnCar('b', 1), x: x + Math.cos(dir) * dist, y: y + Math.sin(dir) * dist, vx: v[2]!, vy: v[3]!, angle: 0 }
          const world = { ...createWorld(), cars: [a, b], itId: itIsA ? 'a' : 'b' }
          const events = stepWorld(world, new Map(), STEP, null, 0)
          const [a2, b2] = world.cars
          expect(Math.hypot(b2!.x - a2!.x, b2!.y - a2!.y)).toBeGreaterThanOrEqual(2 * R - 1e-6)
          expect(world.itId).toBe(itIsA ? 'b' : 'a')
          expect(events).toContainEqual({ type: 'tag', from: itIsA ? 'a' : 'b', to: itIsA ? 'b' : 'a' })
        },
      ),
      { numRuns: 1000 },
    )
  })

  it('hands IT to a live racer when the IT racer is ghosted, and leaves it there on rejoin', () => {
    const host = new RoomHost({ config: { roomId: 'T', maxSeats: 4, defaultRole: 'player' }, tickMs: 0 })
    const match = new Match(host, 7)
    let seq = 1
    const send = (playerId: string, body: Record<string, unknown>) => host.inject({ v: 1, ts: 1, playerId, ...body } as PhoneMessage)
    send('p1', { type: 'JOIN', displayName: 'One' })
    send('p2', { type: 'JOIN', displayName: 'Two' })
    send('p1', { type: 'LOBBY_UPDATE', seq: seq++, colorId: 'ecto', ready: true })
    send('p2', { type: 'LOBBY_UPDATE', seq: seq++, colorId: 'phantom', ready: true })
    match.addBots()
    let t = 1_000
    for (let ms = 0; ms < 3_500; ms += 16) match.tick((t += 16))
    expect(match.phase).toBe('race')

    match.world.itId = 'p1'
    host.dispatch({ type: 'transport-closed', at: Date.now(), playerId: 'p2' })
    expect(match.world.itId).toBe('p1') // a non-IT ghost leaves IT alone

    host.dispatch({ type: 'transport-closed', at: Date.now(), playerId: 'p1' })
    const heir = match.world.itId
    expect(heir).not.toBeNull()
    expect(['p1', 'p2']).not.toContain(heir)
    expect(match.world.cars.find((c) => c.id === heir)?.ghost).toBe(false)

    const score = host.state.seats.find((s) => s.id === 'p1')!.score
    send('p1', { type: 'REJOIN', lastSeq: seq })
    expect(match.world.cars.find((c) => c.id === 'p1')?.ghost).toBe(false)
    expect(match.world.itId).toBe(heir)
    expect(host.state.seats.find((s) => s.id === 'p1')!.score).toBe(score)
    match.dispose()
    host.close()
  })
})
