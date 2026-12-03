import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { type PhoneIdentity, loadPhoneIdentity } from '../phone/identity'
import { PhoneSession } from '../phone/session'
import { RoomHost } from '../room/host'
import type { RoomConfigInput } from '../room/types'
import { createBroadcastHostTransport, createBroadcastPhoneTransport } from '../transport/broadcast'
import { type PhoneLinkParams, randomToken } from '../transport/links'
import type { HostTransport } from '../transport/types'
import { type PeerServerOptions, createPeerHostTransport, createPeerPhoneTransport } from '../transport/webrtc'
import type { DynamicControllerProps } from './DynamicController'

const noopSubscribe = () => () => {}
const nullSnapshot = () => null
/** A fresh page load is a fresh session: it rejoins with the same identity and takes the seat back. */
const reloadPage = () => window.location.reload()

export interface UsePhoneSessionOptions {
  /** App slug; must match the host's. */
  readonly app: string
  readonly link: PhoneLinkParams
  readonly identity?: PhoneIdentity
  readonly peerServer?: PeerServerOptions
}

/** Connects this phone to a room and returns props for `<DynamicController />`. */
export function usePhoneSession({ app, link, identity, peerServer }: UsePhoneSessionOptions) {
  const [me] = useState(() => identity ?? loadPhoneIdentity())
  // This tab's own BroadcastChannel address. A duplicated tab copies the identity but not this, so the host
  // sees a second connection and moves the seat to it, exactly as it does for a second WebRTC phone.
  const [tab] = useState(() => randomToken(3))
  const [session, setSession] = useState<PhoneSession | null>(null)
  const serverKey = JSON.stringify(peerServer ?? {})
  const { room, transport, role, key } = link

  useEffect(() => {
    const server = JSON.parse(serverKey) as PeerServerOptions
    const s = new PhoneSession({
      playerId: me.playerId,
      displayName: me.displayName,
      ...(role ? { role } : {}),
      ...(key ? { key } : {}),
      connect: () =>
        transport === 'bc'
          ? createBroadcastPhoneTransport({ room, phoneId: `${me.playerId}-${tab}` })
          : createPeerPhoneTransport({ app, room, server }),
    })
    s.start()
    setSession(s)
    return () => {
      s.close()
      setSession(null)
    }
  }, [app, room, transport, role, key, me, tab, serverKey])

  const snapshot = useSyncExternalStore(session?.subscribe ?? noopSubscribe, session?.getSnapshot ?? nullSnapshot, nullSnapshot)

  const props = useMemo<DynamicControllerProps>(
    () => ({
      manifest: snapshot?.manifest ?? null,
      status: snapshot?.status ?? 'connecting',
      notices: snapshot?.notices ?? [],
      displayName: me.displayName,
      error: snapshot?.error ?? null,
      onRejoin: reloadPage,
      ...(session ? { onInput: session.sendInput, onDismissNotice: session.dismissNotice } : {}),
      // The drop test is for virtual phones; an audience member on a real phone has no use for it.
      ...(session && transport === 'bc' ? { onSimulateDrop: () => session.simulateDrop(4_000) } : {}),
    }),
    [snapshot, session, me, transport],
  )
  return { props, session, identity: me }
}

export interface UseRoomHostOptions {
  readonly app: string
  readonly room: string
  /** Read once, when the host starts. */
  readonly config: Omit<RoomConfigInput, 'roomId'>
  /** `false` turns real-phone pairing off; an object picks a PeerJS broker. Default: the public broker. */
  readonly webrtc?: boolean | PeerServerOptions
}

/** Runs a room host for this tab: virtual phones over BroadcastChannel, real phones over WebRTC. */
export function useRoomHost({ app, room, config, webrtc = true }: UseRoomHostOptions) {
  const [host, setHost] = useState<RoomHost | null>(null)
  const configRef = useRef(config)
  const rtcKey = JSON.stringify(webrtc)

  useEffect(() => {
    const rtc = JSON.parse(rtcKey) as boolean | PeerServerOptions
    const transports: HostTransport[] = [createBroadcastHostTransport({ room })]
    if (rtc !== false) transports.push(createPeerHostTransport({ app, room, server: rtc === true ? {} : rtc }))
    const h = new RoomHost({ config: { ...configRef.current, roomId: room }, transports })
    setHost(h)
    return () => {
      h.close()
      setHost(null)
    }
  }, [app, room, rtcKey])

  const snapshot = useSyncExternalStore(host?.subscribe ?? noopSubscribe, host?.getSnapshot ?? nullSnapshot, nullSnapshot)
  return { host, snapshot }
}
