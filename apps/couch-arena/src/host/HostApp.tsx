import { buildPhoneUrl, peerServerFromEnv } from '@screenlink/core'
import { PairingCard, PairingStatus, joinBaseUrl, openPhoneWindow, ui, useRoomCode, useRoomHost } from '@screenlink/core/react'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { APP_SLUG, MAX_RACERS, MODIFIERS } from '../config'
import { Arena } from './Arena'
import { type Hud, Match, type Standing } from './match'

const noopSubscribe = () => () => {}
const peerServer = peerServerFromEnv(import.meta.env)

export function HostApp() {
  const room = useRoomCode(APP_SLUG)
  const { host, snapshot } = useRoomHost({
    app: APP_SLUG,
    room,
    config: { maxSeats: MAX_RACERS, defaultRole: 'player' },
    webrtc: peerServer,
  })
  const [match, setMatch] = useState<Match | null>(null)
  useEffect(() => {
    if (!host) return
    const m = new Match(host)
    setMatch(m)
    return () => {
      m.dispose()
      setMatch(null)
    }
  }, [host])
  const hud = useSyncExternalStore(match?.subscribe ?? noopSubscribe, () => match?.getHud() ?? null)

  const joinUrl = useMemo(() => buildPhoneUrl(joinBaseUrl(import.meta.env.VITE_PUBLIC_URL), { room, transport: 'rtc' }), [room])
  const phoneCount = useRef(0)
  const openVirtualPhone = () => {
    phoneCount.current += 1
    openPhoneWindow(buildPhoneUrl(window.location.href, { room, transport: 'bc' }), `${APP_SLUG}-phone-${phoneCount.current}`)
  }

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-zinc-950 text-zinc-50">
      {match && <Arena match={match} />}
      {hud && (
        <>
          <TopBar hud={hud} />
          <Scoreboard standings={hud.standings} phase={hud.phase} />
          {hud.phase === 'lobby' && (
            <Lobby hud={hud} room={room} joinUrl={joinUrl} onVirtualPhone={openVirtualPhone} onAddBots={() => match?.addBots()} />
          )}
          {hud.phase === 'countdown' && <Countdown seconds={hud.secondsLeft} />}
          {hud.phase === 'vote' && <Vote hud={hud} />}
          <ToastStack hud={hud} />
        </>
      )}
      <PairingStatus transports={snapshot?.transports ?? []} className="absolute bottom-4 right-4" />
    </div>
  )
}

function TopBar({ hud }: { hud: Hud }) {
  return (
    <div className="pointer-events-none absolute left-4 top-4 flex flex-col gap-2">
      <h1 className="text-2xl font-black tracking-tight">
        Couch <span className="text-lime-300">Arena</span>
      </h1>
      {hud.phase !== 'lobby' && (
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <span className="rounded-full bg-zinc-900/90 px-3 py-1">
            Round {hud.round}/{hud.totalRounds}
          </span>
          <span className="rounded-full bg-zinc-900/90 px-3 py-1 tabular-nums">⏱ {hud.secondsLeft}s</span>
          {hud.modifier && <span className="rounded-full bg-fuchsia-950 px-3 py-1 text-fuchsia-100">{MODIFIERS[hud.modifier].title}</span>}
          {hud.itName && hud.phase === 'race' && <span className="rounded-full bg-rose-950 px-3 py-1 text-rose-100">IT: {hud.itName}</span>}
        </div>
      )}
    </div>
  )
}

function Scoreboard({ standings, phase }: { standings: readonly Standing[]; phase: Hud['phase'] }) {
  if (standings.length === 0) return null
  return (
    <ol aria-label="Racers" className="absolute right-4 top-4 flex w-64 flex-col gap-1.5 rounded-2xl bg-zinc-900/90 p-3">
      {standings.map((s) => (
        <li key={s.id} className="flex items-center gap-2 text-sm">
          <span aria-hidden className="size-3 rounded-full" style={{ backgroundColor: s.color }} />
          <span className={`flex-1 truncate ${s.ghostUntil ? 'text-violet-200' : ''}`}>
            {s.ghostUntil ? '👻 ' : ''}
            {s.name}
            {s.bot ? ' · AI' : ''}
          </span>
          {phase === 'lobby' ? (
            <span className={s.ready ? 'text-lime-300' : 'text-zinc-400'}>{s.ready ? 'ready' : '…'}</span>
          ) : (
            <span className="font-bold tabular-nums">{s.score}</span>
          )}
        </li>
      ))}
    </ol>
  )
}

