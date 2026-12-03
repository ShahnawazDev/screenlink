---
name: scaffold-screenlink-app
description: Create a new ScreenLink app (host screen plus phone controller) in a ScreenLink monorepo checkout, then shape its controller flow. Use when someone asks for a new ScreenLink app, a phone-controller app or a third app next to Couch Arena and Stage Pulse.
---

# Scaffold a ScreenLink app

## Step 1: Find the checkout

The app must live in a ScreenLink monorepo: a folder containing `packages/screenlink-core`. `@screenlink/core` is not published to npm, so outside a checkout, clone it first:

```
git clone https://github.com/ShahnawazDev/screenlink
cd screenlink && npm install
```

## Step 2: Name the app

Agree on a slug (3–32 characters: lowercase letters, digits, dashes, e.g. `buzzer-battle`) and a display title. Ask only if the request gives neither.

## Step 3: Run the scaffold script

From the repository root, run the script in this skill's `scripts/` folder (use its absolute path):

```
node <this skill's directory>/scripts/scaffold.mjs <slug> --title "<Title>"
```

It creates `apps/<slug>` (Vite, React, Tailwind, a host screen and a phone screen), adds the project to the root `tsconfig.json` and a `dev:<slug>` script to the root `package.json`, and picks the next free dev port (or pass `--port`). It refuses to overwrite an existing app.

Then run `npm install` (links the new workspace) and `npm run typecheck`.

## Step 4: Shape the controller flow

The starter host (`apps/<slug>/src/host/HostApp.tsx`) sends a two-option poll each round and shows the tally.

1. Pick the controller for each phase from `references/manifest-modes.md`.
2. Replace `roundManifest` with your manifests and call `host.morph(role, manifest)` when the phase changes. Use `host.morph(role, manifest, playerId)` for a per-seat view such as a lobby.
3. Handle phone input in `host.onEffect`: `effect.type === 'input'` carries the validated event.
4. Keep game state in the app. Let the room own seats, ballots, Q&A and human scores (`host.score`), so reconnects keep them.

## Step 5: Verify

1. `npm run dev:<slug>`, open the host, click **Open Virtual Phone** and check that the phone morphs on every phase change.
2. On the phone, tap **Test signal drop**: the Signal Ghost banner shows and the seat comes back.
3. `npm run typecheck` and `npm run test` pass.

## Rules

- Import only from `@screenlink/core` and `@screenlink/core/react`, never from another app.
- Never hand-build protocol packets. A new mode or message type goes in `packages/screenlink-core/src/schema` with arbitraries and round-trip tests.
- No API keys or secrets in code. Phones on a real network need the page served on a LAN address or `VITE_PUBLIC_URL`; `localhost` QR codes only work on the same machine.
- One primary action per screen, dark high-contrast UI, `prefers-reduced-motion` respected.
