import { buildPhoneUrl, peerServerFromEnv, randomToken } from '@screenlink/core'
import { PairingCard, PairingStatus, QrCode, joinBaseUrl, openPhoneWindow, ui, useRoomCode, useRoomHost } from '@screenlink/core/react'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { APP_SLUG, AUDIENCE, DECK_STORAGE_KEY, MAX_SEATS, PRESENTER, SIM_VOTERS } from '../config'
import defaultDeck from '../deck/default-deck.md?raw'
import { parseDeck } from '../deck/parse'
import { SlideView } from '../deck/SlideView'
import { type LaserStore, type PollView, Show, type ShowHud } from './show'

const noopSubscribe = () => () => {}
const peerServer = peerServerFromEnv(import.meta.env)
const BAR_COLORS = ['#bef264', '#c4b5fd', '#fdba74', '#67e8f9', '#fda4af', '#fde047']

/** The presenter key lives for this tab, like the room code, so a host reload does not lock the presenter out. */
function usePresenterKey(): string {
  const [key] = useState(() => {
    const storageKey = `screenlink:${APP_SLUG}:presenter-key`
    try {
      const saved = sessionStorage.getItem(storageKey)
      if (saved && /^[0-9a-f]{24}$/.test(saved)) return saved
      const fresh = randomToken()
      sessionStorage.setItem(storageKey, fresh)
      return fresh
    } catch {
      return randomToken()
    }
  })
  return key
}

function loadDeck(): string {
  try {
    return localStorage.getItem(DECK_STORAGE_KEY) ?? defaultDeck
  } catch {
    return defaultDeck
  }
}