function Lobby(props: { hud: Hud; room: string; joinUrl: string; onVirtualPhone: () => void; onAddBots: () => void }) {
  const { hud } = props
  // One primary action at a time: a phone first, then enough racers.
  const phoneFirst = hud.humans === 0
  const botsNext = !phoneFirst && hud.racers < 2
  const canAddBots = hud.racers < MAX_RACERS
  return (
    <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/60 p-6">
      <div className="flex w-full max-w-xl flex-col gap-4">
        {hud.results && (
          <section className={`${ui.card} p-4`} aria-label="Final standings">
            <h2 className="mb-2 text-lg font-bold">Final standings</h2>
            <ol className="flex flex-col gap-1">
              {hud.results.map((s, i) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span className="w-6 font-bold">{i + 1}.</span>
                  <span aria-hidden className="size-3 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="flex-1">{s.name}</span>
                  <span className="font-bold tabular-nums">{s.score}</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        <PairingCard room={props.room} joinUrl={props.joinUrl}>
          <div className="flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={props.onVirtualPhone} className={`${phoneFirst ? ui.primary : ui.secondary} ${ui.focus} flex-1`}>
              Open Virtual Phone
            </button>
            <button
              type="button"
              onClick={props.onAddBots}
              disabled={!canAddBots}
              className={`${botsNext ? ui.primary : ui.secondary} ${ui.focus} flex-1`}
            >
              Add AI Racers
            </button>
          </div>
          {/* Once neither button is the next step, the start status is what the room should watch. */}
          <p
            className={`text-center ${phoneFirst || botsNext ? 'text-sm text-zinc-200' : 'text-lg font-bold text-lime-300'}`}
            aria-live="polite"
          >
            {hud.startHint}
          </p>
        </PairingCard>
      </div>
    </div>
  )
}

function Countdown({ seconds }: { seconds: number }) {
  return (
    <div className="pointer-events-none absolute inset-0 grid place-items-center">
      <p aria-live="assertive" className="text-[12rem] font-black text-lime-300 drop-shadow-[0_0_40px_rgba(190,242,100,0.6)]">
        {seconds > 0 ? seconds : 'GO'}
      </p>
    </div>
  )
}

function Vote({ hud }: { hud: Hud }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-zinc-950/70 p-6">
      <section className={`${ui.card} w-full max-w-3xl p-6`} aria-label="Modifier vote">
        <h2 className="text-3xl font-black">Vote the next round's twist</h2>
        <p className="mb-4 text-zinc-200">Use your phone · {hud.secondsLeft}s left</p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {(hud.vote ?? []).map((o) => (
            <li key={o.id} className="rounded-2xl border border-zinc-700 bg-zinc-950 p-4">
              <p className="text-xl font-bold">{o.title}</p>
              <p className="text-sm text-zinc-300">{o.body}</p>
              <p className="mt-3 text-3xl font-black tabular-nums text-lime-300">{o.votes}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

function ToastStack({ hud }: { hud: Hud }) {
  return (
    <div aria-live="polite" role="status" className="pointer-events-none absolute bottom-4 left-4 flex max-w-md flex-col gap-2">
      {hud.toasts.map((t) => (
        <p
          key={t.id}
          className={`rounded-xl border px-4 py-2 text-sm font-medium shadow-lg ${
            t.tone === 'ghost'
              ? 'border-violet-300/60 bg-violet-950 text-violet-50'
              : t.tone === 'success'
                ? 'border-lime-300/50 bg-lime-950 text-lime-50'
                : 'border-zinc-600 bg-zinc-900 text-zinc-50'
          }`}
        >
          {t.tone === 'ghost' ? '👻 ' : ''}
          {t.text}
        </p>
      ))}
    </div>
  )
}

