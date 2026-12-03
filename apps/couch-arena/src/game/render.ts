import { ARENA } from '../config'
import type { Match } from '../host/match'

const W = ARENA.width
const H = ARENA.height
const R = ARENA.carRadius
const TRAIL = 36

interface TrailPoint {
  readonly x: number
  readonly y: number
  readonly drift: boolean
}

export interface RenderState {
  readonly trails: Map<string, TrailPoint[]>
  reducedMotion: boolean
}

export const createRenderState = (reducedMotion: boolean): RenderState => ({ trails: new Map(), reducedMotion })

/** Draw one frame in arena coordinates (the caller sets the transform). */
export function drawArena(ctx: CanvasRenderingContext2D, match: Match, rs: RenderState, now: number): void {
  const { world } = match
  drawFloor(ctx)
  if (match.modifier === 'shrinking-ring' && match.phase === 'race') drawRing(ctx, world.ringRadius)

  // Skid marks: only where the car slides sideways.
  const live = new Set<string>()
  for (const car of world.cars) {
    live.add(car.id)
    const trail = rs.trails.get(car.id) ?? []
    const lateral = Math.abs(-car.vx * Math.sin(car.angle) + car.vy * Math.cos(car.angle))
    trail.push({ x: car.x, y: car.y, drift: lateral > 90 && match.phase === 'race' })
    if (trail.length > TRAIL) trail.shift()
    rs.trails.set(car.id, trail)
    drawTrail(ctx, trail)
  }
  for (const id of rs.trails.keys()) if (!live.has(id)) rs.trails.delete(id)

  if (!rs.reducedMotion) for (const s of match.sparks) drawSpark(ctx, s.x, s.y, (now - s.at) / 600)

  for (const car of world.cars) {
    const info = match.racerInfo(car.id)
    const isIt = world.itId === car.id && match.phase !== 'lobby'
    ctx.save()
    ctx.globalAlpha = car.ghost ? 0.35 : 1
    if (isIt) drawAura(ctx, car.x, car.y, rs.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(now / 120))
    if (world.time < car.boostUntil) drawFlame(ctx, car.x, car.y, car.angle)
    drawCar(ctx, car.x, car.y, car.angle, info.color, world.time < car.immuneUntil && !rs.reducedMotion && Math.floor(now / 90) % 2 === 0)
    ctx.restore()
    const ghostLeft = info.ghostUntil === null ? null : Math.max(0, Math.ceil((info.ghostUntil - Date.now()) / 1000))
    drawLabel(ctx, car.x, car.y, ghostLeft === null ? info.name : `👻 ${info.name} · ${ghostLeft}s`, isIt)
  }
}

function drawFloor(ctx: CanvasRenderingContext2D): void {
  const g = ctx.createRadialGradient(W / 2, H / 2, 80, W / 2, H / 2, W * 0.7)
  g.addColorStop(0, '#18181f')
  g.addColorStop(1, '#0b0b10')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let x = 80; x < W; x += 80) {
    ctx.moveTo(x, 0)
    ctx.lineTo(x, H)
  }
  for (let y = 80; y < H; y += 80) {
    ctx.moveTo(0, y)
    ctx.lineTo(W, y)
  }
  ctx.stroke()
  ctx.strokeStyle = '#a78bfa'
  ctx.lineWidth = 8
  ctx.strokeRect(4, 4, W - 8, H - 8)
  ctx.strokeStyle = 'rgba(167,139,250,0.25)'
  ctx.lineWidth = 22
  ctx.strokeRect(11, 11, W - 22, H - 22)
}

function drawRing(ctx: CanvasRenderingContext2D, radius: number): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, W, H)
  ctx.arc(W / 2, H / 2, radius, 0, Math.PI * 2, true)
  ctx.fillStyle = 'rgba(244,63,94,0.12)'
  ctx.fill('evenodd')
  ctx.beginPath()
  ctx.arc(W / 2, H / 2, radius, 0, Math.PI * 2)
  ctx.strokeStyle = '#bef264'
  ctx.lineWidth = 6
  ctx.stroke()
  ctx.restore()
}

function drawTrail(ctx: CanvasRenderingContext2D, trail: readonly TrailPoint[]): void {
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1]!
    const b = trail[i]!
    if (!a.drift || !b.drift) continue
    ctx.strokeStyle = `rgba(228,228,231,${(0.16 * i) / trail.length})`
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
}

function drawSpark(ctx: CanvasRenderingContext2D, x: number, y: number, age: number): void {
  if (age >= 1) return
  ctx.save()
  ctx.strokeStyle = `rgba(253,224,71,${1 - age})`
  ctx.lineWidth = 3
  const reach = 14 + 40 * age
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    ctx.moveTo(x + Math.cos(a) * reach * 0.4, y + Math.sin(a) * reach * 0.4)
    ctx.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach)
  }
  ctx.stroke()
  ctx.restore()
}

function drawAura(ctx: CanvasRenderingContext2D, x: number, y: number, pulse: number): void {
  const g = ctx.createRadialGradient(x, y, R * 0.8, x, y, R * 2.6 * pulse)
  g.addColorStop(0, 'rgba(248,113,113,0.65)')
  g.addColorStop(1, 'rgba(248,113,113,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(x, y, R * 2.6 * pulse, 0, Math.PI * 2)
  ctx.fill()
}

function drawFlame(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = '#fbbf24'
  ctx.beginPath()
  ctx.moveTo(-R * 0.9, -R * 0.35)
  ctx.lineTo(-R * 2, 0)
  ctx.lineTo(-R * 0.9, R * 0.35)
  ctx.fill()
  ctx.restore()
}

function drawCar(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, color: string, flicker: boolean): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = flicker ? '#ffffff' : color
  ctx.beginPath()
  ctx.roundRect(-R, -R * 0.72, R * 2, R * 1.44, R * 0.45)
  ctx.fill()
  ctx.fillStyle = 'rgba(9,9,11,0.75)'
  ctx.beginPath()
  ctx.roundRect(R * 0.05, -R * 0.5, R * 0.6, R, R * 0.2)
  ctx.fill()
  ctx.fillStyle = '#fafafa'
  ctx.beginPath()
  ctx.arc(R * 0.85, -R * 0.42, R * 0.13, 0, Math.PI * 2)
  ctx.arc(R * 0.85, R * 0.42, R * 0.13, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
}

/** Name tag above a car, kept inside the arena: shifted in from the side walls, flipped below near the top wall. */
function drawLabel(ctx: CanvasRenderingContext2D, carX: number, carY: number, text: string, isIt: boolean): void {
  ctx.save()
  ctx.font = '700 20px ui-sans-serif, system-ui, sans-serif'
  const label = isIt ? `IT · ${text}` : text
  const half = ctx.measureText(label).width / 2
  const x = Math.min(W - half - 8, Math.max(half + 8, carX))
  const above = carY - R - 16
  const y = above < 30 ? carY + R + 38 : above
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.lineWidth = 5
  ctx.strokeStyle = 'rgba(9,9,11,0.9)'
  ctx.strokeText(label, x, y)
  ctx.fillStyle = isIt ? '#fca5a5' : '#fafafa'
  ctx.fillText(label, x, y)
  ctx.restore()
}
