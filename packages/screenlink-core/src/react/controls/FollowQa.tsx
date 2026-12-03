import { useState } from 'react'
import type { FollowManifest, QaManifest } from '../../schema'
import { ui } from '../ui'
import type { ControlProps } from './shared'

export function FollowControl({ manifest }: ControlProps<FollowManifest>) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
      <p className="text-sm font-semibold uppercase tracking-widest text-zinc-300">
        Slide {manifest.slideIndex + 1} of {manifest.slideCount}
      </p>
      {manifest.title && <h2 className="text-3xl font-bold text-balance">{manifest.title}</h2>}
      {manifest.caption && <p className="text-lg text-zinc-200">{manifest.caption}</p>}
      <p className="mt-6 text-zinc-300">Eyes on the big screen. This phone will morph when it's your turn.</p>
    </div>
  )
}

export function QaControl({ manifest, send, buzz }: ControlProps<QaManifest>) {
  const [text, setText] = useState('')
  // This phone's own upvotes, per Q&A session; the host rejects repeats either way.
  const [mine, setMine] = useState<{ session: string; ids: readonly string[] }>({ session: manifest.sessionId, ids: [] })
  const upvoted = mine.session === manifest.sessionId ? mine.ids : []
  const trimmed = text.trim()

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h2 className="text-2xl font-bold">{manifest.prompt}</h2>
      {manifest.canSubmit && (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!trimmed) return
            buzz(12)
            send({ type: 'QA_SUBMIT', text: trimmed.slice(0, 280) })
            setText('')
          }}
        >
          <label htmlFor="sl-question" className="text-sm font-semibold text-zinc-300">
            Your question
          </label>
          <textarea
            id="sl-question"
            value={text}
            maxLength={280}
            rows={3}
            onChange={(e) => setText(e.target.value)}
            className={`${ui.focus} rounded-xl border border-zinc-600 bg-zinc-900 p-3 text-base text-zinc-50 placeholder:text-zinc-400`}
            placeholder="What would you like to ask?"
          />
          <button type="submit" disabled={!trimmed} className={`${ui.primary} ${ui.focus}`}>
            Send question
          </button>
        </form>
      )}
      <ul className="flex flex-col gap-2" aria-label="Questions">
        {manifest.questions.length === 0 && <li className="text-zinc-300">No questions yet. Be the first brave soul.</li>}
        {manifest.questions.map((q) => {
          const done = upvoted.includes(q.id)
          return (
            <li key={q.id} className={`${ui.card} flex items-center gap-3 p-3`}>
              <p className="flex-1 break-words">{q.text}</p>
              <button
                type="button"
                aria-pressed={done}
                aria-label={`Upvote (${q.votes})`}
                className={`${ui.focus} min-h-12 min-w-16 rounded-xl border-2 px-3 font-bold ${
                  done ? 'border-lime-300 bg-lime-300 text-zinc-950' : 'border-zinc-500 bg-zinc-800 text-zinc-50'
                }`}
                onClick={() => {
                  buzz(10)
                  if (!done) setMine({ session: manifest.sessionId, ids: [...upvoted, q.id] })
                  send({ type: 'QA_UPVOTE', questionId: q.id })
                }}
              >
                ▲ {q.votes}
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
