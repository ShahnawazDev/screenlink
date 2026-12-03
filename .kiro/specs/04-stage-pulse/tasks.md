# Tasks: 04-stage-pulse

- [x] 1. Deck
  - `src/deck/default-deck.md`, `src/deck/parse.ts`, `src/deck/SlideView.tsx` (marked + DOMPurify).
  - _Requirements: 1.1–1.2, 2.4_

- [x] 2. Show orchestration
  - `src/config.ts`, `src/host/show.ts`: slides, laser store, poll and Q&A lifecycle, role manifests, phantom-vote counter.
  - _Requirements: 2.1–2.4, 3.1–3.5_

- [x] 3. Simulated audience
  - `src/host/sim.ts`.
  - _Requirements: 4.1–4.4_

- [x] 4. Screens
  - `src/host/HostApp.tsx` (stage, laser dot, poll bars, Q&A board, sidebar, keyboard, deck editor), `src/phone/PhoneApp.tsx`, `src/App.tsx`, `src/index.css`, `index.html`.
  - _Requirements: 1.1–1.5, 2.2, 3.2–3.4_

- [x] 5. Verify
  - `npm run typecheck`, `npm run build`, throwaway flow script, dev server serves host and phone pages.
