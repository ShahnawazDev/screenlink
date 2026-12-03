import { useEffect, useState, type ReactNode } from 'react'
import type { PhoneNotice, PhoneStatus } from '../phone/session'

/** Shared class strings, so every controller has the same high-contrast, thumb-sized controls. */
export const ui = {
  focus: 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300',
  primary:
    'min-h-14 w-full rounded-2xl bg-lime-300 px-5 text-lg font-bold text-zinc-950 shadow-[0_0_24px_rgba(190,242,100,0.35)] active:scale-[0.98] motion-reduce:transform-none disabled:bg-zinc-700 disabled:text-zinc-300 disabled:shadow-none',
  secondary:
    'min-h-12 rounded-xl border border-zinc-600 bg-zinc-800 px-4 font-semibold text-zinc-50 active:bg-zinc-700 disabled:opacity-50',
  card: 'rounded-2xl border border-zinc-700 bg-zinc-900',
} as const

export type Buzz = (pattern: number | number[]) => void

export function makeBuzz(enabled: boolean): Buzz {
  return (pattern) => {
    if (!enabled) return
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern)
    } catch {
      // some browsers refuse vibration without a recent user gesture
    }
  }
}

/** Fades a new controller in when the manifest morphs; instant under prefers-reduced-motion. */
export function MorphFrame({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div
      className={`flex min-h-0 flex-1 flex-col transition duration-200 ease-out motion-reduce:transition-none ${
        shown ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0 motion-reduce:translate-y-0 motion-reduce:opacity-100'
      }`}
    >
      {children}
    </div>
  )
}

/** The Signal Ghost banner: shown while the phone has lost the host and is dialing back. */
export function SignalGhostBanner({ status }: { status: PhoneStatus | undefined }) {
  if (status !== 'reconnecting') return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-3 border-b border-violet-400/40 bg-violet-950 px-4 py-3 text-violet-50"
    >
      <span aria-hidden className="text-2xl motion-safe:animate-bounce">
        👻
      </span>
      <p className="text-sm leading-snug">
        <strong className="font-bold">Signal Ghost.</strong> You slipped into the spirit realm. Your seat is held while we
        reconnect…
      </p>
    </div>
  )
}

const TONE: Record<PhoneNotice['tone'], string> = {
  info: 'border-sky-300/50 bg-sky-950 text-sky-50',
  success: 'border-lime-300/50 bg-lime-950 text-lime-50',
  warn: 'border-amber-300/60 bg-amber-950 text-amber-50',
  error: 'border-rose-300/60 bg-rose-950 text-rose-50',
}

export function Toasts({ notices, onDismiss }: { notices: readonly PhoneNotice[]; onDismiss?: (id: number) => void }) {
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-3 top-3 z-20 flex flex-col gap-2">
      {notices.map((n) => (
        <button
          key={n.id}
          type="button"
          onClick={() => onDismiss?.(n.id)}
          className={`pointer-events-auto rounded-xl border px-4 py-3 text-left text-sm font-medium shadow-lg ${TONE[n.tone]} ${ui.focus}`}
        >
          {n.text}
        </button>
      ))}
    </div>
  )
}
