import { MAX_PACKET_BYTES } from '../schema'
import { Emitter, StatusCell } from './emitter'
import type { HostTransport, PhoneTransport } from './types'

/** PeerJS broker settings. Every field is optional: the default is PeerJS's free public broker, which needs no key. */
export interface PeerServerOptions {
  readonly host?: string
  readonly port?: number
  readonly path?: string
  readonly secure?: boolean
  readonly key?: string
  readonly config?: RTCConfiguration
  readonly debug?: 0 | 1 | 2 | 3
}

/** The slice of a PeerJS DataConnection this adapter uses. */
export interface DataConnectionLike {
  readonly peer: string
  on(event: 'open' | 'close', handler: () => void): unknown
  on(event: 'data', handler: (data: unknown) => void): unknown
  on(event: 'error', handler: (error: unknown) => void): unknown
  send(data: string): unknown
  close(): void
}

/** The slice of a PeerJS Peer this adapter uses. */
export interface PeerLike {
  on(event: 'open', handler: (id: string) => void): unknown
  on(event: 'connection', handler: (conn: DataConnectionLike) => void): unknown
  on(event: 'disconnected' | 'close', handler: () => void): unknown
  on(event: 'error', handler: (error: { type?: string; message?: string }) => void): unknown
  connect(peerId: string, options: { reliable: boolean; serialization: string }): DataConnectionLike
  reconnect(): void
  destroy(): void
  readonly destroyed: boolean
}

/** Creates a Peer; `id` undefined asks the broker for a random one. Tests pass a fake. */
export type PeerFactory = (id: string | undefined, options: PeerServerOptions) => Promise<PeerLike>

/** Loads PeerJS on first use, so the BroadcastChannel path and Node tests never import it. */
export const loadPeerJs: PeerFactory = async (id, options) => {
  const { Peer } = await import('peerjs')
  const peer = id === undefined ? new Peer(options) : new Peer(id, options)
  return peer as unknown as PeerLike
}

export interface PeerTransportOptions {
  /** App slug, so two ScreenLink apps never share a broker id. */
  readonly app: string
  readonly room: string
  readonly server?: PeerServerOptions
  readonly factory?: PeerFactory
}

/**
 * Broker settings from env vars (`VITE_PEERJS_HOST`, `_PORT`, `_PATH`, `_SECURE`). Apps pass `import.meta.env`.
 * With none set, PeerJS uses its free public broker.
 */
export function peerServerFromEnv(env: Readonly<Record<string, unknown>>): PeerServerOptions {
  const str = (k: string) => (typeof env[k] === 'string' && env[k] !== '' ? (env[k] as string) : undefined)
  const host = str('VITE_PEERJS_HOST')
  if (!host) return {}
  const port = Number(str('VITE_PEERJS_PORT'))
  const path = str('VITE_PEERJS_PATH')
  return {
    host,
    ...(Number.isInteger(port) && port > 0 ? { port } : {}),
    ...(path ? { path } : {}),
    secure: str('VITE_PEERJS_SECURE') !== 'false',
  }
}

/** Broker id of a room's host. PeerJS ids allow letters, digits and inner dashes. */
export const hostPeerId = (app: string, room: string): string =>
  `screenlink-${app}-${room}`.replace(/[^A-Za-z0-9-]/g, '-')

const RECONNECT_BROKER_MS = 2_000
const ID_RETRIES = 3
const ID_RETRY_MS = 1_500

/** The host's words are for whoever runs the big screen; the phone's are for the audience, so they say what to do. */
function describeError(error: { type?: string; message?: string }, side: 'host' | 'phone'): string {
  const host = side === 'host'
  switch (error.type) {
    case 'unavailable-id':
      return 'This room code is already in use on the pairing server. Reload for a new room.'
    case 'peer-unavailable':
      return 'No big screen is haunting this room. Check the room code or rescan the QR code.'
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
      return host
        ? 'The pairing server is unreachable. Virtual phones still work offline.'
        : "Signal Ghost jammed the pairing line. Check your Wi-Fi; we'll keep knocking."
    case 'browser-incompatible':
      return host
        ? 'This browser does not support WebRTC data channels.'
        : "This browser can't pair with the big screen. Try Chrome or Safari."
    default:
      return host ? (error.message ?? 'WebRTC pairing failed.') : "Couldn't reach the big screen. We'll keep trying."
  }
}

const acceptable = (data: unknown): data is string => typeof data === 'string' && data.length <= MAX_PACKET_BYTES

