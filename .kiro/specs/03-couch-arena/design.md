# Design: 03-couch-arena

## Overview

```
App.tsx ── phone link in URL? ──► PhoneApp: usePhoneSession → <DynamicController/>
        └─ otherwise ───────────► HostApp: useRoomHost → Match ─► RoomHost.morph / score / haptic
                                             │  ▲ effects (joined, ghosted, left, input)
                                             ▼  │
                                      Arena canvas (rAF): match.tick(now) → stepWorld → draw
```

Everything protocol-shaped comes from `@screenlink/core`: the room FSM owns seats, the 30 s grace window, ballots for the modifier vote and the human scores. The app owns game rules and pixels.

## Modules

| File | Role |
|---|---|
| `src/config.ts` | Colors, modifiers, arena size, timings |
| `src/game/engine.ts` | Pure physics and tag rules: `createWorld`, `stepWorld` (mutates for speed, returns crash/tag events) |
| `src/game/bots.ts` | AI racer steering: chase when IT, flee and avoid walls otherwise |
| `src/game/render.ts` | Canvas drawing: floor, ring, skid marks, cars, IT aura, sparks |
| `src/game/rng.ts` | Seeded PRNG (mulberry32) so bots and draws are reproducible |
| `src/host/match.ts` | `Match`: phases, lobby state, manifests, scoring, haptics, HUD snapshot |
| `src/host/HostApp.tsx` | Room host, overlays (lobby, countdown, vote, standings, toasts) |
| `src/host/Arena.tsx` | Canvas element and the animation loop |
| `src/phone/PhoneApp.tsx` | The phone view |

## Match state machine

```mermaid
stateDiagram-v2
  [*] --> lobby
  lobby --> countdown: all humans ready, ≥2 racers
  countdown --> race: 3 s
  race --> vote: 45 s, round < 3
  race --> lobby: 45 s, round 3 (show standings)
  vote --> countdown: 10 s or everyone voted
```

| Phase | Role manifest for `player` | Notes |
|---|---|---|
| lobby | `lobby`, sent per seat (own color + ready) | resent on every lobby change |
| countdown, race | `joystick` (`boost`, tilt on) | cars frozen during countdown |
| vote | `choice-cards`, `purpose: modifier`, 3 cards | ballot id `mod-<round>-<n>` |

## Physics

Fixed step of 1/120 s. Arena 1600 × 900 logical px, scaled to fit the screen.

- The stick sets a target heading; the car turns toward it at 5.5 rad/s, and the stick magnitude is the throttle.
- Velocity is split into forward and lateral parts. Lateral grip (7/s) removes sideways slide, so a lower grip means more drift.
- Boost lasts 0.9 s with a 2.5 s cooldown.
- Walls bounce with restitution 0.55. Cars collide as circles with restitution 0.8.

| Modifier | Effect |
|---|---|
| Low Gravity | grip × 0.25, drag × 0.4 |
| Reverse Boost | boost thrust points backwards |
| Shrinking Ring | ring radius 760 → 300 over the round; outside it a spring pulls cars in |
| Turbo Ghosts | acceleration and top speed × 1.3 |

Tagging: IT touching a non-immune racer passes IT. The old IT is immune for 1.2 s, so there are no instant tag-backs.

## Scoring

Each whole second of race time, every human who is not IT gets `room.score(id, +1)`; AI racers score in `Match`. Human scores live in the room FSM, so a ghost-then-rejoin keeps them (Spec 2, Property 2). A new match resets them with a negative delta.

## Haptics

| Event | Pattern (ms) |
|---|---|
| crash (impact > 220 px/s) | `[40]`, at most every 250 ms per phone |
| tag | `[200]` to the new IT, `[60, 40, 60]` to the tagger |
| round start | `[30]` |

## Testing

The game rules are verified by a throwaway simulation script (bots only, several modifiers): no NaN positions, cars stay inside the walls, tags happen. The room behaviour is already covered by Spec 2's properties.
