import type { ControllerManifest, InputEvent, RoomEffect, RoomHost, RoomState } from '@screenlink/core'
import {
  BOT_NAMES,
  COLORS,
  COUNTDOWN_MS,
  MAX_RACERS,
  MODIFIERS,
  MODIFIER_IDS,
  type ModifierId,
  ROUND_MS,
  TOTAL_ROUNDS,
  VOTE_MS,
  colorHex,
} from '../config'
import { BotBrain } from '../game/bots'
import { type Controls, type World, type WorldEvent, createWorld, spawnCar, stepWorld } from '../game/engine'
import { type Rng, createRng, pick, shuffle } from '../game/rng'

export type Phase = 'lobby' | 'countdown' | 'race' | 'vote'

interface Racer {
  readonly id: string
  name: string
  colorId: string | null
  ready: boolean
  readonly bot: boolean
}

export interface Standing {
  readonly id: string
  readonly name: string
  readonly color: string
  readonly score: number
  readonly bot: boolean
  readonly ready: boolean
  readonly it: boolean
  /** Epoch ms when a ghosted seat is freed; null while connected. */
  readonly ghostUntil: number | null
}

export interface HostToast {
  readonly id: number
  readonly text: string
  readonly tone: 'info' | 'ghost' | 'success'
}

export interface VoteOption {
  readonly id: ModifierId
  readonly title: string
  readonly body: string
  readonly votes: number
}

export interface Hud {
  readonly phase: Phase
  readonly round: number
  readonly totalRounds: number
  readonly secondsLeft: number
  readonly modifier: ModifierId | null
  readonly itName: string | null
  readonly standings: readonly Standing[]
  readonly humans: number
  readonly racers: number
  readonly canStart: boolean
  readonly startHint: string
  readonly vote: readonly VoteOption[] | null
  readonly results: readonly Standing[] | null
  readonly toasts: readonly HostToast[]
}

export interface Spark {
  readonly x: number
  readonly y: number
  readonly at: number
}

const STEP = 1 / 120
const CRASH_BUZZ_GAP_MS = 250
const TOAST_MS = 5_000

const joystickManifest = (round: number): ControllerManifest => ({
  mode: 'joystick',
  manifestId: `race-${round}`,
  revision: 0,
  stick: { deadzone: 0.12 },
  buttons: [{ id: 'boost', label: 'Boost', kind: 'boost' }],
  tilt: { enabled: true },
})

/**
 * One Couch Arena match: lobby → countdown → race → vote → … → standings.
 * The room FSM owns seats, ghosts, ballots and human scores; this class owns the game.
 */
export class Match {
  phase: Phase = 'lobby'
  round = 0
  modifier: ModifierId | null = null
  world: World = createWorld()
  readonly sparks: Spark[] = []
  private readonly racers = new Map<string, Racer>()
  private readonly sticks = new Map<string, { x: number; y: number }>()
  private readonly boosts = new Set<string>()
  private readonly botScores = new Map<string, number>()
  private readonly lastCrashBuzz = new Map<string, number>()
  private readonly rng: Rng
  private readonly brain: BotBrain
  private phaseStart = 0
  private phaseEnd = 0
  private last = 0
  private physicsAcc = 0
  private scoreAcc = 0
  private ballot: { id: string; options: ModifierId[] } | null = null
  private voteCount = 0
  private results: Standing[] | null = null
  private toasts: HostToast[] = []
  private toastCount = 0
  private hud: Hud
  private hudAt = 0
  private readonly listeners = new Set<() => void>()
  private readonly unsubscribe: () => void

  constructor(
    private readonly room: RoomHost,
    seed: number = Date.now(),
  ) {
    this.rng = createRng(seed)
    this.brain = new BotBrain(this.rng)
    for (const seat of room.state.seats) this.addHuman(seat.id, seat.displayName)
    this.unsubscribe = room.onEffect((effect, state) => this.onEffect(effect, state))
    this.hud = this.buildHud(performance.now())
    this.enterLobby(performance.now())
  }

