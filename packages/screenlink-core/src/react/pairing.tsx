import { useState, type ReactNode } from 'react'
import type { TransportInfo } from '../room/host'
import { generateRoomCode, normalizeRoomCode } from '../transport/links'
import { QrCode } from './QrCode'

/** A room code for this host tab. Kept in sessionStorage so a reload reuses it and phones find their way back. */
export function useRoomCode(app: string): string {
  const [code] = useState(() => {
    const key = `screenlink:${app}:room`
    try {
      const saved = normalizeRoomCode(sessionStorage.getItem(key) ?? '')
      if (saved) return saved
      const fresh = generateRoomCode()
      sessionStorage.setItem(key, fresh)
      return fresh
    } catch {
      return generateRoomCode()
    }
  })
  return code
}

/** Where phones should load the app: `explicit` (e.g. VITE_PUBLIC_URL) when set, else this page's own address. */
export function joinBaseUrl(explicit?: string): string {
  if (explicit) return explicit
  return `${window.location.origin}${window.location.pathname}`
}

/** True for addresses a phone on the network cannot reach. */
export function isLocalUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url)
    return hostname === 'localhost' || hostname === '[::1]' || hostname.startsWith('127.') || hostname.endsWith('.localhost')
  } catch {
    return false
  }
}

/** Opens a phone-sized window (a "virtual phone"). Falls back to a tab when popups are blocked. */
export function openPhoneWindow(url: string, name: string): void {
  const win = window.open(url, name, 'popup=yes,width=420,height=860')
  if (!win) window.open(url, '_blank', 'noopener')
}

export interface PairingCardProps {
  readonly room: string
  readonly joinUrl: string
  readonly children?: ReactNode
}

/** QR code, room code and join link, plus a warning when phones could not reach this address. */
export function PairingCard({ room, joinUrl, children }: PairingCardProps) {
  const local = isLocalUrl(joinUrl)
  return (
    <section aria-label="Join from your phone" className="flex flex-col gap-4 rounded-3xl border border-zinc-700 bg-zinc-900/95 p-5 shadow-2xl">
      <div className="flex flex-wrap items-center gap-5">
        <div className="rounded-2xl bg-white p-2">
          <QrCode value={joinUrl} size={168} label={`QR code to join room ${room}`} />
        </div>
        <div className="flex flex-col gap-1">
          <p className="text-sm font-semibold uppercase tracking-widest text-zinc-300">Room code</p>
          <p className="font-mono text-5xl font-black tracking-[0.2em] text-lime-300">{room}</p>
          <p className="max-w-56 break-all text-xs text-zinc-300">{joinUrl}</p>
        </div>
      </div>
      {local && (
        <p role="note" className="rounded-xl border border-amber-300/60 bg-amber-950 px-3 py-2 text-sm text-amber-50">
          Phones can't reach <strong>localhost</strong>. Open this page from your network address instead (the dev server
          prints it, e.g. <code>http://192.168.x.x</code>), or set <code>VITE_PUBLIC_URL</code>. Virtual phones work right here
          either way.
        </p>
      )}
      {children}
    </section>
  )
}

/** Signal Ghost status for the host's own pairing link: can real phones reach this room right now? */
export function PairingStatus({ transports, className = '' }: { transports: readonly TransportInfo[]; className?: string }) {
  const rtc = transports.find((t) => t.id === 'rtc')
  const [label, dot] =
    rtc === undefined
      ? ['Phones: virtual only', 'bg-zinc-400']
      : rtc.status === 'open'
        ? ['Phones: ready to pair', 'bg-lime-300']
        : rtc.status === 'error'
          ? ['Phones: pairing offline · virtual phones still work', 'bg-rose-300']
          : ['Phones: reaching the pairing server…', 'bg-sky-300']
  return (
    <p
      role="status"
      title={rtc?.error ?? undefined}
      className={`rounded-full bg-zinc-900/90 px-3 py-1 text-xs font-semibold text-zinc-200 ${className}`}
    >
      <span aria-hidden className={`mr-1.5 inline-block size-2 rounded-full ${dot}`} />
      {label}
      {rtc?.status === 'error' && rtc.error && <span className="sr-only">: {rtc.error}</span>}
    </p>
  )
}
