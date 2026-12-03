const couchArenaUrl = import.meta.env.VITE_COUCH_ARENA_URL ?? 'http://localhost:5174'
const stagePulseUrl = import.meta.env.VITE_STAGE_PULSE_URL ?? 'http://localhost:5175'

export function App() {
  return (
    <main className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-bold">ScreenLink</h1>
      <ul className="mt-4 list-disc pl-6">
        <li>
          <a className="underline" href={couchArenaUrl}>Couch Arena</a>
        </li>
        <li>
          <a className="underline" href={stagePulseUrl}>Stage Pulse</a>
        </li>
      </ul>
    </main>
  )
}