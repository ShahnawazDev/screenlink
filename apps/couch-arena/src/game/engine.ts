import { ARENA, type ModifierId } from '../config'

export interface Car {
  readonly id: string
  x: number
  y: number
  vx: number
  vy: number
  angle: number
  /** World time (s) until which boost thrust applies. */
  boostUntil: number
  boostReadyAt: number
  /** World time (s) until which this car cannot be tagged. */
  immuneUntil: number
  /** Ghosted cars drift with no input. */
  ghost: boolean
}

export interface Controls {
  readonly x: number
  readonly y: number
  /** A boost request; consumed by the step that honours it. */
  readonly boost: boolean
}

export interface World {
  /** Seconds since the round started. */
  time: number
  cars: Car[]
  itId: string | null
  ringRadius: number
}

export type WorldEvent =
  | { readonly type: 'crash'; readonly id: string; readonly impact: number; readonly x: number; readonly y: number }
  | { readonly type: 'tag'; readonly from: string; readonly to: string }

const R = ARENA.carRadius
const TURN_RATE = 5.5
const ACCEL = 1_100
const MAX_SPEED = 560
const BOOST_ACCEL = 2_400
const BOOST_MAX = 900
const BOOST_S = 0.9
const BOOST_COOLDOWN_S = 2.5
const GRIP = 7
const DRAG = 1.1
const WALL_BOUNCE = 0.55
const CAR_BOUNCE = 0.8
export const CRASH_IMPACT = 220
export const IMMUNE_S = 1.2
export const RING_START = 760
export const RING_END = 300
const CENTER = { x: ARENA.width / 2, y: ARENA.height / 2 }

const SPAWNS = [
  { x: 260, y: 220 },
  { x: ARENA.width - 260, y: ARENA.height - 220 },
  { x: ARENA.width - 260, y: 220 },
  { x: 260, y: ARENA.height - 220 },
]

export function spawnCar(id: string, slot: number): Car {
  const s = SPAWNS[slot % SPAWNS.length]!
  return {
    id,
    x: s.x,
    y: s.y,
    vx: 0,
    vy: 0,
    angle: Math.atan2(CENTER.y - s.y, CENTER.x - s.x),
    boostUntil: 0,
    boostReadyAt: 0,
    immuneUntil: 0,
    ghost: false,
  }
}

export function createWorld(): World {
  return { time: 0, cars: [], itId: null, ringRadius: RING_START }
}

interface Tuning {
  grip: number
  drag: number
  accel: number
  maxSpeed: number
  reverseBoost: boolean
  ring: boolean
}

function tuning(mod: ModifierId | null): Tuning {
  const t: Tuning = { grip: GRIP, drag: DRAG, accel: ACCEL, maxSpeed: MAX_SPEED, reverseBoost: false, ring: false }
  if (mod === 'low-gravity') {
    t.grip *= 0.25
    t.drag *= 0.4
  } else if (mod === 'reverse-boost') {
    t.reverseBoost = true
  } else if (mod === 'shrinking-ring') {
    t.ring = true
  } else if (mod === 'turbo-ghosts') {
    t.accel *= 1.3
    t.maxSpeed *= 1.3
  }
  return t
}

const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

/**
 * Advance the world by `dt` seconds. Mutates `world` (it runs 120 times a second) and returns what happened.
 * `progress` is how far through the round we are (0..1), for the shrinking ring.
 */
