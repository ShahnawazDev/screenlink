import { afterEach, describe, expect, it, vi } from 'vitest'
import { PhoneSession } from '../phone/session'
import { createBroadcastHostTransport, createBroadcastPhoneTransport } from '../transport/broadcast'
import { pollManifest } from './arbitraries'
import { RoomHost } from './host'

const cleanup: (() => void)[] = []
afterEach(() => {
  for (const fn of cleanup.splice(0)) fn()
})

function setup() {
  const room = `R${Math.random().toString(36).slice(2, 8)}`
  const host = new RoomHost({
    config: { roomId: room, maxSeats: 4, heartbeatTimeoutMs: 1_000, graceMs: 30_000 },
    transports: [createBroadcastHostTransport({ room })],
    tickMs: 50,
  })
  cleanup.push(() => host.close())
  const phone = (playerId: string) => {
    const session = new PhoneSession({
      playerId,
      displayName: playerId,
      connect: () => createBroadcastPhoneTransport({ room, phoneId: playerId }),
      heartbeatMs: 100,
      vibrate: () => {},
    })
    session.start()
    cleanup.push(() => session.close())
    return session
  }
  return { host, phone }
}

describe('RoomHost + PhoneSession over BroadcastChannel', () => {
  it('morphs phones, counts one vote per soul, and holds a dropped seat', async () => {
    const { host, phone } = setup()
    host.morph('player', pollManifest('poll-1', ['yes', 'no']))
    const a = phone('pa')
    const b = phone('pb')

    await vi.waitFor(() => {
      expect(a.getSnapshot().manifest?.mode).toBe('poll')
      expect(b.getSnapshot().manifest?.mode).toBe('poll')
    })
    expect(a.getSnapshot().status).toBe('live')

    a.sendInput({ type: 'POLL_VOTE', pollId: 'poll-1', optionId: 'yes' })
    b.sendInput({ type: 'POLL_VOTE', pollId: 'poll-1', optionId: 'no' })
    a.sendInput({ type: 'POLL_VOTE', pollId: 'poll-1', optionId: 'no' })
    await vi.waitFor(() => expect(a.getSnapshot().notices.map((n) => n.code)).toContain('DUPLICATE_VOTE'))
    expect(host.state.ballots['poll-1']?.votes).toEqual({ yes: 1, no: 1 })

    // Signal Ghost: the phone drops, the host holds its seat, the phone comes back to it.
    a.simulateDrop(300)
    expect(a.getSnapshot().status).toBe('reconnecting')
    await vi.waitFor(() => expect(host.state.seats.find((s) => s.id === 'pa')?.status).toBe('ghost'))
    await vi.waitFor(() => {
      expect(host.state.seats.find((s) => s.id === 'pa')?.status).toBe('active')
      expect(a.getSnapshot().status).toBe('live')
    })
    expect(a.getSnapshot().notices.map((n) => n.code)).toContain('WELCOME_BACK')
    expect(host.state.seats).toHaveLength(2)
  })

  it('refuses a connection that claims another player id', async () => {
    const { host, phone } = setup()
    phone('pa')
    await vi.waitFor(() => expect(host.state.seats).toHaveLength(1))
    const before = host.dropped
    // A second tab binds itself as "pc", then tries to vote as "pa".
    const sneaky = createBroadcastPhoneTransport({ room: host.state.config.roomId, phoneId: 'pc' })
    cleanup.push(() => sneaky.close())
    await vi.waitFor(() => expect(sneaky.status).toBe('open'))
    sneaky.send(JSON.stringify({ v: 1, ts: 1, playerId: 'pc', type: 'JOIN', displayName: 'pc' }))
    sneaky.send(JSON.stringify({ v: 1, ts: 1, playerId: 'pa', type: 'HEARTBEAT' }))
    await vi.waitFor(() => expect(host.dropped).toBe(before + 1))
    expect(host.state.seats.map((s) => s.id)).toEqual(['pa', 'pc'])
  })
})
