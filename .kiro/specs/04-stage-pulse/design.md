# Design: 04-stage-pulse

## Overview

```
App.tsx ── phone link? ──► PhoneApp: usePhoneSession → <DynamicController/>   (presenter or audience)
        └─ otherwise ────► HostApp: useRoomHost → Show ─► RoomHost.morph (presenter / audience roles)
                                       │  ▲ effects: input (SLIDE_NAV, LASER_MOVE, BUTTON, votes), rejected
                                       ▼  │
                          SlideStage + LaserDot + PollResults + QaBoard + AudienceSim
```

## Modules

| File | Role |
|---|---|
| `src/config.ts` | App slug, role names, limits, fallback poll |
| `src/deck/default-deck.md` | The demo deck, imported with `?raw` |
| `src/deck/parse.ts` | `parseDeck(md)`: splits on `---` outside fences, extracts the title and poll block per slide |
| `src/deck/SlideView.tsx` | `marked` → `DOMPurify.sanitize` → slide HTML; the poll block becomes a "poll ready" card |
| `src/host/show.ts` | `Show`: slide index, laser, poll and Q&A lifecycle, manifests per role, phantom-vote counter, toasts |
| `src/host/sim.ts` | `AudienceSim`: 20 voters driven through `RoomHost.inject` |
| `src/host/HostApp.tsx` | Layout, sidebar, keyboard, deck editor dialog |
| `src/phone/PhoneApp.tsx` | Phone view |

## Roles and manifests

Room config: `defaultRole: 'audience'`, `maxSeats: 300`, `roles: { presenter: { max: 2, key } }` with `key = randomToken()` made per host tab.

| State | presenter | audience |
|---|---|---|
| default | `laser-pad`: Prev/Next, actions Launch Poll + Open Q&A | `follow` |
| poll open | `laser-pad`: Close Poll + Q&A action | `poll` (`pollId = poll-<n>`) |
| Q&A open, no poll | `laser-pad`: Launch Poll + Close Q&A | `qa` (room fills the questions) |

Every slide change re-sends both role manifests. The room stamps revisions; phones keep their local poll pick per `pollId`.

## Laser

`LASER_MOVE` arrives up to 60 times a second. The laser position lives in a tiny store outside React; `LaserDot` writes its style directly from an animation frame, so laser motion never re-renders the slide.

## Deck format

```markdown
## Quick poll

```poll
What haunts your deploys most?
- Flaky tests
- Timezones
```
---
## Next slide
```

Slides split on lines that are exactly `---` outside fenced code. The title is the first heading. A poll needs 2–6 options; labels are cut to 60 characters, the question to 200.

## Security

Slides are rendered with `marked` and then sanitized with DOMPurify before `dangerouslySetInnerHTML`, so a pasted deck cannot run script. The presenter key is generated at runtime and only appears in presenter links.

## Phantom votes

The room rejects a duplicate vote with a `rejected` effect (`duplicate-vote`) and sends the phone the `DUPLICATE_VOTE` notice. `Show` counts these and toasts the line on the big screen at most once every 2 s.

## Testing

Deck parsing and the show flow are checked with a throwaway script; the vote rules are Spec 2's properties.
