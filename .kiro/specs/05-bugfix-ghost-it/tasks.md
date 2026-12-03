# Tasks: 05-bugfix-ghost-it

- [x] 1. Engine: skip ghost pairs in `collideCars`
  - _Expected 2; Unchanged 1–2_

- [x] 2. Match: pass IT on when the IT racer is ghosted
  - _Expected 1; Unchanged 3–4_

- [x] 3. Property tests
  - `apps/couch-arena/src/game/engine.ghost.test.ts`: Properties 1 and 2 (1,000 runs each) and the IT hand-off example.
  - Check Property 1 fails with task 1 reverted.

- [x] 4. Verify
  - `npm run typecheck`, `npm run test`, and the browser drop-and-rejoin run.
