import { useEffect, useRef } from 'react'
import { ARENA } from '../config'
import { createRenderState, drawArena } from '../game/render'
import type { Match } from './match'

/** The game canvas. One animation loop drives both the match clock and the drawing. */
export function Arena({ match }: { match: Match }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const rs = createRenderState(motion.matches)
    const onMotion = () => {
      rs.reducedMotion = motion.matches
    }
    motion.addEventListener('change', onMotion)

    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr))
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr))
    }
    const observer = new ResizeObserver(resize)
    observer.observe(canvas)
    resize()

    let raf = 0
    const loop = (now: number) => {
      match.tick(now)
      const scale = Math.min(canvas.width / ARENA.width, canvas.height / ARENA.height)
      const ox = (canvas.width - ARENA.width * scale) / 2
      const oy = (canvas.height - ARENA.height * scale) / 2
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = '#09090b'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(scale, 0, 0, scale, ox, oy)
      drawArena(ctx, match, rs, now)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      observer.disconnect()
      motion.removeEventListener('change', onMotion)
    }
  }, [match])

  return <canvas ref={ref} role="img" aria-label="The arena" className="absolute inset-0 h-full w-full" />
}
