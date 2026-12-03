import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { LaserPadManifest } from '../../schema'
import { ui } from '../ui'
import { type ControlProps, type Vec, clamp, sameVec, useFrameSender } from './shared'

const round = (n: number) => Math.round(n * 1000) / 1000

const NUDGE: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
}

/** Presenter remote: the pad steers a laser dot on the big screen; buttons change slides and launch polls. */
export function LaserPadControl({ manifest, send, buzz }: ControlProps<LaserPadManifest>) {
  const pad = useRef<HTMLDivElement>(null)
  const pointer = useRef<number | null>(null)
  const [dot, setDot] = useState<Vec | null>(null)
  const laser = useFrameSender<Vec>((p) => send({ type: 'LASER_MOVE', x: p.x, y: p.y }), sameVec)
  const pulse = manifest.haptics.pulseMs

  // Haptic pulse whenever the slide actually changes (not on first render).
  const lastSlide = useRef(manifest.slideIndex)
  useEffect(() => {
    if (manifest.slideIndex !== lastSlide.current && pulse > 0) buzz(pulse)
    lastSlide.current = manifest.slideIndex
  }, [manifest.slideIndex, pulse, buzz])

  const read = (e: PointerEvent<HTMLDivElement>): Vec | null => {
    const r = pad.current?.getBoundingClientRect()
    if (!r || r.width === 0 || r.height === 0) return null
    const p = { x: clamp(round((e.clientX - r.left) / r.width), 0, 1), y: clamp(round((e.clientY - r.top) / r.height), 0, 1) }
    setDot(p)
    laser.queue(p)
    return p
  }
  /** Hide the big-screen dot. The next touch is sent even at the same spot. */
  const lower = (p: Vec) => {
    laser.now(p)
    send({ type: 'LASER_MOVE', x: p.x, y: p.y, active: false })
    laser.reset()
    setDot(null)
  }
  const lift = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return
    pointer.current = null
    lower(read(e) ?? dot ?? { x: 0.5, y: 0.5 })
  }
  // Keyboard pointing: arrows move the dot (Shift for big steps), Escape or leaving the pad hides it.
  const onPadKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = NUDGE[e.key]
    if (dir) {
      e.preventDefault()
      const step = e.shiftKey ? 0.15 : 0.04
      const from = dot ?? { x: 0.5, y: 0.5 }
      const p = { x: clamp(round(from.x + dir[0] * step), 0, 1), y: clamp(round(from.y + dir[1] * step), 0, 1) }
      setDot(p)
      laser.now(p)
    } else if (e.key === 'Escape' && dot) {
      e.preventDefault()
      lower(dot)
    }
  }
  const nav = (direction: 'prev' | 'next') => {
    buzz(pulse > 0 ? pulse : 12)
    send({ type: 'SLIDE_NAV', direction })
  }

  return (
    <div className="flex flex-1 flex-col gap-3">
      <p className="text-center text-sm font-semibold text-zinc-300">
        Slide {manifest.slideIndex + 1} of {manifest.slideCount}
      </p>
      <div
        ref={pad}
        role="application"
        tabIndex={0}
        aria-label="Laser pad. Drag, or use the arrow keys, to point at the big screen. Escape hides the dot."
        className={`${ui.focus} relative min-h-[40dvh] flex-1 touch-none select-none overflow-hidden rounded-3xl border-2 border-rose-400 bg-zinc-900`}
        onKeyDown={onPadKey}
        onBlur={() => {
          if (dot && pointer.current === null) lower(dot)
        }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          pointer.current = e.pointerId
          read(e)
        }}
        onPointerMove={(e) => {
          if (pointer.current === e.pointerId) read(e)
        }}
        onPointerUp={lift}
        onPointerCancel={lift}
      >
        {dot ? (
          <div
            aria-hidden
            className="absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 shadow-[0_0_24px_8px_rgba(239,68,68,0.7)]"
            style={{ left: `${dot.x * 100}%`, top: `${dot.y * 100}%` }}
          />
        ) : (
          <p className="pointer-events-none absolute inset-0 grid place-items-center px-6 text-center text-zinc-300">
            Drag here to point at the big screen
          </p>
        )}
      </div>
      {manifest.actions && manifest.actions.length > 0 && (
        <div className="flex gap-2">
          {manifest.actions.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`${ui.secondary} ${ui.focus} flex-1 border-fuchsia-300/60 text-fuchsia-50`}
              onClick={() => {
                buzz([15, 30, 15])
                send({ type: 'BUTTON', buttonId: a.id, pressed: true })
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      {manifest.showPrevNext && (
        <div className="flex gap-3">
          <button
            type="button"
            className={`${ui.secondary} ${ui.focus} min-h-16 flex-1 text-lg`}
            disabled={manifest.slideIndex === 0}
            onClick={() => nav('prev')}
          >
            ← Prev
          </button>
          <button
            type="button"
            className={`${ui.primary} ${ui.focus} min-h-16 flex-[2]`}
            disabled={manifest.slideIndex >= manifest.slideCount - 1}
            onClick={() => nav('next')}
          >
            Next →
          </button>
        </div>
      )}
    </div>
  )
}
