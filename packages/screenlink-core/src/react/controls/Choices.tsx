import { useState } from 'react'
import type { ChoiceCardsManifest, PollManifest } from '../../schema'
import { ui } from '../ui'
import type { ControlProps } from './shared'

/** Remembers this phone's pick for one ballot; a new ballot id starts fresh. */
function usePick(ballotId: string) {
  const [pick, setPick] = useState<{ ballotId: string; optionId: string } | null>(null)
  return [pick?.ballotId === ballotId ? pick.optionId : null, (optionId: string) => setPick({ ballotId, optionId })] as const
}

const optionClass = (chosen: boolean) =>
  `${ui.focus} w-full rounded-2xl border-2 px-5 py-4 text-left text-lg font-semibold transition-colors motion-reduce:transition-none disabled:opacity-60 ${
    chosen ? 'border-lime-300 bg-lime-300 text-zinc-950' : 'border-zinc-600 bg-zinc-900 text-zinc-50 active:bg-zinc-800'
  }`

export function PollControl({ manifest, send, buzz }: ControlProps<PollManifest>) {
  const [chosen, choose] = usePick(manifest.pollId)
  return (
    <div className="flex flex-1 flex-col gap-4">
      <h2 className="text-2xl font-bold leading-tight text-balance">{manifest.question}</h2>
      {manifest.locked && (
        <p className="rounded-xl bg-zinc-800 px-4 py-3 text-zinc-100">The ballot box is sealed. Results are on the big screen.</p>
      )}
      <ul className="mt-auto flex flex-col gap-3">
        {manifest.options.map((o) => (
          <li key={o.id}>
            <button
              type="button"
              aria-pressed={chosen === o.id}
              disabled={manifest.locked}
              className={optionClass(chosen === o.id)}
              onClick={() => {
                buzz(12)
                choose(chosen ?? o.id)
                send({ type: 'POLL_VOTE', pollId: manifest.pollId, optionId: o.id })
              }}
            >
              {chosen === o.id ? '✓ ' : ''}
              {o.label}
            </button>
          </li>
        ))}
      </ul>
      {chosen && !manifest.locked && <p className="text-center text-sm text-zinc-300">Vote locked in. One soul, one vote.</p>}
    </div>
  )
}

export function ChoiceCardsControl({ manifest, send, buzz }: ControlProps<ChoiceCardsManifest>) {
  const [chosen, choose] = usePick(manifest.roundId)
  return (
    <div className="flex flex-1 flex-col gap-4">
      <h2 className="text-2xl font-bold">{manifest.purpose === 'modifier' ? "Vote the next round's twist" : 'Upvote a question'}</h2>
      <ul className="mt-auto grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        {manifest.cards.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              aria-pressed={chosen === c.id}
              className={`${optionClass(chosen === c.id)} flex h-full min-h-28 flex-col gap-1`}
              onClick={() => {
                buzz(12)
                choose(chosen ?? c.id)
                send({ type: 'CARD_VOTE', roundId: manifest.roundId, cardId: c.id })
              }}
            >
              <span className="text-xl font-black">{c.title}</span>
              {c.body && <span className={`text-sm font-normal ${chosen === c.id ? 'text-zinc-800' : 'text-zinc-300'}`}>{c.body}</span>}
            </button>
          </li>
        ))}
      </ul>
      {chosen && <p className="text-center text-sm text-zinc-300">Vote cast. The spirits are counting.</p>}
    </div>
  )
}
