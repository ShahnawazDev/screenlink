import { afterEach, describe, expect, it, vi } from 'vitest'
import { createBroadcastHostTransport, createBroadcastPhoneTransport } from './broadcast'
import { channelName } from './frame'
import type { HostTransport, PhoneTransport } from './types'

let open: { close(): void }[] = []
afterEach(() => {
  for (const t of open) t.close()
  open = []
})
const track = <T extends { close(): void }>(t: T): T => {
  open.push(t)
  return t
}

describe('BroadcastChannel transport', () => {
  it('connects phones to the host and addresses each reply to one phone', async () => {
    const room = `R${Math.random().toString(36).slice(2, 8)}`
    const host: HostTransport = track(createBroadcastHostTransport({ room }))
    const a: PhoneTransport = track(createBroadcastPhoneTransport({ room, phoneId: 'a' }))
    const b: PhoneTransport = track(createBroadcastPhoneTransport({ room, phoneId: 'b' }))
    await vi.waitFor(() => expect([a.status, b.status]).toEqual(['open', 'open']))

    const atHost: [string, string][] = []
    host.onMessage((peer, raw) => atHost.push([peer, raw]))
    const atA: string[] = []
    const atB: string[] = []
    a.onMessage((raw) => atA.push(raw))
    b.onMessage((raw) => atB.push(raw))

    a.send('from-a')
    await vi.waitFor(() => expect(atHost).toEqual([['a', 'from-a']]))
    host.send('b', 'for-b')
    await vi.waitFor(() => expect(atB).toEqual(['for-b']))
    expect(atA).toEqual([])
  })

  it('ignores frames that fail the schema, and reports a phone saying bye', async () => {
    const room = `R${Math.random().toString(36).slice(2, 8)}`
    const host = track(createBroadcastHostTransport({ room }))
    const got: string[] = []
    const closed: string[] = []
    host.onMessage((_peer, raw) => got.push(raw))
    host.onPeerClose((peer) => closed.push(peer))

    const rogue = track(new BroadcastChannel(channelName(room)))
    for (const junk of [null, 'hi', { sl: 2 }, { sl: 1, kind: 'data', from: 'x', to: 'host', data: 5 }, { sl: 1, kind: 'data', from: 'x', to: 'host', data: 'ok', extra: 1 }]) {
      rogue.postMessage(junk)
    }
    rogue.postMessage({ sl: 1, kind: 'data', from: 'x', to: 'host', data: 'valid' })
    rogue.postMessage({ sl: 1, kind: 'bye', from: 'x', to: 'host' })
    await vi.waitFor(() => expect(closed).toEqual(['x']))
    expect(got).toEqual(['valid'])
  })

  it('a phone opened before its host connects once the host appears', async () => {
    const room = `R${Math.random().toString(36).slice(2, 8)}`
    const phone = track(createBroadcastPhoneTransport({ room, phoneId: 'early' }))
    expect(phone.status).toBe('connecting')
    track(createBroadcastHostTransport({ room }))
    await vi.waitFor(() => expect(phone.status).toBe('open'))
  })
})
