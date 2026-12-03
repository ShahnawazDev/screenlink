import { Emitter, StatusCell } from './emitter'
import { BroadcastFrame, EVERYONE, HOST_PEER, channelName } from './frame'
import type { HostTransport, PhoneTransport } from './types'

export interface BroadcastOptions {
  /** Room code. Tabs on the same origin with the same code share one channel. */
  readonly room: string
  /** For tests; defaults to `new BroadcastChannel(name)`. */
  readonly channelFactory?: (name: string) => BroadcastChannel
}

const HELLO_RETRY_MS = 1_000

const openChannel = (opts: BroadcastOptions): BroadcastChannel =>
  (opts.channelFactory ?? ((name: string) => new BroadcastChannel(name)))(channelName(opts.room))

function readFrame(data: unknown): BroadcastFrame | null {
  const parsed = BroadcastFrame.safeParse(data)
  return parsed.success ? parsed.data : null
}

/** Zero-server host transport for "virtual phones" in other tabs or windows of this browser. */
export function createBroadcastHostTransport(opts: BroadcastOptions): HostTransport {
  const channel = openChannel(opts)
  const messages = new Emitter<[string, string]>()
  const closes = new Emitter<[string]>()
  const status = new StatusCell('open')
  const post = (frame: BroadcastFrame) => channel.postMessage(frame)

  channel.onmessage = (event: MessageEvent) => {
    const frame = readFrame(event.data)
    if (!frame || frame.to !== HOST_PEER || frame.from === HOST_PEER) return
    if (frame.kind === 'hello') post({ sl: 1, kind: 'hello', from: HOST_PEER, to: frame.from })
    else if (frame.kind === 'bye') closes.emit(frame.from)
    else if (frame.data !== undefined) messages.emit(frame.from, frame.data)
  }
  // Phones left open from an earlier host tab learn that a host is listening again.
  post({ sl: 1, kind: 'hello', from: HOST_PEER, to: EVERYONE })

  return {
    id: 'bc',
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
      if (status.value === 'open') post({ sl: 1, kind: 'data', from: HOST_PEER, to: peerId, data: raw })
    },
    close() {
      if (status.value === 'closed') return
      post({ sl: 1, kind: 'bye', from: HOST_PEER, to: EVERYONE })
      channel.onmessage = null
      channel.close()
      status.set('closed')
      messages.clear()
      closes.clear()
    },
  }
}

/** Phone side of the BroadcastChannel transport. `phoneId` addresses this tab on the channel. */
export function createBroadcastPhoneTransport(opts: BroadcastOptions & { readonly phoneId: string }): PhoneTransport {
  const channel = openChannel(opts)
  const messages = new Emitter<[string]>()
  const status = new StatusCell('connecting')
  const post = (frame: BroadcastFrame) => channel.postMessage(frame)
  const hello = () => post({ sl: 1, kind: 'hello', from: opts.phoneId, to: HOST_PEER })
  const bye = () => post({ sl: 1, kind: 'bye', from: opts.phoneId, to: HOST_PEER })

  channel.onmessage = (event: MessageEvent) => {
    const frame = readFrame(event.data)
    if (!frame || frame.from !== HOST_PEER) return
    if (frame.to !== opts.phoneId && frame.to !== EVERYONE) return
    if (frame.kind === 'bye') return status.set('closed')
    status.set('open')
    if (frame.kind === 'data' && frame.data !== undefined) messages.emit(frame.data)
  }

  // The host tab may open after the phone, so keep saying hello until someone answers.
  const retry = setInterval(() => {
    if (status.value !== 'open') hello()
  }, HELLO_RETRY_MS)
  const onPageHide = () => bye()
  if (typeof window !== 'undefined') window.addEventListener('pagehide', onPageHide)
  let closed = false
  hello()

  return {
    id: 'bc',
    get status() {
      return status.value
    },
    get error() {
      return status.error
    },
    onMessage: (h) => messages.on(h),
    onStatus: (h) => status.on(h),
    send(raw) {
      post({ sl: 1, kind: 'data', from: opts.phoneId, to: HOST_PEER, data: raw })
    },
    close() {
      if (closed) return
      closed = true
      clearInterval(retry)
      if (typeof window !== 'undefined') window.removeEventListener('pagehide', onPageHide)
      bye()
      channel.onmessage = null
      channel.close()
      status.set('closed')
      messages.clear()
    },
  }
}
