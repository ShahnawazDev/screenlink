import {
  ControllerManifest,
  type HostMessage,
  type NoticeTone,
  PROTOCOL_VERSION,
  PhoneMessage,
  cleanText,
  decodePhoneMessage,
  encodeHostMessage,
} from '../schema'
import { Emitter } from '../transport/emitter'
import type { HostTransport, TransportStatus, Unsubscribe } from '../transport/types'
import { noticeMessage } from './copy'
import { createRoomState, reduceRoom } from './reducer'
import type { RoomConfigInput, RoomEffect, RoomEvent, RoomState } from './types'

export interface RoomHostOptions {
  readonly config: RoomConfigInput
  readonly transports?: readonly HostTransport[]
  readonly now?: () => number
  /** Tick period for heartbeat timeouts and seat expiry. 0 turns the timer off (tests call `tick()`). */
  readonly tickMs?: number
}

export interface TransportInfo {
  readonly id: string
  readonly status: TransportStatus
  readonly error: string | null
}

/** What the host UI renders. A new object only when seats, ballots, questions, manifests or a transport status change. */
export interface RoomHostSnapshot {
  readonly room: RoomState
  readonly transports: readonly TransportInfo[]
}

interface Binding {
  readonly transport: HostTransport
  readonly peerId: string
  playerId: string | null
  /** Its seat moved to a newer connection. Everything it sends from then on is ignored. */
  displaced: boolean
}

const structural = (a: RoomState, b: RoomState) =>
  a.seats !== b.seats ||
  a.ballots !== b.ballots ||
  a.questions !== b.questions ||
  a.roleManifests !== b.roleManifests ||
  a.seatManifests !== b.seatManifests

/**
 * Runs a room: decodes packets from every transport, binds each connection to one player,
 * feeds the pure reducer, and turns its `send` effects back into packets.
 */
export class RoomHost {
  private current: RoomState
  private snap: RoomHostSnapshot
  private readonly changes = new Emitter<[]>()
  private readonly effectListeners = new Emitter<[RoomEffect, RoomState]>()
  private readonly bindings = new Map<string, Binding>()
  private readonly playerBinding = new Map<string, string>()
  private readonly transports: HostTransport[] = []
  private readonly unsubs: Unsubscribe[] = []
  private readonly timer: ReturnType<typeof setInterval> | null = null
  private readonly now: () => number
  /** Packets dropped for failing validation or claiming another connection's player. */
  dropped = 0

  constructor(opts: RoomHostOptions) {
    this.now = opts.now ?? Date.now
    this.current = createRoomState(opts.config, this.now())
    this.snap = { room: this.current, transports: [] }
    for (const t of opts.transports ?? []) this.addTransport(t)
    const tickMs = opts.tickMs ?? 250
    if (tickMs > 0) this.timer = setInterval(() => this.tick(), tickMs)
  }

  /** The latest state, including hot-path presence. Prefer `getSnapshot` for rendering. */
  get state(): RoomState {
    return this.current
  }

  getSnapshot = (): RoomHostSnapshot => this.snap

  subscribe = (listener: () => void): Unsubscribe => this.changes.on(listener)

  /** Every effect the reducer produces, after the state it belongs to is in place. */
  onEffect(listener: (effect: RoomEffect, state: RoomState) => void): Unsubscribe {
    return this.effectListeners.on(listener)
  }

  addTransport(transport: HostTransport): void {
    this.transports.push(transport)
    this.unsubs.push(
      transport.onMessage((peerId, raw) => this.receive(transport, peerId, raw)),
      transport.onPeerClose((peerId) => this.peerClosed(transport, peerId)),
      transport.onStatus(() => this.publish()),
    )
    this.publish()
  }

  dispatch(event: RoomEvent): void {
    const prev = this.current
    const step = reduceRoom(prev, event)
    this.current = step.state
    for (const effect of step.effects) {
      if (effect.type === 'send') this.deliver(effect.to, effect.message)
    }
    if (structural(prev, step.state)) this.publish()
    for (const effect of step.effects) this.effectListeners.emit(effect, step.state)
  }

  tick(): void {
    this.dispatch({ type: 'tick', at: this.now() })
  }

  /** Show `manifest` on every seat in `role`, or on one seat when `playerId` is given. */
  morph(role: string, manifest: ControllerManifest, playerId?: string): void {
    const valid = ControllerManifest.parse(manifest) // an invalid manifest is a programmer error
    this.dispatch({ type: 'morph', at: this.now(), role, manifest: valid, ...(playerId === undefined ? {} : { playerId }) })
  }

  score(playerId: string, delta: number): void {
    this.dispatch({ type: 'score', at: this.now(), playerId, delta })
  }