export function HostApp() {
  const room = useRoomCode(APP_SLUG)
  const key = usePresenterKey()
  const { host, snapshot } = useRoomHost({
    app: APP_SLUG,
    room,
    config: { maxSeats: MAX_SEATS, defaultRole: AUDIENCE, roles: { [PRESENTER]: { max: 2, key } } },
    webrtc: peerServer,
  })

  const [deckMd, setDeckMd] = useState(loadDeck)
  const slides = useMemo(() => parseDeck(deckMd), [deckMd])
  const slidesRef = useRef(slides)
  useEffect(() => {
    slidesRef.current = slides
  }, [slides])

  const [show, setShow] = useState<Show | null>(null)
  useEffect(() => {
    if (!host) return
    const s = new Show(host, slidesRef.current)
    setShow(s)
    return () => {
      s.dispose()
      setShow(null)
    }
  }, [host])
  useEffect(() => {
    show?.setDeck(slides)
  }, [show, slides])
  const hud = useSyncExternalStore(show?.subscribe ?? noopSubscribe, () => show?.getHud() ?? null)

  useEffect(() => {
    if (!show) return
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('dialog, input, textarea, select, [contenteditable="true"]')) return
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
        case 'PageDown':
          show.next()
          break
        case ' ':
          if (el?.closest('button, a, summary')) return // let Space press the focused control
          show.next()
          break
        case 'ArrowLeft':
        case 'ArrowUp':
        case 'PageUp':
          show.prev()
          break
        case 'Home':
          show.go(0)
          break
        case 'End':
          show.go(Number.MAX_SAFE_INTEGER)
          break
        case 'p':
        case 'P':
          show.togglePoll()
          break
        case 'q':
        case 'Q':
          show.toggleQa()
          break
        case 'Escape':
          show.dismissResults()
          break
        default:
          return
      }
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [show])

  const publicBase = joinBaseUrl(import.meta.env.VITE_PUBLIC_URL)
  const audienceUrl = useMemo(() => buildPhoneUrl(publicBase, { room, transport: 'rtc' }), [publicBase, room])
  const presenterUrl = useMemo(
    () => buildPhoneUrl(publicBase, { room, transport: 'rtc', role: PRESENTER, key }),
    [publicBase, room, key],
  )
  const audienceWindows = useRef(0)
  const openPresenter = () =>
    openPhoneWindow(buildPhoneUrl(window.location.href, { room, transport: 'bc', role: PRESENTER, key }), `${APP_SLUG}-presenter`)
  const openAudience = () => {
    audienceWindows.current += 1
    openPhoneWindow(buildPhoneUrl(window.location.href, { room, transport: 'bc' }), `${APP_SLUG}-audience-${audienceWindows.current}`)
  }

  const [editing, setEditing] = useState(false)
  const applyDeck = (md: string) => {
    try {
      localStorage.setItem(DECK_STORAGE_KEY, md)
    } catch {
      // storage full or blocked: the deck still works until reload
    }
    setDeckMd(md)
    setEditing(false)
  }
  const resetDeck = () => {
    try {
      localStorage.removeItem(DECK_STORAGE_KEY)
    } catch {
      // nothing stored
    }
    setDeckMd(defaultDeck)
    setEditing(false)
  }

  if (!show || !hud) {
    return <div className="grid h-dvh place-items-center bg-zinc-950 text-zinc-300">Summoning the stage…</div>
  }

  // One unmistakable primary action: a presenter phone first; then the poll while one waits on this slide
  // or is running; otherwise the next slide, and Q&A at the end.
  const last = hud.slideIndex >= hud.slideCount - 1
  const primary =
    hud.presenters === 0 ? 'presenter' : hud.poll?.open || (hud.slide.poll && !hud.poll) ? 'poll' : last ? 'qa' : 'next'

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-zinc-950 text-zinc-50">
      <main className="relative flex min-w-0 flex-1 items-center justify-center p-6">
        <div className="@container relative aspect-video w-full" style={{ maxWidth: 'calc((100dvh - 3rem) * 16 / 9)' }}>
          <div className="absolute inset-0 overflow-hidden rounded-[1.5cqw] border border-zinc-800 bg-zinc-900 p-[5cqw] shadow-2xl">
            <SlideView slide={hud.slide} />
          </div>
          {hud.poll ? (
            <PollResults poll={hud.poll} phantom={hud.phantomBlocked} />
          ) : hud.qaOpen ? (
            <QaBoard questions={hud.questions} />
          ) : null}
          <LaserDot laser={show.laser} />
          <p aria-live="polite" className="absolute bottom-[1.6cqw] right-[2.4cqw] text-[1.3cqw] font-semibold tabular-nums text-zinc-300">
            {hud.slideIndex + 1} / {hud.slideCount}
          </p>
        </div>
        <Toasts toasts={hud.toasts} />
      </main>

      <aside aria-label="Presenter controls" className="flex w-[24rem] shrink-0 flex-col gap-4 overflow-y-auto border-l border-zinc-800 p-5">
        <h1 className="text-2xl font-black tracking-tight">
          Stage <span className="text-lime-300">Pulse</span>
        </h1>
        <PairingCard room={room} joinUrl={audienceUrl}>
          <div className="flex flex-col gap-2">
            <button type="button" onClick={openPresenter} className={`${primary === 'presenter' ? ui.primary : ui.secondary} ${ui.focus}`}>
              Open Presenter Phone
            </button>
            <button type="button" onClick={openAudience} className={`${ui.secondary} ${ui.focus}`}>
              Open Audience Phone
            </button>
            <SimSwitch on={hud.simulating} onToggle={() => show.setSimulation(!hud.simulating)} />
          </div>
        </PairingCard>

        <Stats hud={hud} />

        <section aria-label="Show controls" className="flex flex-col gap-2">
          <div className="flex gap-2">
            <button type="button" onClick={show.prev} disabled={hud.slideIndex === 0} className={`${ui.secondary} ${ui.focus} flex-1`}>
              ← Prev
            </button>
            <button
              type="button"
              onClick={show.next}
              disabled={last}
              className={`${primary === 'next' ? ui.primary : ui.secondary} ${ui.focus} flex-1`}
            >
              Next →
            </button>
          </div>
          <button type="button" onClick={show.togglePoll} className={`${primary === 'poll' ? ui.primary : ui.secondary} ${ui.focus}`}>
            {hud.poll?.open ? 'Close Poll' : 'Launch Poll'} <Kbd>P</Kbd>
          </button>
          <button type="button" onClick={show.toggleQa} className={`${primary === 'qa' ? ui.primary : ui.secondary} ${ui.focus}`}>
            {hud.qaOpen ? 'Close Q&A' : 'Open Q&A'} <Kbd>Q</Kbd>
          </button>
          {hud.poll && !hud.poll.open && (
            <button type="button" onClick={show.dismissResults} className={`${ui.secondary} ${ui.focus}`}>
              Hide results <Kbd>Esc</Kbd>
            </button>
          )}
          <button type="button" onClick={() => setEditing(true)} className={`${ui.secondary} ${ui.focus}`}>
            Edit deck
          </button>
        </section>

        <details className={`${ui.card} p-3 text-sm`}>
          <summary className={`${ui.focus} cursor-pointer font-semibold`}>Pair your own phone as presenter</summary>
          <p className="my-2 text-zinc-300">Keep this code off the projector: anyone who scans it can drive your slides.</p>
          <div className="mx-auto w-fit rounded-2xl bg-white p-2">
            <QrCode value={presenterUrl} size={160} label="Presenter QR code" />
          </div>
        </details>

        <p className="text-xs text-zinc-300">← → or Space: slides · P: poll · Q: Q&A · Esc: hide results</p>
        <PairingStatus transports={snapshot?.transports ?? []} className="self-start" />
      </aside>

      {editing && <DeckEditor initial={deckMd} onCancel={() => setEditing(false)} onApply={applyDeck} onReset={resetDeck} />}
    </div>
  )
}

