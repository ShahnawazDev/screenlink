# ScreenLink

ScreenLink turns phones into live controllers for a shared screen. One person opens a host app on a laptop, TV or projector. Everyone else scans a QR code, and each phone becomes whatever controller the screen needs at that moment: a joystick, a poll, a laser pointer, voting cards or a Q&A board. When the host moves on, every phone changes with it. There is no app to install and no page reload.

This repo is one shared core, `@screenlink/core`, with two very different apps built on it. It was made with [Kiro](https://kiro.dev) for Kiroween, in the Skeleton Crew category.

**Live demo: https://screenlink-portal.vercel.app** (open it on the big screen, then scan the QR code with a phone).

| Part | What it is | Live | Dev address |
|---|---|---|---|
| **Couch Arena** (`apps/couch-arena`) | A party game for 2–4 players: top-down drift tag. Phones are analog sticks with a boost button, then voting cards that pick the next round's twist. | [screenlink-couch-arena.vercel.app](https://screenlink-couch-arena.vercel.app) | http://localhost:5174 |
| **Stage Pulse** (`apps/stage-pulse`) | A presentation companion. The presenter's phone is a laser pointer and slide remote. The audience follows along, votes in live polls and asks questions. | [screenlink-stage-pulse.vercel.app](https://screenlink-stage-pulse.vercel.app) | http://localhost:5175 |
| **Portal** (`portal`) | A landing page that links both apps, with a 15-line example of a third app. | [screenlink-portal.vercel.app](https://screenlink-portal.vercel.app) | http://localhost:5173 |
| **@screenlink/core** (`packages/screenlink-core`) | The shared SDK: message schemas, connections, room logic and the phone controller UI. | | |

The protocol is chaos-tested by a companion Kiro Crew app, [ScreenLink Protocol Chaos Harness](https://github.com/ShahnawazDev/screenlink-crew-app): simulated phones join a live room, drop and rejoin, stall and send duplicate votes, and ten protocol checks report pass or fail.

## Try it on one computer

You need Node.js 20.19 or newer.

```sh
npm install
npm run dev:couch-arena
```

Open http://localhost:5174, then:

1. Click **Open Virtual Phone**. A phone-sized window opens. It talks to the host through the browser itself, so this works offline.
2. In the phone window, pick a color and tap **I'm ready**.
3. On the host, click **Add AI Racers**. The phone turns into a joystick, and the race starts after a 3-second countdown. Drag the stick to drive and tap **Boost**. There are 3 rounds of 45 seconds. Between rounds the phone shows voting cards for the next twist.
4. On the phone, tap **👻 Test signal drop**. The phone shows the Signal Ghost banner, the host holds its seat, and a few seconds later the phone is back where it was.

For Stage Pulse, run `npm run dev:stage-pulse` and open http://localhost:5175:

1. Click **Open Presenter Phone** and **Open Audience Phone**.
2. Turn on **Simulate 20 Audience Voters**.
3. Go to slide 3 (Next on the presenter phone, or the arrow keys) and tap **Launch Poll** on the presenter phone, or press **P**.
4. Vote on the audience phone, then try to vote again.

Keyboard shortcuts on the Stage Pulse host: arrow keys, Space, Page Up and Page Down change slides, **P** opens and closes a poll, **Q** opens and closes Q&A, and **Esc** hides poll results. **Edit deck** lets you paste your own Markdown deck.

The portal runs with `npm run dev:portal` on http://localhost:5173.

## Try it with real phones

1. Connect the phones to the same Wi-Fi as the computer.
2. Start an app as above. The dev servers listen on your network and print a **Network** address, for example `http://192.168.1.20:5174/`.
3. Open the host page from that Network address, not from `localhost`. The QR code points at the address the host page was opened from, and a phone can't reach your computer's `localhost`. The host shows a warning when this would happen.
4. Scan the QR code with each phone.

Pairing needs internet. Phones find the host through the free public [PeerJS](https://peerjs.com) server, then send their controls over a WebRTC data channel: directly when the network allows it, or through PeerJS's public relay servers when it doesn't. There are no accounts or API keys. If the PeerJS server can't be reached, the badge in the host's corner says so, and virtual phones keep working.

## How it works

```mermaid
flowchart LR
  subgraph phone["Phone"]
    UI["DynamicController<br/>draws the current controller"]
    PS["PhoneSession<br/>join, heartbeat, reconnect"]
  end
  subgraph host["Host screen"]
    RH["RoomHost"]
    R["Room state machine<br/>seats, votes, Q&A, scores"]
    APP["App logic<br/>Couch Arena or Stage Pulse"]
  end
  UI -->|input| PS
  PS -->|"JSON packets: WebRTC or BroadcastChannel"| RH
  RH -->|"controller, notices, vibration"| PS
  RH <--> R
  APP -->|"morph, score, lockBallot"| RH
  RH -->|"input, joined, ghosted, left"| APP
```

The host sends a **ControllerManifest**: a small piece of JSON that describes the controller a phone should show. The phone draws it and sends input events back. Every message in both directions is checked against one set of [Zod](https://zod.dev) schemas in `packages/screenlink-core/src/schema`.

The core has four layers:

- **Protocol** (`src/schema`): a Zod schema for every message, plus a codec. Decoding never throws. A malformed or oversized packet (over 16 KiB) comes back as a structured error.
- **Transports** (`src/transport`): these only move strings. `webrtc.ts` connects real phones through PeerJS. `broadcast.ts` connects virtual phones in other tabs through the browser's BroadcastChannel, with no server at all.
- **Room** (`src/room`): `reduceRoom(state, event)` is a pure function that returns the next state and a list of effects, such as messages to send and inputs for the app. `RoomHost` connects it to the transports and a clock.
- **Phone** (`src/phone` and `src/react`): `PhoneSession` joins the room, sends a heartbeat every second, reconnects and numbers every input. `<DynamicController />` draws the current controller.

### Controller modes

| Mode | The phone shows | The phone sends | Used by |
|---|---|---|---|
| `joystick` | An analog stick, 1–4 buttons and optional tilt steering | `JOYSTICK`, `BUTTON` | Couch Arena, racing |
| `lobby` | A color picker and a Ready button | `LOBBY_UPDATE` | Couch Arena, lobby |
| `choice-cards` | 2–4 voting cards | `CARD_VOTE` | Couch Arena, between rounds |
| `laser-pad` | A touch pad, Prev and Next, and up to 3 extra buttons | `LASER_MOVE`, `SLIDE_NAV`, `BUTTON` | Stage Pulse, presenter |
| `follow` | The current slide number and title | nothing | Stage Pulse, audience |
| `poll` | A question with 2–6 options | `POLL_VOTE` | Stage Pulse, audience |
| `qa` | A question box, and the top questions with upvote buttons | `QA_SUBMIT`, `QA_UPVOTE` | Stage Pulse, audience |

Every field and limit is listed in [manifest-modes.md](.kiro/powers/screenlink-power/skills/scaffold-screenlink-app/references/manifest-modes.md).

### What the room guarantees

- **Signal Ghost.** A phone that drops out keeps its seat and its score for 30 seconds. If it comes back in time, it carries on where it left off. If not, the seat is freed.
- **One soul, one vote.** Each phone counts once per poll, whatever order its packets arrive in. A second vote gets "Nice try, phantom voter—one soul, one vote."
- **No duplicate seats.** Joining again never adds a second seat. If a second tab opens with the same identity, it takes the seat over and the first tab offers **Rejoin**.
- **No stale input.** Out-of-date joystick and button packets are dropped.

Property-based tests check these. [fast-check](https://fast-check.dev) generates 1,000 random sequences of joins, drops, rejoins, inputs, votes and controller changes, and the tests check every seat, score and vote count after each step.

## Reading the code

A good order to read it in:

1. `packages/screenlink-core/src/schema/manifest.ts`: the controller modes and the messages the host sends.
2. `packages/screenlink-core/src/schema/events.ts`: the messages phones send.
3. `packages/screenlink-core/src/room/reducer.ts`: the room state machine.
4. `packages/screenlink-core/src/room/host.ts`: `RoomHost`, which connects the room to transports.
5. `packages/screenlink-core/src/phone/session.ts`: `PhoneSession`.
6. `packages/screenlink-core/src/react/DynamicController.tsx` and `react/controls/`: the phone UI.
7. `apps/couch-arena/src/host/match.ts` for the game flow, and `apps/couch-arena/src/game/engine.ts` for the physics.
8. `apps/stage-pulse/src/host/show.ts` for slides, polls and Q&A, and `apps/stage-pulse/src/deck/parse.ts` for the deck format.

Each app serves both screens from one page. `src/App.tsx` shows the phone controller for a URL with `?phone=1&room=CODE`, and the host screen for anything else.

## Project layout

```
screenlink/
├── packages/screenlink-core/src/
│   ├── schema/      Zod schemas, codec, fast-check generators for the tests
│   ├── room/        room state machine, RoomHost, default notice text
│   ├── transport/   WebRTC (PeerJS), BroadcastChannel, room codes and phone links
│   ├── phone/       PhoneSession, phone identity
│   └── react/       DynamicController, one component per mode, QR code, hooks
├── apps/
│   ├── couch-arena/src/   host/ (match, arena canvas), game/ (physics, bots, drawing), phone/
│   └── stage-pulse/src/   host/ (show, simulated audience), deck/ (Markdown slides), phone/
├── portal/src/      landing page and the 15-line quickstart
└── .kiro/           steering, specs, hooks, agents, MCP settings and the Kiro Power
```

Apps import shared code only from `@screenlink/core` (no React) and `@screenlink/core/react`, and never from each other.

## Commands

| Command | What it does |
|---|---|
| `npm install` | Installs everything (npm workspaces). |
| `npm run dev:couch-arena` | Starts Couch Arena on port 5174. |
| `npm run dev:stage-pulse` | Starts Stage Pulse on port 5175. |
| `npm run dev:portal` | Starts the portal on port 5173. |
| `npm test` | Runs all tests once. |
| `npm run test:watch` | Reruns tests when files change. |
| `npm run typecheck` | Type-checks every workspace. |
| `npm run build` | Type-checks, then builds all three sites into their `dist/` folders. |
| `npm run clean` | Clears TypeScript's build cache. |

## Build a new ScreenLink app

```sh
node .kiro/powers/screenlink-power/skills/scaffold-screenlink-app/scripts/scaffold.mjs buzzer-battle --title "Buzzer Battle"
npm install
npm run dev:buzzer-battle
```

This creates `apps/buzzer-battle` with a host screen and a phone controller, starting from a two-option poll. It also adds the app to the root `tsconfig.json` and `package.json` and picks the next free port. The smallest possible app is the 15-line example in `portal/src/quickstart.ts`.

## Configuration

Nothing here is needed to run locally. These are build-time settings that end up in the page, not secrets. To set them, put a `.env` file next to the app's `vite.config.ts`. Git ignores `.env` files.

| Variable | Used by | Default |
|---|---|---|
| `VITE_PUBLIC_URL` | Apps | The address the host page was opened from. Set it when phones can't reach that address. |
| `VITE_PEERJS_HOST`, `VITE_PEERJS_PORT`, `VITE_PEERJS_PATH`, `VITE_PEERJS_SECURE` | Apps | PeerJS's public server. Set them to use your own [PeerJS server](https://github.com/peers/peerjs-server). |
| `VITE_COUCH_ARENA_URL`, `VITE_STAGE_PULSE_URL` | Portal | Port 5174 and 5175 on the portal's own host. |

## Deploying

`npm run build` writes static files to `apps/couch-arena/dist`, `apps/stage-pulse/dist` and `portal/dist`. Any static host works, such as Netlify, Vercel, Cloudflare Pages or GitHub Pages.

- Serve each folder from the root of its own site. The builds use Vite's default base path, `/`, so serving one from a subfolder needs `base` set in its `vite.config.ts`.
- Build the portal with `VITE_COUCH_ARENA_URL` and `VITE_STAGE_PULSE_URL` set to the deployed apps.
- Use HTTPS. iPhones only allow tilt steering on HTTPS pages, and the portal's Copy button needs HTTPS too.

### On Vercel

The live demo is three Vercel projects built from this one repository. Each project's Root Directory is its app's folder, and the `vercel.json` there installs the whole workspace from the repository root (`npm ci`), then runs that app's `npm run build` and serves its `dist`.

| Vercel project | Root Directory | Environment variables |
|---|---|---|
| `screenlink-couch-arena` | `apps/couch-arena` | none |
| `screenlink-stage-pulse` | `apps/stage-pulse` | none |
| `screenlink-portal` | `portal` | `VITE_COUCH_ARENA_URL=https://screenlink-couch-arena.vercel.app`, `VITE_STAGE_PULSE_URL=https://screenlink-stage-pulse.vercel.app` |

To deploy a change, run these from the repository root (not from an app folder: Vercel resolves the Root Directory from where you run it, and the build needs the whole workspace). `.vercelignore` keeps local installs and builds out of the upload.

```
vercel deploy --prod --project screenlink-couch-arena
vercel deploy --prod --project screenlink-stage-pulse
vercel deploy --prod --project screenlink-portal
```

Each project serves its production deployment at `<project>.vercel.app`, which is public. Deployment-specific URLs stay behind Vercel's default deployment protection, so links between the sites use the `.vercel.app` names.

## How Kiro was used

Everything Kiro used to build this project is in `.kiro/`.

- **Steering** (`.kiro/steering/`): `product.md`, `tech.md` and `structure.md` describe the project. `protocol-invariants.md` is always on. It keeps the apps from importing each other, requires Zod validation and bans secrets, and it pulls the real schema files into context. `ux-voice.md` applies when editing `apps/**/*.tsx` and sets the dark, high-contrast style, one primary action per screen, reduced-motion support and the Signal Ghost tone of voice.
- **Specs** (`.kiro/specs/`): four feature specs, each with EARS requirements, a design with "For any…" correctness properties, and a task list. They are `01-controller-schema`, `02-room-transport-fsm`, `03-couch-arena` and `04-stage-pulse`. `05-bugfix-ghost-it` is a bugfix spec for a bug found while testing in a browser: a racer whose phone dropped out could stay "IT" and stall the round.
- **Hooks** (`.kiro/hooks/`):
  - `block-secrets` runs before file writes and shell commands. It blocks content or commits that contain API keys, private keys or `.env` files, and asks before a random-looking token is written.
  - `sync-protocol-tests` runs when a schema file is saved. It asks the agent to update the fast-check generators and run the core tests.
  - `verify-skeleton-isolation` runs when the agent finishes a turn. It checks that the apps don't import from each other and that everything type-checks.
- **Agents** (`.kiro/agents/`): `protocol-auditor` and `ux-reviewer` are read-only reviewers. Their findings were all fixed, among them a Q&A packet that could grow too large to send, two tabs fighting over one seat, and a controller that confirmed taps while offline.
- **MCP** (`.kiro/settings/mcp.json`): Context7, for up-to-date library docs.
- **Power** (`.kiro/powers/screenlink-power/`): activates on phrases like "screenlink", "phone controller" and "webrtc app". It explains the protocol and scaffolds new apps. To install it, open Kiro's Powers panel and choose **Add Custom Power → Import power from a folder**.

## Troubleshooting

| You see | What to do |
|---|---|
| "Phones can't reach localhost" on the host | Open the host page from the dev server's Network address. |
| A "Phones: pairing offline" badge | The PeerJS server can't be reached, because there's no internet or the server is down. Virtual phones still work. |
| The phone stays on "Summoning the host…" | Check that the host tab is still open, then scan the QR code again. |
| The phone shows "Signal Ghost wins this round" | It left the room, or another tab took its seat. Tap **Rejoin**. |
| Tilt steering does nothing on an iPhone | iPhones only allow motion sensors on HTTPS pages. Use the stick, or use a deployed HTTPS copy. |

## License

MIT. See [LICENSE](LICENSE).
