# Tasks: 03-couch-arena

- [x] 1. Config and engine
  - `src/config.ts`, `src/game/rng.ts`, `src/game/engine.ts`, `src/game/bots.ts`.
  - _Requirements: 3.1, 5.1_

- [x] 2. Match orchestration
  - `src/host/match.ts`: phases, lobby manifests, vote, scoring through the room, haptics, ghost handling, HUD snapshot.
  - _Requirements: 2.1–2.7, 3.1–3.2, 4.1–4.3, 5.1–5.2_

- [x] 3. Rendering
  - `src/game/render.ts` and `src/host/Arena.tsx` (DPR-aware canvas, fixed-step loop, reduced motion).
  - _Requirements: 1.1, 3.3, 4.1_

- [x] 4. Host and phone screens
  - `src/host/HostApp.tsx` (QR, room code, localhost warning, Open Virtual Phone, Add AI Racers, overlays, toasts), `src/phone/PhoneApp.tsx`, `src/App.tsx`, `src/index.css` (`@source` for core).
  - _Requirements: 1.2–1.6, 2.1, 4.1_

- [x] 5. Verify
  - `npm run typecheck`, `npm run build`, bot-only simulation script, dev server serves the host and phone pages.