  dispose(): void {
    this.unsubscribe()
    this.listeners.clear()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getHud = (): Hud => this.hud

  /** For the renderer: name, color and ghost state of a car. */
  racerInfo(id: string): { name: string; color: string; bot: boolean; ghostUntil: number | null } {
    const r = this.racers.get(id)
    const seat = this.room.state.seats.find((s) => s.id === id)
    return {
      name: r?.name ?? '?',
      color: colorHex(r?.colorId ?? null),
      bot: r?.bot ?? false,
      ghostUntil: seat?.ghostSince != null ? seat.ghostSince + this.room.state.config.graceMs : null,
    }
  }

  /** Fill every empty slot with an AI racer. */
  addBots(): void {
    let added = 0
    for (const name of BOT_NAMES) {
      if (this.racers.size >= MAX_RACERS) break
      const id = `bot-${name.split(' ')[1]?.toLowerCase() ?? added}`
      if (this.racers.has(id)) continue
      const racer: Racer = { id, name, colorId: this.freeColor(), ready: true, bot: true }
      this.racers.set(id, racer)
      this.botScores.set(id, 0)
      if (this.phase !== 'lobby') this.spawn(id)
      added++
    }
    if (added > 0) this.toast(added === 1 ? 'An AI racer drifts in.' : `${added} AI racers drift in.`, 'info')
    if (this.phase === 'lobby') this.placeLobbyCars()
    this.sendLobby()
    this.refresh(performance.now())
  }

  /** Called every animation frame with a performance.now() timestamp. */
  tick(now: number): void {
    const dt = this.last === 0 ? 0 : Math.min(0.05, (now - this.last) / 1000)
    this.last = now
    switch (this.phase) {
      case 'lobby':
        if (this.startCheck().ok) this.startMatch(now)
        break
      case 'countdown':
        if (now >= this.phaseEnd) this.startRace(now)
        break
      case 'race':
        this.stepRace(now, dt)
        if (now >= this.phaseEnd) this.endRace(now)
        break
      case 'vote':
        if (now >= this.phaseEnd || this.everyoneVoted()) this.endVote(now)
        break
    }
    while (this.sparks.length > 0 && now - this.sparks[0]!.at > 600) this.sparks.shift()
    if (now - this.hudAt >= 100) this.refresh(now)
  }

  // ------------------------------------------------------------------ room effects

  private onEffect(effect: RoomEffect, state: RoomState): void {
    const now = performance.now()
    switch (effect.type) {
      case 'joined': {
        const seat = state.seats.find((s) => s.id === effect.playerId)
        if (!seat) return
        if (effect.rejoined) {
          const car = this.car(seat.id)
          if (car) car.ghost = false
          this.toast(`${seat.displayName} is back from the spirit realm.`, 'success')
        } else {
          this.addHuman(seat.id, seat.displayName)
          this.toast(`${seat.displayName} joined.`, 'info')
        }
        break
      }
      case 'ghosted': {
        const car = this.car(effect.playerId)
        if (car) car.ghost = true
        this.sticks.delete(effect.playerId)
        const name = this.racers.get(effect.playerId)?.name ?? 'A racer'
        const secs = Math.round(state.config.graceMs / 1000)
        this.toast(`${name} crossed into the spirit realm—holding their seat for ${secs}s`, 'ghost')
        // A ghost can't chase anyone, so IT passes to a racer who is still here.
        if (this.world.itId === effect.playerId && this.phase !== 'lobby') {
          const heir = pick(this.rng, this.world.cars.filter((c) => !c.ghost))
          this.world.itId = heir?.id ?? null
          if (heir) this.toast(`IT passes to ${this.racers.get(heir.id)?.name ?? 'someone'}.`, 'info')
        }
        break
      }
      case 'left': {
        const name = this.racers.get(effect.playerId)?.name ?? 'A racer'
        this.removeRacer(effect.playerId)
        this.toast(effect.reason === 'expired' ? `${name}'s seat dissolved into the ether.` : `${name} left the arena.`, 'info')
        break
      }
      case 'input':
        this.onInput(effect.playerId, effect.event, now)
        return
      default:
        return
    }
    this.sendLobby()
    this.refresh(now)
  }

  private onInput(id: string, event: InputEvent, now: number): void {
    switch (event.type) {
      case 'JOYSTICK':
        this.sticks.set(id, { x: event.x, y: event.y })
        return
      case 'BUTTON':
        if (event.buttonId === 'boost' && event.pressed) this.boosts.add(id)
        return
      case 'LOBBY_UPDATE': {
        const racer = this.racers.get(id)
        if (this.phase !== 'lobby' || !racer || racer.bot) return
        const known = COLORS.some((c) => c.id === event.colorId)
        const holder = this.colorHolder(event.colorId)
        if (known && (holder === null || holder === id)) racer.colorId = event.colorId
        racer.ready = racer.colorId !== null && event.ready
        this.placeLobbyCars()
        this.sendLobby()
        this.refresh(now)
        return
      }
      case 'CARD_VOTE':
        this.refresh(now)
        return
      default:
        return
    }
  }

  // ------------------------------------------------------------------ phases

  private enterLobby(now: number): void {
    this.phase = 'lobby'
    this.round = 0
    this.modifier = null
    this.ballot = null
    for (const r of this.racers.values()) if (!r.bot) r.ready = false
    this.world = createWorld()
    this.placeLobbyCars()
    this.room.morph('player', this.lobbyManifest(null))
    this.sendLobby()
    this.refresh(now)
  }

  private startMatch(now: number): void {
    this.results = null
    for (const seat of this.room.state.seats) if (seat.score > 0) this.room.score(seat.id, -seat.score)
    for (const id of this.botScores.keys()) this.botScores.set(id, 0)
    for (const r of this.racers.values()) r.colorId ??= this.freeColor()
    this.round = 1
    this.modifier = null
    this.startCountdown(now)
  }

  private startCountdown(now: number): void {
    this.phase = 'countdown'
    this.phaseEnd = now + COUNTDOWN_MS
    this.world = createWorld()
    let slot = 0
    for (const r of this.racers.values()) this.world.cars.push(this.makeCar(r.id, slot++))
    this.world.itId = pick(this.rng, this.world.cars.filter((c) => !c.ghost))?.id ?? null
    this.sticks.clear()
    this.boosts.clear()
    this.room.morph('player', joystickManifest(this.round))
    this.refresh(now)
  }

  private startRace(now: number): void {
    this.phase = 'race'
    this.phaseStart = now
    this.phaseEnd = now + ROUND_MS
    this.physicsAcc = 0
    this.scoreAcc = 0
    for (const r of this.racers.values()) if (!r.bot) this.room.haptic(r.id, [30])
    const it = this.world.itId ? this.racers.get(this.world.itId)?.name : null
    const twist = this.modifier ? ` · ${MODIFIERS[this.modifier].title}` : ''
    this.toast(`Round ${this.round}${twist}. ${it ?? 'Someone'} is IT!`, 'info')
    this.refresh(now)
  }

  private endRace(now: number): void {
    if (this.round >= TOTAL_ROUNDS) {
      this.results = this.standings()
      const top = this.results[0]
      if (top) this.toast(`🏆 ${top.name} haunts the podium with ${top.score} points.`, 'success')
      this.enterLobby(now)
      return
    }
    this.phase = 'vote'
    this.phaseEnd = now + VOTE_MS
    const options = shuffle(this.rng, MODIFIER_IDS).slice(0, 3)
    const id = `mod-${this.round}-${++this.voteCount}`
    this.ballot = { id, options }
    this.room.morph('player', {
      mode: 'choice-cards',
      manifestId: id,
      revision: 0,
      roundId: id,
      purpose: 'modifier',
      cards: options.map((m) => ({ id: m, title: MODIFIERS[m].title, body: MODIFIERS[m].body })),
    })
    this.refresh(now)
  }

  private endVote(now: number): void {
    const ballot = this.ballot
    if (!ballot) return this.startCountdown(now)
    const counts = this.voteCounts()
    const best = Math.max(...counts.map((o) => o.votes))
    this.modifier = pick(this.rng, counts.filter((o) => o.votes === best).map((o) => o.id)) ?? null
    this.room.lockBallot(ballot.id, true)
    this.round += 1
    if (this.modifier) this.toast(`Next round: ${MODIFIERS[this.modifier].title}!`, 'info')
    this.startCountdown(now)
  }

  private stepRace(now: number, dt: number): void {
    this.physicsAcc += dt
    const progress = (now - this.phaseStart) / ROUND_MS
    while (this.physicsAcc >= STEP) {
      this.physicsAcc -= STEP
      const controls = new Map<string, Controls>()
      for (const car of this.world.cars) {
        const r = this.racers.get(car.id)
        if (!r) continue
        if (r.bot) controls.set(car.id, this.brain.controls(this.world, car, STEP))
        else {
          const stick = this.sticks.get(car.id)
          if (stick || this.boosts.has(car.id)) controls.set(car.id, { x: stick?.x ?? 0, y: stick?.y ?? 0, boost: this.boosts.has(car.id) })
        }
      }
      this.boosts.clear()
      for (const event of stepWorld(this.world, controls, STEP, this.modifier, progress)) this.onWorldEvent(event, now)
    }
    // One point per whole second spent not being IT.
    this.scoreAcc += dt
    while (this.scoreAcc >= 1) {
      this.scoreAcc -= 1
      for (const car of this.world.cars) {
        if (car.id === this.world.itId || car.ghost) continue
        if (this.racers.get(car.id)?.bot) this.botScores.set(car.id, (this.botScores.get(car.id) ?? 0) + 1)
        else this.room.score(car.id, 1)
      }
    }
  }

  private onWorldEvent(event: WorldEvent, now: number): void {
    if (event.type === 'crash') {
      if (this.sparks.length < 40) this.sparks.push({ x: event.x, y: event.y, at: now })
      if (this.racers.get(event.id)?.bot) return
      if (now - (this.lastCrashBuzz.get(event.id) ?? Number.NEGATIVE_INFINITY) < CRASH_BUZZ_GAP_MS) return
      this.lastCrashBuzz.set(event.id, now)
      this.room.haptic(event.id, [40])
      return
    }
    if (!this.racers.get(event.to)?.bot) this.room.haptic(event.to, [200])
    if (!this.racers.get(event.from)?.bot) this.room.haptic(event.from, [60, 40, 60])
  }

  // ------------------------------------------------------------------ racers

  private addHuman(id: string, name: string): void {
    if (this.racers.has(id)) return
    this.racers.set(id, { id, name, colorId: this.phase === 'lobby' ? null : this.freeColor(), ready: false, bot: false })
    this.trimBots()
    if (this.phase === 'lobby') this.placeLobbyCars()
    else if (!this.car(id)) this.spawn(id)
  }

  /** AI racers give up their slot to humans. */
  private trimBots(): void {
    const bots = [...this.racers.values()].filter((r) => r.bot)
    while (this.racers.size > MAX_RACERS && bots.length > 0) this.removeRacer(bots.pop()!.id)
  }

  private removeRacer(id: string): void {
    this.racers.delete(id)
    this.sticks.delete(id)
    this.botScores.delete(id)
    this.brain.forget(id)
    this.world.cars = this.world.cars.filter((c) => c.id !== id)
    if (this.world.itId === id) this.world.itId = pick(this.rng, this.world.cars.filter((c) => !c.ghost))?.id ?? null
  }

  private makeCar(id: string, slot: number) {
    const car = spawnCar(id, slot)
    car.ghost = this.room.state.seats.find((s) => s.id === id)?.status === 'ghost'
    return car
  }

  private spawn(id: string): void {
    this.world.cars.push(this.makeCar(id, this.world.cars.length))
    this.world.itId ??= id
  }

  private placeLobbyCars(): void {
    this.world.cars = [...this.racers.values()].filter((r) => r.colorId !== null).map((r, i) => this.makeCar(r.id, i))
  }

  private car(id: string) {
    return this.world.cars.find((c) => c.id === id)
  }

  private colorHolder(colorId: string): string | null {
    for (const r of this.racers.values()) if (r.colorId === colorId) return r.id
    return null
  }

  private freeColor(): string | null {
    return COLORS.find((c) => this.colorHolder(c.id) === null)?.id ?? null
  }

  // ------------------------------------------------------------------ manifests

  private lobbyManifest(racer: Racer | null): ControllerManifest {
    return {
      mode: 'lobby',
      manifestId: 'lobby',
      revision: 0,
      title: this.results ? 'Rematch? Pick a color' : 'Pick your racer',
      colors: COLORS.map((c) => {
        const holder = this.colorHolder(c.id)
        return { id: c.id, label: c.label, hex: c.hex, taken: holder !== null && holder !== racer?.id }
      }),
      selectedColorId: racer?.colorId ?? null,
      ready: racer?.ready ?? false,
    }
  }

  /** Each human sees their own color and ready state. */
  private sendLobby(): void {
    if (this.phase !== 'lobby') return
    for (const r of this.racers.values()) {
      if (!r.bot && this.room.state.seats.some((s) => s.id === r.id)) this.room.morph('player', this.lobbyManifest(r), r.id)
    }
  }

  // ------------------------------------------------------------------ HUD

  private startCheck(): { ok: boolean; hint: string } {
    const seats = this.room.state.seats
    const humans = [...this.racers.values()].filter((r) => !r.bot && seats.some((s) => s.id === r.id && s.status === 'active'))
    if (humans.length === 0) return { ok: false, hint: 'Waiting for a phone to join…' }
    const waiting = humans.filter((r) => r.colorId === null || !r.ready).length
    if (waiting > 0) return { ok: false, hint: `Waiting for ${waiting} racer${waiting === 1 ? '' : 's'} to pick a color and ready up.` }
    if (this.racers.size < 2) return { ok: false, hint: 'Need one more racer. Add AI racers or grab a friend.' }
    return { ok: true, hint: 'Starting…' }
  }

  private everyoneVoted(): boolean {
    const ballot = this.ballot && this.room.state.ballots[this.ballot.id]
    if (!ballot) return false
    const active = this.room.state.seats.filter((s) => s.status === 'active')
    return active.length > 0 && active.every((s) => Object.hasOwn(ballot.voters, s.id))
  }

  private voteCounts(): VoteOption[] {
    const options = this.ballot?.options ?? []
    const ballot = this.ballot ? this.room.state.ballots[this.ballot.id] : undefined
    return options.map((id) => ({ id, ...MODIFIERS[id], votes: ballot?.votes[id] ?? 0 }))
  }

  private standings(): Standing[] {
    const seats = this.room.state.seats
    const grace = this.room.state.config.graceMs
    return [...this.racers.values()]
      .map((r): Standing => {
        const seat = seats.find((s) => s.id === r.id)
        return {
          id: r.id,
          name: r.name,
          color: colorHex(r.colorId),
          score: r.bot ? (this.botScores.get(r.id) ?? 0) : (seat?.score ?? 0),
          bot: r.bot,
          ready: r.ready,
          it: this.phase !== 'lobby' && this.world.itId === r.id,
          ghostUntil: seat?.ghostSince != null ? seat.ghostSince + grace : null,
        }
      })
      .sort((a, b) => b.score - a.score)
  }

  private toast(text: string, tone: HostToast['tone']): void {
    const toast = { id: ++this.toastCount, text, tone }
    this.toasts = [...this.toasts, toast].slice(-4)
    setTimeout(() => {
      this.toasts = this.toasts.filter((t) => t.id !== toast.id)
      this.refresh(performance.now())
    }, TOAST_MS)
  }

  private buildHud(now: number): Hud {
    const check = this.phase === 'lobby' ? this.startCheck() : { ok: false, hint: '' }
    const humans = [...this.racers.values()].filter((r) => !r.bot).length
    return {
      phase: this.phase,
      round: this.round,
      totalRounds: TOTAL_ROUNDS,
      secondsLeft: this.phase === 'lobby' ? 0 : Math.max(0, Math.ceil((this.phaseEnd - now) / 1000)),
      modifier: this.modifier,
      itName: this.world.itId ? (this.racers.get(this.world.itId)?.name ?? null) : null,
      standings: this.standings(),
      humans,
      racers: this.racers.size,
      canStart: check.ok,
      startHint: check.hint,
      vote: this.phase === 'vote' ? this.voteCounts() : null,
      results: this.results,
      toasts: this.toasts,
    }
  }

  private refresh(now: number): void {
    this.hudAt = now
    this.hud = this.buildHud(now)
    for (const l of this.listeners) l()
  }
}
