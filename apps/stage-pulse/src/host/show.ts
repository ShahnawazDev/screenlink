import { type ControllerManifest, type RoomEffect, type RoomHost, ballotResults, topQuestions } from '@screenlink/core'
import { AUDIENCE, FALLBACK_POLL, LASER_IDLE_MS, PHANTOM_LINE, PRESENTER } from '../config'
import type { PollSpec, Slide } from '../deck/parse'
import { AudienceSim } from './sim'

/** The laser position, outside React: it changes up to 60 times a second. */
export class LaserStore {
  x = 0.5
  y = 0.5
  private active = false
  private at = 0

  set(x: number, y: number, active: boolean): void {
    this.x = x
    this.y = y
    this.active = active
    this.at = performance.now()
  }

  visible(now: number): boolean {
    return this.active && now - this.at < LASER_IDLE_MS
  }
}

export interface PollView {
  readonly id: string
  readonly question: string
  readonly open: boolean
  readonly total: number
  readonly options: readonly { id: string; label: string; votes: number; share: number }[]
}

export interface ShowToast {
  readonly id: number
  readonly text: string
  readonly tone: 'info' | 'ghost' | 'warn'
}

export interface ShowHud {
  readonly slideIndex: number
  readonly slideCount: number
  readonly slide: Slide
  readonly poll: PollView | null
  readonly qaOpen: boolean
  readonly questions: readonly { id: string; text: string; votes: number }[]
  readonly audience: number
  readonly presenters: number
  readonly phantomBlocked: number
  readonly simulating: boolean
  readonly toasts: readonly ShowToast[]
}

interface OpenPoll {
  readonly id: string
  readonly spec: PollSpec
  open: boolean
}

const optionId = (i: number) => `o${i + 1}`
const PHANTOM_TOAST_GAP_MS = 2_000

/** One presentation: slides, the laser, polls and Q&A, and what every phone should show. */
export class Show {
  readonly laser = new LaserStore()
  private index = 0
  private poll: OpenPoll | null = null
  private pollCount = 0
  private qaOpen = false
  private qaCount = 0
  private phantom = 0
  private lastPhantomToast = Number.NEGATIVE_INFINITY
  private sim: AudienceSim | null = null
  private toasts: ShowToast[] = []
  private toastCount = 0
  private hud: ShowHud
  private refreshTimer: ReturnType<typeof setTimeout> | null = null
  /** Presenter seats seen so far; a 'left' effect arrives after the seat is gone. */
  private readonly wasPresenter = new Set<string>()
  private readonly listeners = new Set<() => void>()
  private readonly unsubscribe: () => void

  constructor(
    private readonly room: RoomHost,
    private slides: readonly Slide[],
  ) {
    this.unsubscribe = room.onEffect((e) => this.onEffect(e))
    this.hud = this.buildHud()
    this.sendManifests()
  }

