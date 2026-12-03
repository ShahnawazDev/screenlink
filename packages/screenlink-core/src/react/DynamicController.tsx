import { useMemo } from 'react'
import type { ControllerManifest, InputDraft } from '../schema'
import type { PhoneNotice, PhoneStatus } from '../phone/session'
import { ChoiceCardsControl, PollControl } from './controls/Choices'
import { FollowControl, QaControl } from './controls/FollowQa'
import { JoystickControl } from './controls/Joystick'
import { LaserPadControl } from './controls/LaserPad'
import { LobbyControl } from './controls/Lobby'
import { type Buzz, MorphFrame, SignalGhostBanner, Toasts, makeBuzz, ui } from './ui'

export interface DynamicControllerProps {
  readonly manifest: ControllerManifest | null
  readonly onInput?: (draft: InputDraft) => void
  readonly status?: PhoneStatus
  readonly notices?: readonly PhoneNotice[]
  readonly onDismissNotice?: (id: number) => void
  readonly displayName?: string
  readonly error?: string | null
  /** Shows a small "test signal drop" control that calls this. */
  readonly onSimulateDrop?: () => void
  /** navigator.vibrate on presses and HAPTIC messages; default true. */
  readonly haptics?: boolean
}

const noop = () => {}

/** Renders whatever controller the host's manifest describes, and swaps it in place when a new one arrives. */
export function DynamicController({
  manifest,
  onInput = noop,
  status = 'live',
  notices = [],
  onDismissNotice,
  displayName,
  error = null,
  onSimulateDrop,
  haptics = true,
}: DynamicControllerProps) {
  const buzz = useMemo(() => makeBuzz(haptics), [haptics])
  return (
    <div className="flex min-h-dvh flex-col bg-zinc-950 pb-[env(safe-area-inset-bottom)] text-zinc-50">
      <header className="flex items-center justify-between gap-3 border-b border-zinc-800 px-4 py-2 text-sm">
        <span className="truncate font-semibold text-zinc-200">{displayName ?? 'Controller'}</span>
        <span className="flex items-center gap-2">
          <StatusPill status={status} />
          {onSimulateDrop && status === 'live' && (
            <button type="button" onClick={onSimulateDrop} className={`${ui.focus} min-h-11 px-2 text-xs text-zinc-300 underline`}>
              👻 Test signal drop
            </button>
          )}
        </span>
      </header>
      <SignalGhostBanner status={status} />
      <Toasts notices={notices} {...(onDismissNotice ? { onDismiss: onDismissNotice } : {})} />
      <main className="flex min-h-0 flex-1 flex-col p-4">
        {manifest ? (
          <MorphFrame key={`${manifest.mode}:${manifest.manifestId}`}>
            <Control manifest={manifest} send={onInput} buzz={buzz} />
          </MorphFrame>
        ) : (
          <Waiting status={status} error={error} />
        )}
      </main>
    </div>
  )
}

function Control({ manifest, send, buzz }: { manifest: ControllerManifest; send: (d: InputDraft) => void; buzz: Buzz }) {
  switch (manifest.mode) {
    case 'joystick':
      return <JoystickControl manifest={manifest} send={send} buzz={buzz} />
    case 'poll':
      return <PollControl manifest={manifest} send={send} buzz={buzz} />
    case 'laser-pad':
      return <LaserPadControl manifest={manifest} send={send} buzz={buzz} />
    case 'choice-cards':
      return <ChoiceCardsControl manifest={manifest} send={send} buzz={buzz} />
    case 'lobby':
      return <LobbyControl manifest={manifest} send={send} buzz={buzz} />
    case 'follow':
      return <FollowControl manifest={manifest} send={send} buzz={buzz} />
    case 'qa':
      return <QaControl manifest={manifest} send={send} buzz={buzz} />
  }
}

const PILL: Record<PhoneStatus, [string, string]> = {
  connecting: ['Connecting', 'bg-sky-300'],
  live: ['Live', 'bg-lime-300'],
  reconnecting: ['Ghosting', 'bg-violet-300'],
  closed: ['Offline', 'bg-rose-300'],
}

function StatusPill({ status }: { status: PhoneStatus }) {
  const [label, dot] = PILL[status]
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-zinc-800 px-2.5 py-1 font-semibold text-zinc-100">
      <span aria-hidden className={`size-2 rounded-full ${dot}`} />
      {label}
    </span>
  )
}

function Waiting({ status, error }: { status: PhoneStatus; error: string | null }) {
  const [title, body] =
    status === 'closed'
      ? ['Disconnected', error ?? 'This phone has left the room.']
      : status === 'live'
        ? ["You're in!", 'Hang tight while the host picks your controller.']
        : status === 'reconnecting'
          ? ['Reconnecting…', 'Your seat is being held.']
          : ['Summoning the host…', error ?? 'Looking for the big screen.']
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 text-center">
      {status === 'connecting' && (
        <span aria-hidden className="size-10 rounded-full border-4 border-zinc-700 border-t-lime-300 motion-safe:animate-spin" />
      )}
      <h2 className="text-2xl font-bold">{title}</h2>
      <p className="max-w-xs text-zinc-300">{body}</p>
    </div>
  )
}
