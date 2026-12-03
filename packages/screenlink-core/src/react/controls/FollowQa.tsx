import { useId, useState } from 'react'
import { type FollowManifest, type QaManifest, cleanText } from '../../schema'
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
  const uid = useId()
  const [text, setText] = useState('')
  // This phone's own upvotes, per Q&A session; the host rejects repeats either way.
  const [mine, setMine] = useState<{ session: string; ids: readonly string[] }>({ session: manifest.sessionId, ids: [] })
  const upvoted = mine.session === manifest.sessionId ? mine.ids : []
  // What the protocol will carry: no control characters or broken emoji, at most 280 units.
  const question = cleanText(text, 280).trim()

  return (
    <div className="flex flex-1 flex-col gap-4">
      <h2 className="text-2xl font-bold">{manifest.prompt}</h2>
      <ul className="flex flex-1 flex-col gap-2" aria-label="Questions">
        {manifest.questions.length === 0 && <li className="text-zinc-300">No questions yet. Be the first brave soul.</li>}
        {manifest.questions.map((q, i) => {
          const done = upvoted.includes(q.id)
          const textId = `${uid}-q${i}`
          return (
            <li key={q.id} className={`${ui.card} flex items-center gap-3 p-3`}>
              <p id={textId} className="flex-1 break-words">
                {q.text}
              </p>
              <button
                type="button"
                aria-pressed={done}
                aria-label={`Upvote, ${q.votes} ${q.votes === 1 ? 'vote' : 'votes'}`}
                aria-describedby={textId}
                className={`${ui.focus} min-h-12 min-w-16 rounded-xl border-2 px-3 font-bold ${
                  done ? 'border-lime-300 bg-lime-950 text-lime-100' : 'border-zinc-500 bg-zinc-800 text-zinc-50'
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
      {manifest.canSubmit && (
        // Bottom of the screen, where a thumb reaches; it stays in view while the list scrolls.
        <form
          className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-zinc-800 bg-zinc-950 px-4 pt-3 pb-1"
          onSubmit={(e) => {
            e.preventDefault()
            if (!question) return
            buzz(12)
            send({ type: 'QA_SUBMIT', text: question })
            setText('')
          }}
        >
          <label htmlFor={`${uid}-ask`} className="text-sm font-semibold text-zinc-300">
            Your question
          </label>
          <textarea
            id={`${uid}-ask`}
            name="question"
            value={text}
            maxLength={280}
            rows={2}
            onChange={(e) => setText(e.target.value)}
            className={`${ui.focus} rounded-xl border border-zinc-500 bg-zinc-900 p-3 text-base text-zinc-50 placeholder:text-zinc-400`}
            placeholder="What would you like to ask?"
          />
          <button type="submit" disabled={!question} className={`${ui.primary} ${ui.focus}`}>
            Send question
          </button>
        </form>
      )}
    </div>
  )
}