/** Host transport over PeerJS DataConnections: one connection per phone. */
export function createPeerHostTransport(opts: PeerTransportOptions): HostTransport {
  const factory = opts.factory ?? loadPeerJs
  const messages = new Emitter<[string, string]>()
  const closes = new Emitter<[string]>()
  const status = new StatusCell('connecting')
  const conns = new Map<string, DataConnectionLike>()
  let peer: PeerLike | null = null
  let closed = false
  let counter = 0

  const wire = (p: PeerLike, attempt: number): void => {
    p.on('open', () => status.set('open'))
    p.on('error', (error) => {
      // One phone's failed connection is that phone's problem, not the host's. PeerJS reports a failed
      // negotiation as a 'webrtc' error on the Peer itself.
      if (error.type === 'peer-unavailable' || error.type === 'webrtc') return
      // The broker frees an id a moment after its last owner leaves (a reload, React's dev double-mount).
      if (error.type === 'unavailable-id' && attempt < ID_RETRIES) {
        p.destroy()
        setTimeout(() => {
          if (!closed) start(attempt + 1)
        }, ID_RETRY_MS)
        return
      }
      status.set('error', describeError(error, 'host'))
    })
    p.on('disconnected', () => {
      // Lost the broker: open data connections keep working, but new phones can't pair until it's back,
      // when PeerJS emits 'open' again.
      if (!closed && status.value === 'open') status.set('connecting')
      setTimeout(() => {
        if (!closed && !p.destroyed) p.reconnect()
      }, RECONNECT_BROKER_MS)
    })
    p.on('connection', (conn) => {
      const peerId = `c${++counter}`
      conn.on('open', () => conns.set(peerId, conn))
      conn.on('data', (data) => {
        if (acceptable(data)) messages.emit(peerId, data)
      })
      const drop = () => {
        if (conns.delete(peerId)) closes.emit(peerId)
      }
      conn.on('close', drop)
      conn.on('error', drop)
    })
  }

  const start = (attempt: number): void => {
    factory(hostPeerId(opts.app, opts.room), opts.server ?? {})
      .then((p) => {
        if (closed) return p.destroy()
        peer = p
        wire(p, attempt)
      })
      .catch((error: unknown) => status.set('error', describeError({ message: String(error) }, 'host')))
  }
  start(0)

  return {
    id: 'rtc',
    get status() {
      return status.value
    },
    get error() {
      return status.error
    },
    onMessage: (h) => messages.on(h),
    onPeerClose: (h) => closes.on(h),
    onStatus: (h) => status.on(h),
    send(peerId, raw) {
      conns.get(peerId)?.send(raw)
    },
    close() {
      if (closed) return
      closed = true
      for (const conn of conns.values()) conn.close()
      conns.clear()
      peer?.destroy()
      status.set('closed')
      messages.clear()
      closes.clear()
    },
  }
}

/** Phone transport: one PeerJS connection to the room's host. One-shot: make a new one to reconnect. */
export function createPeerPhoneTransport(opts: PeerTransportOptions): PhoneTransport {
  const factory = opts.factory ?? loadPeerJs
  const messages = new Emitter<[string]>()
  const status = new StatusCell('connecting')
  let peer: PeerLike | null = null
  let conn: DataConnectionLike | null = null
  let closed = false

  factory(undefined, opts.server ?? {})
    .then((p) => {
      if (closed) return p.destroy()
      peer = p
      p.on('error', (error) => status.set('error', describeError(error, 'phone')))
      p.on('open', () => {
        const c = p.connect(hostPeerId(opts.app, opts.room), { reliable: true, serialization: 'raw' })
        conn = c
        c.on('open', () => status.set('open'))
        c.on('data', (data) => {
          if (acceptable(data)) messages.emit(data)
        })
        c.on('close', () => status.set('closed'))
        c.on('error', (error) => status.set('error', describeError({ message: String(error) }, 'phone')))
      })
    })
    .catch((error: unknown) => status.set('error', describeError({ message: String(error) }, 'phone')))

  return {
    id: 'rtc',
    get status() {
      return status.value
    },
    get error() {
      return status.error
    },
    onMessage: (h) => messages.on(h),
    onStatus: (h) => status.on(h),
    send(raw) {
      if (status.value === 'open') conn?.send(raw)
    },
    close() {
      if (closed) return
      closed = true
      conn?.close()
      peer?.destroy()
      status.set('closed')
      messages.clear()
    },
  }
}
