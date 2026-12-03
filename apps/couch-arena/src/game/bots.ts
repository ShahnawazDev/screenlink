import { ARENA } from '../config'
import type { Car, Controls, World } from './engine'
import type { Rng } from './rng'

const WALL_MARGIN = 170
const CENTER = { x: ARENA.width / 2, y: ARENA.height / 2 }

interface Memory {
  x: number
  y: number
  wander: number
}

/** Steers AI racers: chase the nearest target when IT, otherwise flee IT while keeping off the walls. */
export class BotBrain {
  private readonly memory = new Map<string, Memory>()

  constructor(private readonly rng: Rng) {}

  forget(id: string): void {
    this.memory.delete(id)
  }

  controls(world: World, bot: Car, dt: number): Controls {
    const mem = this.memory.get(bot.id) ?? { x: 0, y: 0, wander: this.rng() * Math.PI * 2 }
    mem.wander += (this.rng() - 0.5) * 3 * dt
    const it = world.cars.find((c) => c.id === world.itId)
    let dx = 0
    let dy = 0
    let boost = false

    if (it && it.id === bot.id) {
      const target = nearest(world, bot)
      if (target) {
        const lead = 0.35
        dx = target.x + target.vx * lead - bot.x
        dy = target.y + target.vy * lead - bot.y
        boost = Math.hypot(dx, dy) < 280
      }
    } else if (it) {
      const ax = bot.x - it.x
      const ay = bot.y - it.y
      const d = Math.max(1, Math.hypot(ax, ay))
      const fear = Math.min(1.5, 420 / d)
      dx = (ax / d) * fear + Math.cos(mem.wander) * 0.35
      dy = (ay / d) * fear + Math.sin(mem.wander) * 0.35
      boost = d < 190
    } else {
      dx = Math.cos(mem.wander)
      dy = Math.sin(mem.wander)
    }

    // Keep off the walls, and inside the ring when it shrinks.
    if (bot.x < WALL_MARGIN) dx += (WALL_MARGIN - bot.x) / WALL_MARGIN
    if (bot.x > ARENA.width - WALL_MARGIN) dx -= (bot.x - (ARENA.width - WALL_MARGIN)) / WALL_MARGIN
    if (bot.y < WALL_MARGIN) dy += (WALL_MARGIN - bot.y) / WALL_MARGIN
    if (bot.y > ARENA.height - WALL_MARGIN) dy -= (bot.y - (ARENA.height - WALL_MARGIN)) / WALL_MARGIN
    const cx = bot.x - CENTER.x
    const cy = bot.y - CENTER.y
    const fromCenter = Math.hypot(cx, cy)
    if (fromCenter > world.ringRadius - 140 && fromCenter > 0) {
      dx -= (cx / fromCenter) * 1.2
      dy -= (cy / fromCenter) * 1.2
    }

    const mag = Math.hypot(dx, dy)
    const tx = mag > 0 ? dx / mag : 0
    const ty = mag > 0 ? dy / mag : 0
    // Smooth the stick so bots drive like thumbs, not like lasers.
    const k = Math.min(1, 6 * dt)
    mem.x += (tx - mem.x) * k
    mem.y += (ty - mem.y) * k
    this.memory.set(bot.id, mem)
    return { x: mem.x, y: mem.y, boost }
  }
}

function nearest(world: World, bot: Car): Car | undefined {
  let best: Car | undefined
  let bestD = Infinity
  for (const c of world.cars) {
    if (c.id === bot.id || c.ghost || world.time < c.immuneUntil) continue
    const d = Math.hypot(c.x - bot.x, c.y - bot.y)
    if (d < bestD) {
      bestD = d
      best = c
    }
  }
  return best
}
