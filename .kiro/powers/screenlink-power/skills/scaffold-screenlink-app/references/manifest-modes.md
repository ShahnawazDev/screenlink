# Controller modes

Every manifest has `mode`, `manifestId` (1–64 chars) and `revision` (send `0`; the room stamps it). `RoomHost.morph` validates the manifest and throws on an invalid one. Limits below are the schema's, from `packages/screenlink-core/src/schema/manifest.ts`.

| Mode | Fields | The phone sends |
|---|---|---|
| `joystick` | `stick: { deadzone }` in [0, 1); `buttons`: 1–4 `{ id, label ≤24, kind?: 'action' \| 'boost' }`; `tilt?: { enabled }` | `JOYSTICK { x, y }` in [-1, 1] (x right, y down), at most once per frame and only on change; `BUTTON { buttonId, pressed }` on press and release |
| `poll` | `pollId`; `question` ≤200; `options`: 2–6 `{ id, label ≤60 }` with unique ids; `locked` | `POLL_VOTE { pollId, optionId }` |
| `choice-cards` | `roundId`; `purpose: 'modifier' \| 'qa-upvote'`; `cards`: 2–4 `{ id, title ≤40, body? ≤140 }` | `CARD_VOTE { roundId, cardId }` |
| `laser-pad` | `slideIndex < slideCount`; `showPrevNext`; `haptics: { pulseMs }` 0–500; `actions?`: up to 3 `{ id, label ≤24 }` | `LASER_MOVE { x, y, active? }` in [0, 1]; `SLIDE_NAV { direction: 'prev' \| 'next' }`; `BUTTON { buttonId: <action id>, pressed: true }` |
| `lobby` | `title` ≤60; `colors`: 2–8 `{ id, label ≤24, hex: '#rrggbb', taken }`; `selectedColorId` (one of `colors`, or `null`); `ready` | `LOBBY_UPDATE { colorId, ready }`. Send it per seat (`morph(role, m, playerId)`) so each phone sees its own pick |
| `follow` | `slideIndex < slideCount`; `title` ≤120; `caption?` ≤200 | nothing |
| `qa` | `sessionId`; `prompt` ≤120; `canSubmit`; `questions` (the room fills these with the top 10) | `QA_SUBMIT { text ≤280 }`; `QA_UPVOTE { questionId }` |

## What the room does for you

- A `poll` or `choice-cards` manifest opens a ballot under `pollId` / `roundId`. Each voter counts once; a repeat gets the "Nice try, phantom voter—one soul, one vote." notice. Read tallies with `ballotResults(state.ballots[id])` and close with `host.lockBallot(id, true)`.
- A `qa` manifest shows the room's own questions, ranked by upvotes, and refreshes on every new question or upvote. Limits: `maxQuestions` (50) and `maxQuestionsPerSeat` (3) in the room config.
- Stale joystick, button, laser and lobby packets (an older `seq`) are dropped.
- A phone that disconnects becomes a ghost seat for `graceMs` (30 s): `ghosted` then `joined { rejoined: true }`, or `left { reason: 'expired' }`.

## Host to phone, besides manifests

- `host.notify(playerId, text, tone)`: a toast on that phone (≤160 chars).
- `host.haptic(playerId, [ms, gap, ms, ...])`: vibration, up to 10 steps of 0–1000 ms.

## Roles

`config.roles: { presenter: { max: 1, key } }` adds a role beyond `defaultRole` ('player'). A phone asks for it with a link built by `buildPhoneUrl(base, { room, transport, role: 'presenter', key })`. A wrong key or a full role seats it in the default role and sends `ROLE_DENIED`. Make the key with `randomToken()` at runtime, never in code.
