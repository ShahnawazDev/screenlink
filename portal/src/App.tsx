import { useState } from 'react'
import { QUICKSTART } from './quickstart'

/** In dev, each app runs on its own port of whatever host served this page (localhost or a LAN address). */
const devUrl = (port: number) => `${window.location.protocol}//${window.location.hostname}:${port}/`
const couchArenaUrl = import.meta.env.VITE_COUCH_ARENA_URL || devUrl(5174)
const stagePulseUrl = import.meta.env.VITE_STAGE_PULSE_URL || devUrl(5175)
const repoUrl = 'https://github.com/ShahnawazDev/screenlink'

const APPS = [
  {
    name: 'Couch Arena',
    href: couchArenaUrl,
    emoji: '🏎️',
    accent: 'from-lime-300/25',
    pitch: 'A 2–4 player drift-tag party game on the big screen. Phones become analog sticks with a boost button, then voting cards for the next round’s twist.',
    points: ['Open a virtual phone or add AI racers to play solo', 'Haptic crash feedback', 'Drop out and your seat waits 30 s'],
  },
  {
    name: 'Stage Pulse',
    href: stagePulseUrl,
    emoji: '🎤',
    accent: 'from-violet-400/25',
    pitch: 'A live presentation companion. The presenter’s phone is a laser pointer and remote; the audience votes in polls and asks questions.',
    points: ['Paste any Markdown deck', 'Live poll bars, one vote per phone', 'Simulate 20 voters to try it alone'],
  },
] as const

export function App() {
  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-50">
      <main className="mx-auto flex max-w-5xl flex-col gap-14 px-6 py-14">
        <header className="flex flex-col gap-4">
          <p className="text-sm font-semibold uppercase tracking-widest text-lime-300">Kiroween · Skeleton Crew</p>
          <h1 className="text-5xl font-black tracking-tight sm:text-6xl">
            Screen<span className="text-lime-300">Link</span>
          </h1>
          <p className="max-w-2xl text-xl text-zinc-200">
            Turn every phone in the room into a live controller for a shared screen. Scan a QR code, no app to install, and the
            phone morphs into whatever the screen needs next, without a reload.
          </p>
        </header>

        <section aria-label="Apps" className="grid gap-6 md:grid-cols-2">
          {APPS.map((app) => (
            <article
              key={app.name}
              className={`flex flex-col gap-5 rounded-3xl border border-zinc-700 bg-gradient-to-br ${app.accent} to-zinc-900 to-60% p-7`}
            >
              <div className="flex items-center gap-3">
                <span aria-hidden className="text-4xl">
                  {app.emoji}
                </span>
                <h2 className="text-3xl font-black">{app.name}</h2>
              </div>
              <p className="text-zinc-100">{app.pitch}</p>
              <ul className="flex flex-col gap-1.5 text-sm text-zinc-200">
                {app.points.map((p) => (
                  <li key={p} className="flex gap-2">
                    <span aria-hidden className="text-lime-300">
                      ✓
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
              <a
                href={app.href}
                className="mt-auto flex min-h-14 items-center justify-center rounded-2xl bg-lime-300 px-5 text-lg font-bold text-zinc-950 shadow-[0_0_24px_rgba(190,242,100,0.3)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300"
              >
                Launch {app.name} →
              </a>
            </article>
          ))}
        </section>

        <section aria-labelledby="how" className="grid gap-4 sm:grid-cols-3">
          <h2 id="how" className="sr-only">
            How it works
          </h2>
          {[
            ['1. Host', 'The big screen opens a room and shows a QR code.'],
            ['2. Pair', 'Phones scan it and connect over WebRTC. Testing alone? A virtual phone in another tab works offline.'],
            ['3. Morph', 'The host sends a ControllerManifest and every phone switches controller on the spot.'],
          ].map(([title, body]) => (
            <div key={title} className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5">
              <p className="font-bold text-lime-300">{title}</p>
              <p className="mt-1 text-sm text-zinc-200">{body}</p>
            </div>
          ))}
        </section>

        <Quickstart />

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800 pt-6 text-sm text-zinc-300">
          <p>MIT licensed. No accounts, no API keys.</p>
          <a href={repoUrl} className="underline decoration-zinc-500 underline-offset-4 hover:text-zinc-50">
            Source on GitHub
          </a>
        </footer>
      </main>
    </div>
  )
}

function Quickstart() {
  const [copy, setCopy] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copyCode = async () => {
    try {
      // navigator.clipboard only exists on secure origins (https or localhost), not on a plain-http LAN address.
      if (!navigator.clipboard) throw new Error('no clipboard')
      await navigator.clipboard.writeText(QUICKSTART)
      setCopy('copied')
      setTimeout(() => setCopy('idle'), 2_000)
    } catch {
      setCopy('failed')
    }
  }
  return (
    <section aria-labelledby="quickstart" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="quickstart" className="text-3xl font-black">
            Build a third app in 15 lines
          </h2>
          <p className="mt-1 text-zinc-200">
            A live lunch vote with <code className="text-lime-200">@screenlink/core</code>: the host shows a QR code and the tally,
            phones get the poll.
          </p>
        </div>
        <button
          type="button"
          onClick={copyCode}
          className="min-h-12 rounded-xl border border-zinc-500 bg-zinc-800 px-4 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-300"
        >
          {copy === 'copied' ? 'Copied ✓' : 'Copy code'}
        </button>
      </div>
      <p role="status" className={copy === 'failed' ? 'text-sm text-amber-200' : 'sr-only'}>
        {copy === 'failed' ? 'Clipboard ghosted us. Select the code below and copy it by hand.' : copy === 'copied' ? 'Code copied.' : ''}
      </p>
      <pre className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-[13px] leading-relaxed text-zinc-100">
        <code>{QUICKSTART}</code>
      </pre>
      <p className="text-sm text-zinc-300">
        Swap <code>mode: 'poll'</code> for <code>joystick</code>, <code>laser-pad</code>, <code>choice-cards</code>,{' '}
        <code>lobby</code>, <code>follow</code> or <code>qa</code>. The phone styles use Tailwind 4: add{' '}
        <code>@source</code> for the core package's <code>src</code> folder to your CSS.
      </p>
    </section>
  )
}
