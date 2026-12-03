import type { TransportStatus, Unsubscribe } from './types'

/** Minimal listener set. A throwing listener is logged and never stops the others. */
export class Emitter<A extends unknown[]> {
  private readonly handlers = new Set<(...args: A) => void>()

  on(handler: (...args: A) => void): Unsubscribe {
    this.handlers.add(handler)
    return () => {
      this.handlers.delete(handler)
    }
  }

  emit(...args: A): void {
    for (const handler of [...this.handlers]) {
      try {
        handler(...args)
      } catch (error) {
        console.error('[screenlink] listener failed', error)
      }
    }
  }

  clear(): void {
    this.handlers.clear()
  }
}

export class StatusCell {
  private readonly changes = new Emitter<[TransportStatus]>()
  error: string | null = null

  constructor(private current: TransportStatus) {}

  get value(): TransportStatus {
    return this.current
  }

  set(next: TransportStatus, error: string | null = null): void {
    this.error = next === 'error' ? error : null
    if (next === this.current) return
    this.current = next
    this.changes.emit(next)
  }

  on(handler: (status: TransportStatus) => void): Unsubscribe {
    return this.changes.on(handler)
  }
}