  lockBallot(ballotId: string, locked: boolean): void {
    this.dispatch({ type: 'lock-ballot', at: this.now(), ballotId, locked })
  }

  /**
   * Feed a phone message that did not come through a transport (simulated audience members).
   * It is validated like any packet, so injected messages obey the same protocol rules.
   */
  inject(message: PhoneMessage): void {
    const parsed = PhoneMessage.safeParse(message)
    if (!parsed.success) {
      this.dropped++
      return
    }
    this.dispatch({ type: 'phone', at: this.now(), message: parsed.data })
  }

  notify(playerId: string, text: string, tone: NoticeTone = 'info'): void {
    const clean = cleanText(text, 160).trim()
    if (clean.length === 0) return
    this.deliver(playerId, { v: PROTOCOL_VERSION, ts: this.stamp(), type: 'NOTICE', code: 'INFO', tone, text: clean })
  }

  haptic(playerId: string, pattern: readonly number[]): void {
    const clean = pattern.slice(0, 10).map((ms) => (Number.isFinite(ms) ? Math.max(0, Math.min(1000, Math.round(ms))) : 0))
    if (clean.length > 0) this.deliver(playerId, { v: PROTOCOL_VERSION, ts: this.stamp(), type: 'HAPTIC', pattern: clean })
  }

  close(): void {
    if (this.timer) clearInterval(this.timer)
    for (const unsub of this.unsubs) unsub()
    for (const t of this.transports) t.close()
    this.changes.clear()
    this.effectListeners.clear()
  }

  private receive(transport: HostTransport, peerId: string, raw: string): void {
    const decoded = decodePhoneMessage(raw)
    if (!decoded.ok) {
      this.dropped++
      return
    }
    const message = decoded.value
    const key = `${transport.id}:${peerId}`
    let binding = this.bindings.get(key)
    if (!binding) {
      binding = { transport, peerId, playerId: null, displaced: false }
      this.bindings.set(key, binding)
    }
    if (binding.displaced) {
      this.dropped++
      return
    }

    if (message.type === 'JOIN' || message.type === 'REJOIN') {
      if (binding.playerId !== null && binding.playerId !== message.playerId) {
        this.dropped++ // one connection, one player
        return
      }
      if (binding.playerId === null) {
        // A new connection for a known player (a reload or reconnect) takes the seat over. The old
        // connection is told and ignored from then on, so two tabs sharing one identity (a duplicated
        // tab) can't trade the seat back and forth.
        const previous = this.playerBinding.get(message.playerId)
        const old = previous !== undefined && previous !== key ? this.bindings.get(previous) : undefined
        if (old) {
          old.playerId = null
          old.displaced = true
          this.sendNotice(old, 'SEAT_MOVED')
        }
        binding.playerId = message.playerId
        this.playerBinding.set(message.playerId, key)
      }
    } else if (binding.playerId !== message.playerId) {
      this.dropped++
      // A connection that never joined but keeps heartbeating (the host reloaded): ask it to join.
      if (binding.playerId === null && message.type === 'HEARTBEAT') this.sendNotice(binding, 'SEAT_EXPIRED')
      return
    }
    this.dispatch({ type: 'phone', at: this.now(), message })
  }

  private sendNotice(binding: Binding, code: 'SEAT_EXPIRED' | 'SEAT_MOVED'): void {
    const message = noticeMessage(this.current.config, code, this.now())
    if (message) this.sendTo(binding, message)
  }

  private peerClosed(transport: HostTransport, peerId: string): void {
    const key = `${transport.id}:${peerId}`
    const binding = this.bindings.get(key)
    this.bindings.delete(key)
    const playerId = binding?.playerId
    if (playerId && this.playerBinding.get(playerId) === key) {
      this.playerBinding.delete(playerId)
      this.dispatch({ type: 'transport-closed', at: this.now(), playerId })
    }
  }

  private deliver(playerId: string, message: HostMessage): void {
    const key = this.playerBinding.get(playerId)
    const binding = key === undefined ? undefined : this.bindings.get(key)
    if (binding) this.sendTo(binding, message)
  }

  private sendTo(binding: Binding, message: HostMessage): void {
    let raw: string
    try {
      raw = encodeHostMessage(message)
    } catch (error) {
      console.error('[screenlink] refusing to send an invalid message', error)
      return
    }
    binding.transport.send(binding.peerId, raw)
  }

  private publish(): void {
    this.snap = {
      room: this.current,
      transports: this.transports.map((t) => ({ id: t.id, status: t.status, error: t.error })),
    }
    this.changes.emit()
  }

  private stamp(): number {
    return Math.max(0, Math.floor(this.now()))
  }
}
