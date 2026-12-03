import type { LobbyManifest } from '../../schema'
import { ui } from '../ui'
import type { ControlProps } from './shared'

export function LobbyControl({ manifest, send, buzz }: ControlProps<LobbyManifest>) {
  const selected = manifest.selectedColorId
  return (
    <div className="flex flex-1 flex-col gap-5">
      <h2 className="text-2xl font-bold">{manifest.title}</h2>
      <fieldset className="mt-auto flex flex-col gap-3">
        <legend className="mb-2 text-sm font-semibold text-zinc-300">Pick your color</legend>
        <div className="grid grid-cols-4 gap-3">
          {manifest.colors.map((c) => {
            const mine = c.id === selected
            const blocked = c.taken && !mine
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={mine}
                aria-label={`${c.label}${blocked ? ' (taken)' : ''}`}
                disabled={blocked}
                onClick={() => {
                  buzz(10)
                  send({ type: 'LOBBY_UPDATE', colorId: c.id, ready: manifest.ready })
                }}
                className={`${ui.focus} relative aspect-square min-h-12 rounded-2xl border-2 ${
                  mine ? 'border-white ring-4 ring-white/40' : 'border-transparent'
                } disabled:opacity-25`}
                style={{ backgroundColor: c.hex }}
              >
                {mine && (
                  <span aria-hidden className="absolute inset-0 grid place-items-center text-2xl font-black text-zinc-950">
                    ✓
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </fieldset>
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={selected === null}
          aria-pressed={manifest.ready}
          className={`${ui.primary} ${ui.focus} min-h-16 text-xl`}
          onClick={() => {
            if (selected === null) return
            buzz(manifest.ready ? 10 : [15, 30, 15])
            send({ type: 'LOBBY_UPDATE', colorId: selected, ready: !manifest.ready })
          }}
        >
          {manifest.ready ? 'Ready ✓ · tap to back out' : "I'm ready"}
        </button>
        <p className="text-center text-sm text-zinc-300">
          {selected === null ? 'Pick a color first.' : manifest.ready ? 'Waiting for the other racers…' : 'Tap ready when you are.'}
        </p>
      </div>
    </div>
  )
}
