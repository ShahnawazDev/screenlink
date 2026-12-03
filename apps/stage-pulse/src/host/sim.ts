import { type PhoneMessage, type RoomHost, spookyName } from '@screenlink/core'
import { SIM_VOTERS } from '../config'

const QUESTIONS = [
  'Does this work across different Wi-Fi networks?',
  'How do you stop someone voting twice?',
  'Can I build my own controller layout?',
  'What happens if the laptop goes to sleep?',
  'Is the laser pointer really 60 updates a second?',
  'Could this run a pub quiz?',
]

/**
 * Twenty pretend audience members. They go through `RoomHost.inject`, the same path a real phone's
 * decoded packets take, so the room applies exactly the same rules to them.
 */
export class AudienceSim {
  private readonly ids = Array.from({ length: SIM_VOTERS }, (_, i) => `sim-${String(i + 1).padStart(2, '0')}`)
  private readonly timers = new Set<ReturnType<typeof setTimeout>>()
  private heartbeat: ReturnType<typeof setInterval> | null = null
  private seq = Date.now()

  constructor(
    private readonly room: RoomHost,
    private readonly random: () => number = Math.random,
  ) {}

  start(): void {
    for (const id of this.ids) this.send(id, { type: 'JOIN', displayName: spookyName() })
    this.heartbeat = setInterval(() => {
      for (const id of this.ids) this.send(id, { type: 'HEARTBEAT' })
    }, 1_000)
  }

  stop(): void {
    if (this.heartbeat) clearInterval(this.heartbeat)
    for (const t of this.timers) clearTimeout(t)
    this.timers.clear()
    for (const id of this.ids) this.send(id, { type: 'DISCONNECT', reason: 'user' })
  }

  /** Everyone votes once; about a quarter try their luck a second time. */
  pollOpened(pollId: string, optionIds: readonly string[]): void {
    // Lean towards the first options so the bars look like a real crowd.
    const weights = optionIds.map((_, i) => 1 / (i + 1.5))
    const total = weights.reduce((a, b) => a + b, 0)
    const choose = () => {
      let r = this.random() * total
      for (let i = 0; i < optionIds.length; i++) {
        r -= weights[i]!
        if (r <= 0) return optionIds[i]!
      }
      return optionIds.at(-1)!
    }
    for (const id of this.ids) {
      const first = 400 + this.random() * 5_600
      this.later(first, () => this.input(id, { type: 'POLL_VOTE', pollId, optionId: choose() }))
      if (this.random() < 0.25) this.later(first + 1_000 + this.random() * 2_500, () => this.input(id, { type: 'POLL_VOTE', pollId, optionId: choose() }))
    }
  }

  /** A few voters ask questions, and everyone upvotes now and then, sometimes twice. */
  qaOpened(): void {
    const askers = this.ids.filter(() => this.random() < 0.3).slice(0, QUESTIONS.length)
    askers.forEach((id, i) => this.later(800 + i * 1_800 + this.random() * 1_200, () => this.input(id, { type: 'QA_SUBMIT', text: QUESTIONS[i]! })))
    for (const id of this.ids) {
      for (let n = 0; n < 2; n++) {
        this.later(3_000 + this.random() * 15_000, () => {
          const qs = this.room.state.questions
          const q = qs[Math.floor(this.random() * qs.length)]
          if (q) this.input(id, { type: 'QA_UPVOTE', questionId: q.id })
        })
      }
    }
  }

  private later(ms: number, fn: () => void): void {
    const t = setTimeout(() => {
      this.timers.delete(t)
      fn()
    }, ms)
    this.timers.add(t)
  }

  private input(id: string, body: Record<string, unknown>): void {
    this.send(id, { ...body, seq: ++this.seq })
  }

  private send(id: string, body: Record<string, unknown>): void {
    this.room.inject({ v: 1, ts: Math.floor(Date.now()), playerId: id, ...body } as PhoneMessage)
  }
}
