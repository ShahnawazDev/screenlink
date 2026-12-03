#!/usr/bin/env node
// Scaffold a new ScreenLink app inside a ScreenLink monorepo checkout.
//
//   node scaffold.mjs <slug> [--title "Buzzer Battle"] [--port 5176] [--root <repo>]
//
// Creates apps/<slug>/ (Vite + React + Tailwind, host screen + phone controller), adds the
// project reference to the root tsconfig.json and a dev:<slug> script to the root package.json.
// It never overwrites: an existing apps/<slug> is an error.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

function fail(message) {
  console.error(`scaffold: ${message}`)
  process.exit(1)
}

const args = process.argv.slice(2)
const flags = {}
const positional = []
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) flags[args[i].slice(2)] = args[++i]
  else positional.push(args[i])
}
const slug = positional[0]
if (!slug || !/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(slug)) {
  fail('usage: node scaffold.mjs <slug> [--title "My App"] [--port 5176] [--root <repo>]\n  slug: 3-32 chars, lowercase letters, digits and dashes')
}
if (['core', 'portal', 'screenlink-core'].includes(slug)) fail(`"${slug}" is reserved`)

function findRoot(start) {
  let dir = resolve(start)
  for (;;) {
    if (existsSync(join(dir, 'packages', 'screenlink-core', 'package.json'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
}
const root = flags.root ? resolve(flags.root) : findRoot(process.cwd())
if (!root || !existsSync(join(root, 'packages', 'screenlink-core', 'package.json'))) {
  fail('run this inside a ScreenLink checkout (a folder with packages/screenlink-core), or pass --root')
}
const appDir = join(root, 'apps', slug)
if (existsSync(appDir)) fail(`apps/${slug} already exists`)

function usedPorts() {
  const configs = [join(root, 'portal', 'vite.config.ts')]
  const apps = join(root, 'apps')
  for (const name of existsSync(apps) ? readdirSync(apps) : []) configs.push(join(apps, name, 'vite.config.ts'))
  const ports = []
  for (const file of configs) {
    if (!existsSync(file)) continue
    for (const m of readFileSync(file, 'utf8').matchAll(/port:\s*(\d+)/g)) ports.push(Number(m[1]))
  }
  return ports
}
const taken = usedPorts()
const port = flags.port ? Number(flags.port) : Math.max(5175, ...taken) + 1
if (!Number.isInteger(port) || port < 1024 || port > 65535) fail('--port must be 1024-65535')
if (taken.includes(port)) fail(`port ${port} is already used by another app`)

const title = (flags.title ?? slug.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ')).trim()
if (title.length < 1 || title.length > 40) fail('--title must be 1-40 characters')
const titleTs = JSON.stringify(title)
const titleHtml = title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const files = {
  'package.json': `${JSON.stringify(
    {
      name: `@screenlink/${slug}`,
      private: true,
      version: '0.0.0',
      type: 'module',
      scripts: { dev: 'vite', build: 'tsc -b && vite build', preview: 'vite preview', typecheck: 'tsc -b', test: 'vitest run' },
      dependencies: { react: '^19.3.1', 'react-dom': '^19.3.1', '@screenlink/core': '*' },
    },
    null,
    2,
  )}\n`,
  'tsconfig.json': `{
  "files": [],
  "references": [
    { "path": "./tsconfig.app.json" },
    { "path": "./tsconfig.node.json" }
  ]
}
`,
  'tsconfig.app.json': `{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "jsx": "react-jsx",
    "types": ["vite/client"],
    "noEmit": true,
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.app.tsbuildinfo"
  },
  "include": ["src"],
  "references": [{ "path": "../../packages/screenlink-core" }]
}
`,
  'tsconfig.node.json': `{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "types": ["node"],
    "noEmit": true,
    "tsBuildInfoFile": "./node_modules/.tmp/tsconfig.node.tsbuildinfo"
  },
  "include": ["vite.config.ts"]
}
`,
  'vite.config.ts': `import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: ${port}, strictPort: true },
  preview: { port: ${port}, strictPort: true },
  test: {
    name: '${slug}',
    environment: 'jsdom',
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    passWithNoTests: true,
  },
})
`,
  'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#09090b" />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Ctext y='.9em' font-size='90'%3E%F0%9F%91%BB%3C/text%3E%3C/svg%3E" />
    <title>${titleHtml} · ScreenLink</title>
  </head>
  <body class="bg-zinc-950">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
`,
  'src/main.tsx': `import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { App } from './App'
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
`,
  'src/index.css': `@import "tailwindcss";
/* The phone controller's classes live in the core package; let Tailwind see them. */
@source "../../../packages/screenlink-core/src";

:root {
  color-scheme: dark;
  background-color: #09090b;
}
`,
  'src/vite-env.d.ts': `/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public address phones should open (the QR code uses it). */
  readonly VITE_PUBLIC_URL?: string
  /** Optional self-hosted PeerJS broker; the free public broker is used when unset. */
  readonly VITE_PEERJS_HOST?: string
  readonly VITE_PEERJS_PORT?: string
  readonly VITE_PEERJS_PATH?: string
  readonly VITE_PEERJS_SECURE?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
`,
  'src/config.ts': `export const APP_SLUG = '${slug}'
export const TITLE = ${titleTs}
`,
  'src/App.tsx': `import { readPhoneLink } from '@screenlink/core'
import { HostApp } from './host/HostApp'
import { PhoneApp } from './phone/PhoneApp'

// One bundle, two screens: a phone link (?phone=1&room=…) opens the controller, anything else the host.
const link = readPhoneLink(window.location.search)

export function App() {
  return link ? <PhoneApp link={link} /> : <HostApp />
}
`,
  'src/phone/PhoneApp.tsx': `import { type PhoneLinkParams, peerServerFromEnv } from '@screenlink/core'
import { DynamicController, usePhoneSession } from '@screenlink/core/react'
import { APP_SLUG } from '../config'

const peerServer = peerServerFromEnv(import.meta.env)

/** The phone renders whatever ControllerManifest the host sends. */
export function PhoneApp({ link }: { link: PhoneLinkParams }) {
  const { props } = usePhoneSession({ app: APP_SLUG, link, peerServer })
  return <DynamicController {...props} />
}
`,
  'src/host/HostApp.tsx': `import { type ControllerManifest, ballotResults, buildPhoneUrl, peerServerFromEnv } from '@screenlink/core'
import { PairingCard, PairingStatus, joinBaseUrl, openPhoneWindow, ui, useRoomCode, useRoomHost } from '@screenlink/core/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { APP_SLUG, TITLE } from '../config'

const peerServer = peerServerFromEnv(import.meta.env)

const OPTIONS = [
  { id: 'left', label: '👈 Left' },
  { id: 'right', label: 'Right 👉' },
]

/** Starter round: every phone gets a poll. Swap in joystick, laser-pad, choice-cards, lobby, follow or qa. */
const roundManifest = (round: number): ControllerManifest => ({
  mode: 'poll',
  manifestId: \`round-\${round}\`,
  revision: 0,
  pollId: \`round-\${round}\`,
  question: 'Which side are you on?',
  options: OPTIONS,
  locked: false,
})

export function HostApp() {
  const room = useRoomCode(APP_SLUG)
  const { host, snapshot } = useRoomHost({ app: APP_SLUG, room, config: { maxSeats: 16 }, webrtc: peerServer })
  const [round, setRound] = useState(1)
  useEffect(() => {
    host?.morph('player', roundManifest(round))
  }, [host, round])

  // React to phone input here: effect.type === 'input' carries the validated event (POLL_VOTE, BUTTON, JOYSTICK, ...).
  useEffect(() => host?.onEffect((effect) => void effect), [host])

  const joinUrl = useMemo(() => buildPhoneUrl(joinBaseUrl(import.meta.env.VITE_PUBLIC_URL), { room, transport: 'rtc' }), [room])
  const phones = useRef(0)
  const openVirtualPhone = () => {
    phones.current += 1
    openPhoneWindow(buildPhoneUrl(window.location.href, { room, transport: 'bc' }), \`\${APP_SLUG}-phone-\${phones.current}\`)
  }

  const seats = snapshot?.room.seats ?? []
  const ballot = snapshot?.room.ballots[\`round-\${round}\`]
  const results = ballot ? ballotResults(ballot) : null
  const nobodyYet = seats.length === 0

  return (
    <main className="mx-auto flex min-h-dvh max-w-4xl flex-col gap-6 bg-zinc-950 p-8 text-zinc-50">
      <h1 className="text-4xl font-black">{TITLE}</h1>
      <div className="grid gap-6 md:grid-cols-2">
        <PairingCard room={room} joinUrl={joinUrl}>
          <div className="flex flex-col gap-2">
            {/* One primary action at a time: a phone first, then the next round. */}
            <button type="button" onClick={openVirtualPhone} className={\`\${nobodyYet ? ui.primary : ui.secondary} \${ui.focus}\`}>
              Open Virtual Phone
            </button>
            <button
              type="button"
              onClick={() => setRound((r) => r + 1)}
              disabled={nobodyYet}
              className={\`\${nobodyYet ? ui.secondary : ui.primary} \${ui.focus}\`}
            >
              New round
            </button>
          </div>
        </PairingCard>
        <section aria-label="Results" className={\`\${ui.card} flex flex-col gap-3 p-5\`}>
          <h2 className="text-xl font-bold">Round {round}</h2>
          <p className="text-zinc-300">
            {seats.length} {seats.length === 1 ? 'phone' : 'phones'} connected · {results?.total ?? 0} voted
          </p>
          <ul className="flex flex-col gap-2">
            {OPTIONS.map((option) => {
              const r = results?.options.find((o) => o.id === option.id)
              return (
                <li key={option.id} className="flex items-center gap-3">
                  <span className="w-24 font-semibold">{option.label}</span>
                  <span className="h-3 flex-1 overflow-hidden rounded-full bg-zinc-800">
                    <span
                      className="block h-full rounded-full bg-lime-300 transition-[width] motion-reduce:transition-none"
                      style={{ width: \`\${(r?.share ?? 0) * 100}%\` }}
                    />
                  </span>
                  <span className="w-8 text-right tabular-nums">{r?.votes ?? 0}</span>
                </li>
              )
            })}
          </ul>
        </section>
      </div>
      <PairingStatus transports={snapshot?.transports ?? []} className="self-start" />
    </main>
  )
}
`,
}

for (const [rel, content] of Object.entries(files)) {
  const file = join(appDir, rel)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}

// Root wiring, keeping each file's own formatting: a TypeScript project reference and a dev script.
const tsconfigPath = join(root, 'tsconfig.json')
const tsconfigRaw = readFileSync(tsconfigPath, 'utf8')
if (!tsconfigRaw.includes(`"./apps/${slug}"`)) {
  const last = tsconfigRaw.match(/([ \t]*)\{\s*"path":\s*"[^"]+"\s*\}(?![\s\S]*"path")/)
  if (last) {
    writeFileSync(tsconfigPath, tsconfigRaw.replace(last[0], `${last[0]},\n${last[1]}{ "path": "./apps/${slug}" }`))
  } else {
    const tsconfig = JSON.parse(tsconfigRaw)
    tsconfig.references = [...(tsconfig.references ?? []), { path: `./apps/${slug}` }]
    writeFileSync(tsconfigPath, `${JSON.stringify(tsconfig, null, 2)}\n`)
  }
}
const pkgPath = join(root, 'package.json')
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
const scripts = Object.entries(pkg.scripts ?? {})
if (!scripts.some(([name]) => name === `dev:${slug}`)) {
  const lastDev = scripts.findLastIndex(([name]) => name.startsWith('dev:'))
  scripts.splice(lastDev + 1, 0, [`dev:${slug}`, `npm run dev -w @screenlink/${slug} -- --host 0.0.0.0`])
  pkg.scripts = Object.fromEntries(scripts)
  writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`)
}

console.log(`Created apps/${slug} (port ${port}).
Next:
  npm install                 # links the new workspace
  npm run typecheck
  npm run dev:${slug}          # then click "Open Virtual Phone"`)