export function stepWorld(
  world: World,
  controls: ReadonlyMap<string, Controls>,
  dt: number,
  mod: ModifierId | null,
  progress: number,
): WorldEvent[] {
  const t = tuning(mod)
  const events: WorldEvent[] = []
  world.time += dt
  world.ringRadius = t.ring ? RING_START + (RING_END - RING_START) * Math.min(1, Math.max(0, progress)) : RING_START

  for (const car of world.cars) {
    const c = car.ghost ? undefined : controls.get(car.id)
    const throttle = c ? Math.min(1, Math.hypot(c.x, c.y)) : 0
    if (c && throttle > 0.05) {
      const diff = wrapAngle(Math.atan2(c.y, c.x) - car.angle)
      const turn = Math.min(Math.abs(diff), TURN_RATE * dt)
      car.angle = wrapAngle(car.angle + Math.sign(diff) * turn)
    }
    if (c?.boost && world.time >= car.boostReadyAt) {
      car.boostUntil = world.time + BOOST_S
      car.boostReadyAt = world.time + BOOST_COOLDOWN_S
    }
    const boosting = world.time < car.boostUntil
    const fx = Math.cos(car.angle)
    const fy = Math.sin(car.angle)
    let forward = car.vx * fx + car.vy * fy
    let lateral = -car.vx * fy + car.vy * fx
    forward += t.accel * throttle * dt
    if (boosting) forward += (t.reverseBoost ? -BOOST_ACCEL : BOOST_ACCEL) * dt
    forward *= Math.exp(-t.drag * dt)
    lateral *= Math.exp(-t.grip * dt)
    const cap = boosting ? BOOST_MAX * (t.maxSpeed / MAX_SPEED) : t.maxSpeed
    forward = Math.max(-cap, Math.min(cap, forward))
    car.vx = fx * forward - fy * lateral
    car.vy = fy * forward + fx * lateral
    // Collisions add sideways speed the forward cap never sees; keep the total sane.
    const speed = Math.hypot(car.vx, car.vy)
    const hardCap = cap * 1.2
    if (speed > hardCap) {
      car.vx *= hardCap / speed
      car.vy *= hardCap / speed
    }

    if (t.ring) {
      const dx = car.x - CENTER.x
      const dy = car.y - CENTER.y
      const dist = Math.hypot(dx, dy)
      const over = dist + R - world.ringRadius
      if (over > 0 && dist > 0) {
        const pull = Math.min(2_400, 30 * over)
        car.vx -= (dx / dist) * pull * dt
        car.vy -= (dy / dist) * pull * dt
        car.vx *= Math.exp(-1.5 * dt)
        car.vy *= Math.exp(-1.5 * dt)
      }
    }

    car.x += car.vx * dt
    car.y += car.vy * dt
    wallBounce(car, events)
  }

  collideCars(world, events)
  return events
}

function wallBounce(car: Car, events: WorldEvent[]): void {
  let impact = 0
  if (car.x < R) {
    impact = Math.max(impact, -car.vx)
    car.x = R
    car.vx = Math.abs(car.vx) * WALL_BOUNCE
  } else if (car.x > ARENA.width - R) {
    impact = Math.max(impact, car.vx)
    car.x = ARENA.width - R
    car.vx = -Math.abs(car.vx) * WALL_BOUNCE
  }
  if (car.y < R) {
    impact = Math.max(impact, -car.vy)
    car.y = R
    car.vy = Math.abs(car.vy) * WALL_BOUNCE
  } else if (car.y > ARENA.height - R) {
    impact = Math.max(impact, car.vy)
    car.y = ARENA.height - R
    car.vy = -Math.abs(car.vy) * WALL_BOUNCE
  }
  if (impact > CRASH_IMPACT) events.push({ type: 'crash', id: car.id, impact, x: car.x, y: car.y })
}

function collideCars(world: World, events: WorldEvent[]): void {
  const cars = world.cars
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i]!
      const b = cars[j]!
      // Ghosts are in the spirit realm: other cars pass straight through them.
      if (a.ghost || b.ghost) continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const dist = Math.hypot(dx, dy)
      if (dist >= 2 * R) continue
      const nx = dist > 0 ? dx / dist : 1
      const ny = dist > 0 ? dy / dist : 0
      // Push apart so they no longer overlap.
      const overlap = 2 * R - dist
      a.x -= (nx * overlap) / 2
      a.y -= (ny * overlap) / 2
      b.x += (nx * overlap) / 2
      b.y += (ny * overlap) / 2
      // Equal-mass bounce along the contact normal.
      const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
      if (closing > 0) {
        const k = ((1 + CAR_BOUNCE) * closing) / 2
        a.vx -= k * nx
        a.vy -= k * ny
        b.vx += k * nx
        b.vy += k * ny
        if (closing > CRASH_IMPACT) {
          const mx = (a.x + b.x) / 2
          const my = (a.y + b.y) / 2
          events.push({ type: 'crash', id: a.id, impact: closing, x: mx, y: my })
          events.push({ type: 'crash', id: b.id, impact: closing, x: mx, y: my })
        }
      }
      tryTag(world, a, b, events) || tryTag(world, b, a, events)
    }
  }
  // Walls again: a push-apart can shove a car through a wall.
  for (const car of cars) clampInside(car)
}

function tryTag(world: World, it: Car, other: Car, events: WorldEvent[]): boolean {
  if (world.itId !== it.id || other.ghost || world.time < other.immuneUntil) return false
  world.itId = other.id
  it.immuneUntil = world.time + IMMUNE_S
  events.push({ type: 'tag', from: it.id, to: other.id })
  return true
}

function clampInside(car: Car): void {
  car.x = Math.min(ARENA.width - R, Math.max(R, car.x))
  car.y = Math.min(ARENA.height - R, Math.max(R, car.y))
}
