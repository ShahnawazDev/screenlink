import { describe, expect, it, vi } from 'vitest'
import type { DataConnectionLike, PeerFactory, PeerLike } from './webrtc'
import { createPeerHostTransport, createPeerPhoneTransport, hostPeerId } from './webrtc'

type Handler = (...args: never[]) => void

class FakeConn implements DataConnectionLike {
  readonly handlers = new Map<string, Handler[]>()
  readonly sent: string[] = []
  constructor(readonly peer: string) {}
  on(event: string, handler: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler])
    return this
  }
  fire(event: string, ...args: unknown[]) {
    for (const h of this.handlers.get(event) ?? []) (h as (...a: unknown[]) => void)(...args)
  }
  send(data: string) {
    this.sent.push(data)
  }
  close() {
    this.fire('close')
  }
}

class FakePeer extends FakeConn implements PeerLike {
  destroyed = false
  lastConnect: { id: string; options: unknown; conn: FakeConn } | null = null
  constructor(readonly id: string | undefined) {
    super(id ?? 'random')
  }
  connect(id: string, options: { reliable: boolean; serialization: string }) {
    const conn = new FakeConn(id)
    this.lastConnect = { id, options, conn }
    return conn
  }
  reconnect() {}
  destroy() {
    this.destroyed = true
  }
}

function fakeFactory() {
  const peers: FakePeer[] = []
  const factory: PeerFactory = async (id) => {
    const p = new FakePeer(id)
    peers.push(p)
    return p
  }
  return { peers, factory }
}

describe('PeerJS transport (fake peer)', () => {
  it('host registers the room id, takes string data only, and reports closes', async () => {
    const { peers, factory } = fakeFactory()
    const host = createPeerHostTransport({ app: 'couch-arena', room: 'ABCDE', factory })
    await vi.waitFor(() => expect(peers).toHaveLength(1))
    const peer = peers[0]!
    expect(peer.id).toBe(hostPeerId('couch-arena', 'ABCDE'))
    peer.fire('open', peer.id)
    expect(host.status).toBe('open')

    const got: [string, string][] = []
    const closed: string[] = []
    host.onMessage((id, raw) => got.push([id, raw]))
    host.onPeerClose((id) => closed.push(id))

    const conn = new FakeConn('phone-1')
    peer.fire('connection', conn)
    conn.fire('open')
    conn.fire('data', 'hello')
    conn.fire('data', { not: 'a string' })
    conn.fire('data', 'x'.repeat(20_000))
    expect(got).toEqual([['c1', 'hello']])

    host.send('c1', 'reply')
    expect(conn.sent).toEqual(['reply'])
    conn.fire('close')
    expect(closed).toEqual(['c1'])
    host.close()
    expect(peer.destroyed).toBe(true)
  })

  it('host retries a taken room id, then reports a readable error', async () => {
    vi.useFakeTimers()
    try {
      const { peers, factory } = fakeFactory()
      const host = createPeerHostTransport({ app: 'a', room: 'ABCDE', factory })
      for (let attempt = 1; attempt <= 4; attempt++) {
        await vi.waitFor(() => expect(peers).toHaveLength(attempt))
        peers[attempt - 1]!.fire('error', { type: 'unavailable-id' })
        await vi.advanceTimersByTimeAsync(1_500)
      }
      expect(peers).toHaveLength(4)
      expect(peers.slice(0, 3).every((p) => p.destroyed)).toBe(true)
      expect(host.status).toBe('error')
      expect(host.error).toMatch(/already in use/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('phone dials the host with a reliable raw connection', async () => {
    const { peers, factory } = fakeFactory()
    const phone = createPeerPhoneTransport({ app: 'a', room: 'ABCDE', factory })
    await vi.waitFor(() => expect(peers).toHaveLength(1))
    const peer = peers[0]!
    peer.fire('open', 'random')
    expect(peer.lastConnect?.id).toBe(hostPeerId('a', 'ABCDE'))
    expect(peer.lastConnect?.options).toEqual({ reliable: true, serialization: 'raw' })
    const conn = peer.lastConnect!.conn
    conn.fire('open')
    expect(phone.status).toBe('open')
    phone.send('hi')
    expect(conn.sent).toEqual(['hi'])
    conn.fire('close')
    expect(phone.status).toBe('closed')
  })
})