function Kbd({ children }: { children: string }) {
  return <kbd className="ml-2 rounded border border-zinc-500 px-1.5 text-xs font-semibold opacity-80">{children}</kbd>
}

function SimSwitch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onToggle}
      className={`${ui.focus} flex min-h-12 items-center justify-between gap-3 rounded-xl border border-zinc-600 bg-zinc-800 px-4 text-left font-semibold`}
    >
      <span>Simulate {SIM_VOTERS} Audience Voters</span>
      <span aria-hidden className={`relative h-6 w-11 shrink-0 rounded-full transition-colors motion-reduce:transition-none ${on ? 'bg-lime-300' : 'bg-zinc-500'}`}>
        <span className={`absolute top-0.5 size-5 rounded-full bg-zinc-950 transition-[left] motion-reduce:transition-none ${on ? 'left-5.5' : 'left-0.5'}`} />
      </span>
    </button>
  )
}

function Stats({ hud }: { hud: ShowHud }) {
  const cell = `${ui.card} flex flex-col items-center gap-0.5 p-2`
  return (
    <dl className="grid grid-cols-3 gap-2 text-center">
      <div className={cell}>
        <dt className="text-xs text-zinc-300">Audience</dt>
        <dd className="text-2xl font-black tabular-nums">{hud.audience}</dd>
      </div>
      <div className={cell}>
        <dt className="text-xs text-zinc-300">Presenter</dt>
        <dd className="text-lg font-bold">{hud.presenters > 0 ? '🎤 live' : '—'}</dd>
      </div>
      <div className={cell}>
        <dt className="text-xs text-zinc-300">Phantoms blocked</dt>
        <dd className="text-2xl font-black tabular-nums">{hud.phantomBlocked}</dd>
      </div>
    </dl>
  )
}

