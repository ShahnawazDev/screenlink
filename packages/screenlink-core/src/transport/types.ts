export type Unsubscribe = () => void

export type TransportStatus = 'connecting' | 'open' | 'closed' | 'error'

/**
 * Host side of a transport. It moves encoded strings; it never parses protocol messages.
 * `peerId` names one connection and is only meaningful to the transport that issued it.
 */
export interface HostTransport {
  readonly id: string
  readonly status: TransportStatus
  /** Why the status is 'error', in words a person can act on. */
  readonly error: string | null
  onMessage(handler: (peerId: string, raw: string) => void): Unsubscribe
  onPeerClose(handler: (peerId: string) => void): Unsubscribe
  onStatus(handler: (status: TransportStatus) => void): Unsubscribe
  send(peerId: string, raw: string): void
  close(): void
}

/** Phone side of a transport: one link to one host. */
export interface PhoneTransport {
  readonly id: string
  readonly status: TransportStatus
  readonly error: string | null
  onMessage(handler: (raw: string) => void): Unsubscribe
  onStatus(handler: (status: TransportStatus) => void): Unsubscribe
  send(raw: string): void
  close(): void
}
