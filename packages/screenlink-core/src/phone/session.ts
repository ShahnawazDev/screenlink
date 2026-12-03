import {
  type ControllerManifest,
  type InputDraft,
  type NoticeCode,
  type NoticeTone,
  PROTOCOL_VERSION,
  type PhoneMessage,
  decodeHostMessage,
  encodePhoneMessage,
} from '../schema'
import { Emitter } from '../transport/emitter'
import type { PhoneTransport, TransportStatus, Unsubscribe } from '../transport/types'

/** `reconnecting` is the Signal Ghost state: we were in the room and lost the host. */
export type PhoneStatus = 'connecting' | 'live' | 'reconnecting' | 'closed'

export interface PhoneNotice {
  readonly id: number
  readonly code: NoticeCode
  readonly tone: NoticeTone
  readonly text: string
}

export interface PhoneSnapshot {
  readonly status: PhoneStatus
  readonly manifest: ControllerManifest | null
  readonly notices: readonly PhoneNotice[]
  readonly playerId: string
  readonly displayName: string
  /** Why the session is closed or the link failed, for display. */
  readonly error: string | null
}

export interface PhoneSessionOptions {
  readonly playerId: string
  readonly displayName: string
  readonly role?: string
  readonly key?: string
  /** Makes a fresh transport. Called again after every drop. */
  readonly connect: () => PhoneTransport
  readonly now?: () => number
  readonly heartbeatMs?: number
  /** With no word from the host for this long, assume the link is dead. */
  readonly hostSilenceMs?: number
  readonly noticeMs?: number
  readonly vibrate?: (pattern: number[]) => void
}

const MAX_NOTICES = 3
const MAX_BACKOFF_MS = 5_000

function defaultVibrate(pattern: number[]): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
    // Browsers refuse (and log) vibration until the page has had a tap.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
    navigator.vibrate(pattern)
  } catch {
    // vibration is a nicety
  }
}

/** The phone end of a room: joins, heartbeats, reconnects, stamps inputs and tracks the live manifest. */
export class PhoneSession {
  private snap: PhoneSnapshot
  private readonly changes = new Emitter<[]>()
  private transport: PhoneTransport | null = null
  private transportUnsubs: Unsubscribe[] = []
  private readonly now: () => number
  private readonly vibrateFn: (pattern: number[]) => void
  /** Starts at the clock so a reloaded tab's inputs are newer than the last tab's. */
  private seq: number
  private seated = false
  private lastHostAt = 0
  private backoff = 0
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private readonly noticeTimers = new Set<ReturnType<typeof setTimeout>>()
  private noticeCounter = 0
  private stopped = false
  private started = false

  constructor(private readonly opts: PhoneSessionOptions) {
    this.now = opts.now ?? Date.now
    this.vibrateFn = opts.vibrate ?? defaultVibrate
    this.seq = Math.floor(this.now())
    this.snap = {
      status: 'connecting',
      manifest: null,
      notices: [],
      playerId: opts.playerId,
      displayName: opts.displayName,
      error: null,
    }
  }

  getSnapshot = (): PhoneSnapshot => this.snap

  subscribe = (listener: () => void): Unsubscribe => this.changes.on(listener)

  start(): void {
    if (this.started || this.stopped) return
    this.started = true
    this.open()
    this.heartbeat = setInterval(() => this.beat(), this.opts.heartbeatMs ?? 1_000)
  }

  /** Send an input. Dropped while the link is down: a stale stick vector is worse than none. */
  sendInput = (draft: InputDraft): void => {
    if (this.snap.status !== 'live') return
    this.seq += 1
    this.post({ v: PROTOCOL_VERSION, ts: this.stamp(), playerId: this.opts.playerId, seq: this.seq, ...draft } as PhoneMessage)
  }

  dismissNotice = (id: number): void => {
    this.update({ notices: this.snap.notices.filter((n) => n.id !== id) })
  }

  /** Drop the link on purpose for `ms`, to watch the Signal Ghost flow from one device. */
  simulateDrop = (ms = 4_000): void => {
    if (this.stopped) return
    this.dropTransport()
    this.update({ status: 'reconnecting' })
    this.scheduleReconnect(ms)
  }

  /** Leave the room for good: the host frees the seat at once. */
  leave(): void {
    this.post({ v: PROTOCOL_VERSION, ts: this.stamp(), playerId: this.opts.playerId, type: 'DISCONNECT', reason: 'user' })
    this.close()
  }

  close(): void {
    if (this.stopped) return
    this.stopped = true
    if (this.heartbeat) clearInterval(this.heartbeat)
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    for (const t of this.noticeTimers) clearTimeout(t)
    this.noticeTimers.clear()
    this.dropTransport()
    this.update({ status: 'closed' })
    this.changes.clear()
  }

  private open(): void {
    if (this.stopped) return
    const t = this.opts.connect()
    this.transport = t
    this.transportUnsubs = [t.onMessage((raw) => this.receive(raw)), t.onStatus((s) => this.onLink(s, t))]
    if (t.status !== 'connecting') this.onLink(t.status, t)
  }

