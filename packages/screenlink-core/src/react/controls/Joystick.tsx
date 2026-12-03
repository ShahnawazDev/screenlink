import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { JoystickManifest } from '../../schema'
import { ui } from '../ui'
import { type ControlProps, type Vec, applyDeadzone, clamp, sameVec, unitVec, useFrameSender } from './shared'

type OrientationPermission = { requestPermission?: () => Promise<'granted' | 'denied'> }

const canTilt = () => typeof window !== 'undefined' && 'DeviceOrientationEvent' in window

/** Keyboard steering: hold arrows or WASD; two keys together steer diagonally. */
const STICK_KEYS: Readonly<Record<string, readonly [number, number]>> = {
  ArrowUp: [0, -1],
  w: [0, -1],
  ArrowDown: [0, 1],
  s: [0, 1],
  ArrowLeft: [-1, 0],
  a: [-1, 0],
  ArrowRight: [1, 0],
  d: [1, 0],
}
const stickKey = (e: KeyboardEvent) => (e.key.length === 1 ? e.key.toLowerCase() : e.key)

export function JoystickControl({ manifest, send, buzz }: ControlProps<JoystickManifest>) {
  const pad = useRef<HTMLDivElement>(null)
  const pointer = useRef<number | null>(null)
  const [knob, setKnob] = useState<Vec>({ x: 0, y: 0 })
  const [tilt, setTilt] = useState(false)
  const [held, setHeld] = useState<ReadonlySet<string>>(new Set())
  const stick = useFrameSender<Vec>((v) => send({ type: 'JOYSTICK', x: v.x, y: v.y }), sameVec)
  const deadzone = manifest.stick.deadzone

  const read = (e: PointerEvent<HTMLDivElement>) => {
    const r = pad.current?.getBoundingClientRect()
    if (!r || r.width === 0) return
    const v = unitVec((e.clientX - (r.left + r.width / 2)) / (r.width / 2), (e.clientY - (r.top + r.height / 2)) / (r.height / 2))
    setKnob(v)
    stick.queue(applyDeadzone(v, deadzone))
  }
  const release = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return
    pointer.current = null
    setKnob({ x: 0, y: 0 })
    stick.now({ x: 0, y: 0 })
  }

  const keys = useRef(new Set<string>())
  const steerFromKeys = () => {
    let x = 0
    let y = 0
    for (const k of keys.current) {
      const dir = STICK_KEYS[k]
      if (dir) {
        x += dir[0]
        y += dir[1]
      }
    }
    const v = unitVec(x, y)
    setKnob(v)
    stick.now(applyDeadzone(v, deadzone))
  }
  const onStickKey = (down: boolean) => (e: KeyboardEvent<HTMLDivElement>) => {
    const k = stickKey(e)
    if (!Object.hasOwn(STICK_KEYS, k)) return
    e.preventDefault()
    if (down) {
      if (e.repeat) return
      keys.current.add(k)
    } else {
      keys.current.delete(k)
    }
    steerFromKeys()
  }
  const onStickBlur = () => {
    if (keys.current.size === 0) return
    keys.current.clear()
    steerFromKeys()
  }

  // Tilt steering: the phone's lean becomes the stick. The forward lean is measured from where you started.
  useEffect(() => {
    if (!tilt) return
    let base: number | null = null
    const onTilt = (ev: DeviceOrientationEvent) => {
      if (ev.gamma === null || ev.beta === null) return
      base ??= ev.beta
      const v = unitVec(clamp(ev.gamma / 30, -1, 1), clamp((ev.beta - base) / 30, -1, 1))
      setKnob(v)
      stick.queue(applyDeadzone(v, deadzone))
    }
    window.addEventListener('deviceorientation', onTilt)
    return () => {
      window.removeEventListener('deviceorientation', onTilt)
      stick.now({ x: 0, y: 0 })
      setKnob({ x: 0, y: 0 })
    }
  }, [tilt, deadzone, stick])

  const toggleTilt = async () => {
    if (tilt) return setTilt(false)
    const ask = (globalThis.DeviceOrientationEvent as unknown as OrientationPermission | undefined)?.requestPermission
    if (ask && (await ask().catch(() => 'denied')) !== 'granted') return
    setTilt(true)
  }

  const press = (id: string, boost: boolean, pressed: boolean) => {
    if (pressed === held.has(id)) return
    setHeld((prev) => {
      const next = new Set(prev)
      if (pressed) next.add(id)
      else next.delete(id)
      return next
    })
    if (pressed) buzz(boost ? [25, 15, 25] : 12)
    send({ type: 'BUTTON', buttonId: id, pressed })
  }
  const keyPress = (id: string, boost: boolean, pressed: boolean) => (e: KeyboardEvent) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault()
      press(id, boost, pressed)
    }
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-end gap-6 pb-2 landscape:flex-row landscape:items-center landscape:justify-between">
      {manifest.tilt?.enabled && canTilt() && (
        <button type="button" aria-pressed={tilt} onClick={toggleTilt} className={`${ui.secondary} ${ui.focus} self-start text-sm`}>
          {tilt ? 'Tilt steering: on' : 'Tilt steering: off'}
        </button>
      )}
      <div
        ref={pad}
        role="application"
        tabIndex={0}
        aria-label="Analog stick. Drag, or hold the arrow keys, to steer."
        className={`${ui.focus} relative aspect-square w-full max-w-[min(80vw,22rem)] touch-none select-none rounded-full border-2 border-zinc-500 bg-zinc-900 shadow-inner landscape:max-w-[min(calc(100dvh_-_7rem),22rem)]`}
        onKeyDown={onStickKey(true)}
        onKeyUp={onStickKey(false)}
        onBlur={onStickBlur}
        onPointerDown={(e) => {
          if (tilt) return
          e.currentTarget.setPointerCapture(e.pointerId)
          pointer.current = e.pointerId
          buzz(8)
          read(e)
        }}
        onPointerMove={(e) => {
          if (pointer.current === e.pointerId) read(e)
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div aria-hidden className="absolute inset-[18%] rounded-full border border-dashed border-zinc-700" />
        <div
          aria-hidden
          className="absolute size-[36%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime-300 shadow-[0_0_30px_rgba(190,242,100,0.45)]"
          style={{ left: `${50 + knob.x * 32}%`, top: `${50 + knob.y * 32}%` }}
        />
      </div>
      <div className="flex w-full max-w-[22rem] gap-3 landscape:w-auto landscape:flex-col">
        {manifest.buttons.map((b) => {
          const boost = b.kind === 'boost'
          const down = held.has(b.id)
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={down}
              className={`min-h-20 flex-1 touch-none select-none rounded-3xl px-4 text-xl font-black uppercase tracking-wide ${ui.focus} ${
                boost
                  ? 'bg-amber-300 text-zinc-950 shadow-[0_0_28px_rgba(252,211,77,0.45)]'
                  : 'bg-violet-300 text-zinc-950'
              } ${down ? 'scale-95 brightness-110 motion-reduce:scale-100' : ''}`}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                press(b.id, boost, true)
              }}
              onPointerUp={() => press(b.id, boost, false)}
              onPointerCancel={() => press(b.id, boost, false)}
              onKeyDown={keyPress(b.id, boost, true)}
              onKeyUp={keyPress(b.id, boost, false)}
              onContextMenu={(e) => e.preventDefault()}
            >
              {b.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