  dispose(): void {
    this.sim?.stop()
    this.unsubscribe()
    if (this.refreshTimer) clearTimeout(this.refreshTimer)
    this.listeners.clear()
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getHud = (): ShowHud => this.hud

  setDeck(slides: readonly Slide[]): void {
    if (slides === this.slides) return
    this.slides = slides
    this.index = Math.min(this.index, slides.length - 1)
    this.closePoll()
    this.poll = null
    this.changed()
  }

  go(index: number): void {
    const next = Math.max(0, Math.min(this.slides.length - 1, index))
    if (next === this.index) return
    this.index = next
    if (this.poll && !this.poll.open) this.poll = null // results stay up until the slide changes
    this.changed()
  }

  next = (): void => this.go(this.index + 1)
  prev = (): void => this.go(this.index - 1)

  togglePoll = (): void => (this.poll?.open ? this.closePoll() : this.launchPoll())

  launchPoll(): void {
    if (this.poll?.open) return
    const spec = this.slides[this.index]?.poll ?? this.slides.slice(this.index + 1).find((s) => s.poll)?.poll ?? FALLBACK_POLL
    this.poll = { id: `poll-${++this.pollCount}`, spec, open: true }
    this.changed()
    this.sim?.pollOpened(this.poll.id, spec.options.map((_, i) => optionId(i)))
  }

  closePoll(): void {
    if (!this.poll?.open) return
    this.poll.open = false
    this.room.lockBallot(this.poll.id, true)
    this.changed()
  }

  dismissResults = (): void => {
    if (this.poll && !this.poll.open) {
      this.poll = null
      this.changed()
    }
  }

  toggleQa = (): void => {
    this.qaOpen = !this.qaOpen
    if (this.qaOpen) {
      this.qaCount += 1
      // The presenter asked for Q&A: old poll results make way for the question board.
      if (this.poll && !this.poll.open) this.poll = null
    }
    this.changed()
    if (this.qaOpen) this.sim?.qaOpened()
  }

  setSimulation(on: boolean): void {
    if (on === (this.sim !== null)) return
    if (on) {
      this.sim = new AudienceSim(this.room)
      this.sim.start()
      if (this.poll?.open) this.sim.pollOpened(this.poll.id, this.poll.spec.options.map((_, i) => optionId(i)))
      if (this.qaOpen) this.sim.qaOpened()
    } else {
      this.sim?.stop()
      this.sim = null
    }
    this.refreshNow()
  }

  // ------------------------------------------------------------------ room effects

  private onEffect(effect: RoomEffect): void {
    switch (effect.type) {
      case 'input': {
        const seat = this.room.state.seats.find((s) => s.id === effect.playerId)
        const e = effect.event
        if (seat?.role === PRESENTER) {
          // Only the presenter drives the deck; audience phones have no such controls, and forged packets are ignored.
          if (e.type === 'SLIDE_NAV') return e.direction === 'next' ? this.next() : this.prev()
          if (e.type === 'LASER_MOVE') return this.laser.set(e.x, e.y, e.active ?? true)
          if (e.type === 'BUTTON' && e.pressed) {
            if (e.buttonId === 'launch-poll') return this.launchPoll()
            if (e.buttonId === 'close-poll') return this.closePoll()
            if (e.buttonId === 'open-qa' || e.buttonId === 'close-qa') {
              if ((e.buttonId === 'open-qa') !== this.qaOpen) this.toggleQa()
              return
            }
          }
        }
        if (e.type === 'POLL_VOTE' || e.type === 'QA_SUBMIT' || e.type === 'QA_UPVOTE') this.scheduleRefresh()
        return
      }
      case 'rejected':
        if (effect.reason === 'role-denied') {
          this.toast('A would-be presenter was turned away and seated in the audience.', 'warn')
          return
        }
        if (effect.reason === 'duplicate-vote') {
          this.phantom += 1
          const now = performance.now()
          if (now - this.lastPhantomToast > PHANTOM_TOAST_GAP_MS) {
            this.lastPhantomToast = now
            this.toast(PHANTOM_LINE, 'warn')
          }
          this.scheduleRefresh()
        }
        return
      case 'joined':
      case 'ghosted':
      case 'left': {
        const seat = this.room.state.seats.find((s) => s.id === effect.playerId)
        if (seat?.role === PRESENTER || (effect.type === 'left' && this.wasPresenter.has(effect.playerId))) {
          if (effect.type === 'joined') {
            this.wasPresenter.add(effect.playerId)
            this.toast(effect.rejoined ? 'The presenter is back from the spirit realm.' : 'Presenter phone connected. The laser is live.', 'info')
          } else if (effect.type === 'ghosted') {
            this.toast('The presenter crossed into the spirit realm—holding their seat for 30s', 'ghost')
          } else {
            this.wasPresenter.delete(effect.playerId)
          }
        }
        this.scheduleRefresh()
        return
      }
      default:
        return
    }
  }

  // ------------------------------------------------------------------ manifests

  private presenterManifest(): ControllerManifest {
    return {
      mode: 'laser-pad',
      manifestId: 'presenter',
      revision: 0,
      slideIndex: this.index,
      slideCount: this.slides.length,
      showPrevNext: true,
      haptics: { pulseMs: 25 },
      actions: [
        this.poll?.open ? { id: 'close-poll', label: 'Close Poll' } : { id: 'launch-poll', label: 'Launch Poll' },
        this.qaOpen ? { id: 'close-qa', label: 'Close Q&A' } : { id: 'open-qa', label: 'Open Q&A' },
      ],
    }
  }

  private audienceManifest(): ControllerManifest {
    const poll = this.poll
    if (poll?.open) {
      return {
        mode: 'poll',
        manifestId: poll.id,
        revision: 0,
        pollId: poll.id,
        question: poll.spec.question,
        options: poll.spec.options.map((label, i) => ({ id: optionId(i), label })),
        locked: false,
      }
    }
    if (this.qaOpen) {
      return {
        mode: 'qa',
        manifestId: `qa-${this.qaCount}`,
        revision: 0,
        sessionId: `qa-${this.qaCount}`,
        prompt: 'Ask the speaker anything',
        canSubmit: true,
        questions: [],
      }
    }
    const slide = this.slides[this.index]
    return {
      mode: 'follow',
      manifestId: 'follow',
      revision: 0,
      slideIndex: this.index,
      slideCount: this.slides.length,
      title: slide?.title ?? '',
    }
  }

  private sendManifests(): void {
    this.room.morph(PRESENTER, this.presenterManifest())
    this.room.morph(AUDIENCE, this.audienceManifest())
  }

  // ------------------------------------------------------------------ HUD

  private changed(): void {
    this.sendManifests()
    this.refreshNow()
  }

  private toast(text: string, tone: ShowToast['tone']): void {
    const t = { id: ++this.toastCount, text, tone }
    this.toasts = [...this.toasts, t].slice(-3)
    setTimeout(() => {
      this.toasts = this.toasts.filter((x) => x.id !== t.id)
      this.refreshNow()
    }, 4_500)
    this.scheduleRefresh()
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer) return
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null
      this.refreshNow()
    }, 100)
  }

  private refreshNow(): void {
    this.hud = this.buildHud()
    for (const l of this.listeners) l()
  }

  private buildHud(): ShowHud {
    const state = this.room.state
    const slide = this.slides[this.index] ?? this.slides[0]!
    let poll: PollView | null = null
    if (this.poll) {
      const ballot = state.ballots[this.poll.id]
      const results = ballot ? ballotResults(ballot) : { total: 0, options: [] }
      poll = {
        id: this.poll.id,
        question: this.poll.spec.question,
        open: this.poll.open,
        total: results.total,
        options: this.poll.spec.options.map((label, i) => {
          const r = results.options.find((o) => o.id === optionId(i))
          return { id: optionId(i), label, votes: r?.votes ?? 0, share: r?.share ?? 0 }
        }),
      }
    }
    return {
      slideIndex: this.index,
      slideCount: this.slides.length,
      slide,
      poll,
      qaOpen: this.qaOpen,
      questions: topQuestions(state.questions, 6).map((q) => ({ id: q.id, text: q.text, votes: q.upvoters.length })),
      audience: state.seats.filter((s) => s.role === AUDIENCE && s.status === 'active').length,
      presenters: state.seats.filter((s) => s.role === PRESENTER && s.status === 'active').length,
      phantomBlocked: this.phantom,
      simulating: this.sim !== null,
      toasts: this.toasts,
    }
  }
}
