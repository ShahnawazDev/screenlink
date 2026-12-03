# Design: 05-bugfix-ghost-it

## Root cause

Two places treated a ghost car as a normal car:

1. `apps/couch-arena/src/game/engine.ts`, `collideCars`: the pair loop ran for every pair. `tryTag` refused to tag *into* a ghost (`other.ghost`), but nothing stopped a ghost IT car from tagging *out*, and the push-apart and bounce ran for ghost pairs too.
2. `apps/couch-arena/src/host/match.ts`, `onEffect('ghosted')`: it set `car.ghost = true` and cleared the stick, but never looked at `world.itId`.

## Fix

1. `collideCars` skips any pair where either car is a ghost (`if (a.ghost || b.ghost) continue`). Ghosts still bounce off walls through `wallBounce`, which runs per car.
2. On `ghosted`, if the ghost is IT and the match is not in the lobby, `Match` picks a new IT among the live cars with the seeded RNG and toasts "IT passes to {name}." With no live car left, IT is `null` until someone returns. `startCountdown` already picks IT among live cars only.

## Correctness properties

**Property 1, ghosts are intangible (fixed behavior).** For any world of 2–4 cars at random positions and speeds, any IT choice and any ghost subset, one `stepWorld` step emits no `tag` event involving a ghost, emits no car-pair `crash` involving a ghost, and moves each ghost exactly as if it were alone in the arena.
_Validates: Expected 2, Current 2–3_

**Property 2, live cars still collide (unchanged behavior).** For any two overlapping live cars, one step leaves them no closer than they started, and if one of them is IT and the other is not immune, IT passes.
_Validates: Unchanged 1_

**Example, IT hand-off.** A match with one human (IT) and three AI racers: ghosting the human moves IT to an AI racer; rejoining does not move IT back.
_Validates: Expected 1, Unchanged 3–4_

Property 1 fails on the pre-fix engine: with a ghost IT overlapping a live car, `tag` fires and both cars are pushed apart.