  private onLink(status: TransportStatus, t: PhoneTransport): void {
    if (t !== this.transport || this.stopped) return
    if (status === 'open') {
      this.backoff = 0
      this.lastHostAt = this.now()
      this.hello()
    } else if (status === 'closed' || status === 'error') {
      this.update({ status: this.seated ? 'reconnecting' : 'connecting', error: t.error })
      this.dropTransport()
      this.backoff = Math.min(MAX_BACKOFF_MS, this.backoff === 0 ? 500 : this.backoff * 2)
      this.scheduleReconnect(this.backoff)
    }
  }

  private hello(): void {
    const base = { v: PROTOCOL_VERSION, ts: this.stamp(), playerId: this.opts.playerId } as const
    if (this.seated) {
      this.post({ ...base, type: 'REJOIN', lastSeq: this.seq })
      return
    }
    const sent = this.post({
      ...base,
      type: 'JOIN',
      displayName: this.opts.displayName,
      ...(this.opts.role ? { role: this.opts.role } : {}),
      ...(this.opts.key ? { key: this.opts.key } : {}),
    })
    // A JOIN the protocol refuses would be refused forever: stop rather than retry every second.
    if (sent === 'invalid') this.fail('This phone link is broken. Rescan the QR code on the big screen.')
  }

  /** Stop for good and say why. The error is set before close() drops the listeners. */
  private fail(text: string): void {
    this.update({ error: text })
    this.close()
  }

  private beat(): void {
    if (this.stopped || !this.transport || this.transport.status !== 'open') return
    if (this.seated && this.now() - this.lastHostAt > (this.opts.hostSilenceMs ?? 4_000)) {
      // The host went quiet: treat the link as dead and dial again.
      this.update({ status: 'reconnecting' })
      this.dropTransport()
      this.scheduleReconnect(0)
      return
    }
    this.post({ v: PROTOCOL_VERSION, ts: this.stamp(), playerId: this.opts.playerId, type: 'HEARTBEAT' })
  }

  private receive(raw: string): void {
    const decoded = decodeHostMessage(raw)
    if (!decoded.ok) return
    this.lastHostAt = this.now()
    const m = decoded.value
    switch (m.type) {
      case 'MANIFEST': {
        const current = this.snap.manifest
        if (current && m.manifest.revision < current.revision) return // stale
        this.seated = true
        this.update({ status: 'live', manifest: m.manifest, error: null })
        return
      }
      case 'NOTICE':
        if (m.code === 'WELCOME') {
          // A fresh seat: the room's revisions start over, so forget the old manifest.
          this.seated = true
          this.update({ status: 'live', manifest: null, error: null })
        } else if (m.code === 'WELCOME_BACK') {
          this.seated = true
          this.update({ status: 'live', error: null })
        } else if (m.code === 'SEAT_EXPIRED') {
          this.seated = false
          this.update({ manifest: null })
          this.hello()
        } else if (m.code === 'ROOM_FULL' || m.code === 'SEAT_MOVED') {
          // No seat to wait for (full room), or another tab holds it now: stop dialing.
          this.fail(m.text)
          return
        }
        this.pushNotice(m.code, m.tone, m.text)
        return
      case 'HAPTIC':
        this.vibrateFn([...m.pattern])
        return
      case 'PONG':
        if (this.seated && this.snap.status !== 'live') this.update({ status: 'live' })
        return
    }
  }

  private pushNotice(code: NoticeCode, tone: NoticeTone, text: string): void {
    const notice: PhoneNotice = { id: ++this.noticeCounter, code, tone, text }
    this.update({ notices: [...this.snap.notices, notice].slice(-MAX_NOTICES) })
    const timer = setTimeout(() => {
      this.noticeTimers.delete(timer)
      this.dismissNotice(notice.id)
    }, this.opts.noticeMs ?? 3_500)
    this.noticeTimers.add(timer)
  }

  private post(message: PhoneMessage): 'sent' | 'offline' | 'invalid' {
    if (!this.transport || this.transport.status !== 'open') return 'offline'
    let raw: string
    try {
      raw = encodePhoneMessage(message)
    } catch (error) {
      console.error('[screenlink] refusing to send an invalid message', error)
      return 'invalid'
    }
    this.transport.send(raw)
    return 'sent'
  }

  private dropTransport(): void {
    for (const unsub of this.transportUnsubs) unsub()
    this.transportUnsubs = []
    const t = this.transport
    this.transport = null
    t?.close()
  }

  private scheduleReconnect(ms: number): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null
      if (!this.transport) this.open()
    }, ms)
  }

  private update(patch: Partial<PhoneSnapshot>): void {
    this.snap = { ...this.snap, ...patch }
    this.changes.emit()
  }

  private stamp(): number {
    return Math.max(0, Math.floor(this.now()))
  }
}
