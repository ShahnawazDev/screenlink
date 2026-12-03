import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { ControllerManifest, InputDraft } from '../../schema'
import type { Buzz } from '../ui'

export interface ControlProps<M extends ControllerManifest> {
  readonly manifest: M
  readonly send: (draft: InputDraft) => void
  readonly buzz: Buzz
}

export interface Vec {
  readonly x: number
  readonly y: number
}

const round = (n: number) => Math.round(n * 1000) / 1000
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
export const sameVec = (a: Vec, b: Vec) => a.x === b.x && a.y === b.y

/** Clamp a stick vector to the unit circle and round it, so packets stay small and in range. */
export function unitVec(x: number, y: number): Vec {
  const mag = Math.hypot(x, y)
  const k = mag > 1 ? 1 / mag : 1
  return { x: clamp(round(x * k), -1, 1), y: clamp(round(y * k), -1, 1) }
}

/** Radial deadzone: inside it the stick reads zero; outside, travel is rescaled to start from zero. */
export function applyDeadzone(v: Vec, deadzone: number): Vec {
  const mag = Math.hypot(v.x, v.y)
  if (mag <= deadzone || mag === 0) return { x: 0, y: 0 }
  const k = (mag - deadzone) / (1 - deadzone) / mag
  return unitVec(v.x * k, v.y * k)
}

/**
 * Sends at most one value per animation frame, and only when it changed.
 * `queue` coalesces; `now` sends at once (e.g. the stick snapping back to centre on release).
 */
export function useFrameSender<T>(send: (value: T) => void, same: (a: T, b: T) => boolean) {
  const sendRef = useRef(send)
  useEffect(() => {
    sendRef.current = send
  })
  const pending = useRef<T | null>(null)
  const last = useRef<T | null>(null)
  const frame = useRef(0)

  const emit = useCallback(
    (value: T) => {
      if (last.current !== null && same(last.current, value)) return
      last.current = value
      sendRef.current(value)
    },
    [same],
  )
  const flush = useCallback(() => {
    frame.current = 0
    const value = pending.current
    pending.current = null
    if (value !== null) emit(value)
  }, [emit])
  const queue = useCallback(
    (value: T) => {
      pending.current = value
      if (frame.current === 0) frame.current = requestAnimationFrame(flush)
    },
    [flush],
  )
  const now = useCallback(
    (value: T) => {
      if (frame.current !== 0) cancelAnimationFrame(frame.current)
      frame.current = 0
      pending.current = null
      emit(value)
    },
    [emit],
  )
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  /** Forget the last value, so the next one is sent even if it repeats it (a fresh touch at the same spot). */
  const reset = useCallback(() => {
    last.current = null
  }, [])
  // Stable identity, so callers can list it as an effect dependency.
  return useMemo(() => ({ queue, now, reset }), [queue, now, reset])
}