/** The big-screen laser dot. Positioned from an animation frame, so laser moves never re-render React. */
function LaserDot({ laser }: { laser: LaserStore }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let raf = 0
    const loop = () => {
      const el = ref.current
      if (el) {
        el.style.opacity = laser.visible(performance.now()) ? '1' : '0'
        el.style.left = `${laser.x * 100}%`
        el.style.top = `${laser.y * 100}%`
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [laser])
  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute z-10 size-[2.2cqw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-500 opacity-0 shadow-[0_0_2cqw_0.8cqw_rgba(239,68,68,0.8)] transition-opacity duration-150 motion-reduce:transition-none"
    />
  )
}

function PollResults({ poll, phantom }: { poll: PollView; phantom: number }) {
  return (
    <section
      aria-label="Poll results"
      className="absolute inset-[3cqw] flex flex-col gap-[1.4cqw] rounded-[1.5cqw] border border-fuchsia-300/40 bg-zinc-950 p-[3cqw]"
    >
      <p className="text-[1.4cqw] font-semibold uppercase tracking-widest text-fuchsia-200">
        {poll.open ? 'Live poll · vote on your phone' : 'Final results'}
      </p>
      <h2 className="text-[3.2cqw] font-black leading-tight">{poll.question}</h2>
      <ul className="flex flex-1 flex-col justify-center gap-[1.2cqw]">
        {poll.options.map((o, i) => (
          <li key={o.id} className="flex flex-col gap-[0.4cqw]">
            <div className="flex items-baseline justify-between gap-4 text-[2cqw]">
              <span className="font-semibold">{o.label}</span>
              <span className="font-bold tabular-nums">
                {Math.round(o.share * 100)}% · {o.votes}
              </span>
            </div>
            <div className="h-[2.4cqw] overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
                style={{ width: `${o.share * 100}%`, backgroundColor: BAR_COLORS[i % BAR_COLORS.length] }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p className="text-[1.6cqw] text-zinc-300" aria-live="polite">
        {poll.total} {poll.total === 1 ? 'vote' : 'votes'}
        {phantom > 0 && ` · 👻 ${phantom} phantom ${phantom === 1 ? 'vote' : 'votes'} blocked`}
      </p>
    </section>
  )
}

function QaBoard({ questions }: { questions: ShowHud['questions'] }) {
  return (
    <section
      aria-label="Audience questions"
      className="absolute inset-[3cqw] flex flex-col gap-[1.2cqw] overflow-hidden rounded-[1.5cqw] border border-sky-300/40 bg-zinc-950 p-[3cqw]"
    >
      <p className="text-[1.4cqw] font-semibold uppercase tracking-widest text-sky-200">Live Q&A · ask and upvote on your phone</p>
      {questions.length === 0 ? (
        <p className="text-[2.4cqw] text-zinc-300">No questions yet. The silence is getting spooky.</p>
      ) : (
        <ol className="flex flex-col gap-[1cqw]">
          {questions.map((q) => (
            <li key={q.id} className="flex items-center gap-[1.5cqw] rounded-[1cqw] bg-zinc-900 p-[1.2cqw]">
              <span className="min-w-[5cqw] text-center text-[2.2cqw] font-black tabular-nums text-sky-200">▲ {q.votes}</span>
              <span className="line-clamp-2 text-[2cqw] leading-snug break-words">{q.text}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

const TOAST_TONES: Record<ShowHud['toasts'][number]['tone'], string> = {
  info: 'border-zinc-600 bg-zinc-900 text-zinc-50',
  ghost: 'border-violet-300/60 bg-violet-950 text-violet-50',
  warn: 'border-amber-300/60 bg-amber-950 text-amber-50',
}

function Toasts({ toasts }: { toasts: ShowHud['toasts'] }) {
  return (
    <div aria-live="polite" role="status" className="pointer-events-none absolute bottom-6 left-6 z-20 flex max-w-md flex-col gap-2">
      {toasts.map((t) => (
        <p key={t.id} className={`rounded-xl border px-4 py-2 text-sm font-medium shadow-lg ${TOAST_TONES[t.tone]}`}>
          {t.tone === 'ghost' ? '👻 ' : ''}
          {t.text}
        </p>
      ))}
    </div>
  )
}

function DeckEditor(props: { initial: string; onCancel: () => void; onApply: (md: string) => void; onReset: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [text, setText] = useState(props.initial)
  const count = useMemo(() => parseDeck(text).length, [text])
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      onClose={props.onCancel}
      aria-labelledby="deck-editor-title"
      className="m-auto max-h-[90dvh] w-[min(56rem,92vw)] rounded-3xl border border-zinc-700 bg-zinc-900 p-0 text-zinc-50 backdrop:bg-zinc-950/80"
    >
      <form
        className="flex flex-col gap-3 p-6"
        onSubmit={(e) => {
          e.preventDefault()
          props.onApply(text)
        }}
      >
        <h2 id="deck-editor-title" className="text-2xl font-bold">
          Paste your deck
        </h2>
        <p className="text-sm text-zinc-300">
          Markdown slides, separated by a line with only <code>---</code>. Add a <code>```poll</code> block (a question line, then{' '}
          <code>- option</code> lines) to make a slide pollable.
        </p>
        <label htmlFor="deck-md" className="text-sm font-semibold text-zinc-200">
          Deck Markdown
        </label>
        <textarea
          id="deck-md"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={16}
          spellCheck={false}
          className={`${ui.focus} min-h-64 rounded-xl border border-zinc-600 bg-zinc-950 p-3 font-mono text-sm text-zinc-50`}
        />
        <p className="text-sm text-zinc-300" aria-live="polite">
          {count} {count === 1 ? 'slide' : 'slides'}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={props.onReset} className={`${ui.secondary} ${ui.focus}`}>
            Reset to demo deck
          </button>
          <button type="button" onClick={props.onCancel} className={`${ui.secondary} ${ui.focus}`}>
            Cancel
          </button>
          <button type="submit" className={`${ui.focus} min-h-12 rounded-xl bg-lime-300 px-5 font-bold text-zinc-950`}>
            Use this deck
          </button>
        </div>
      </form>
    </dialog>
  )
}
