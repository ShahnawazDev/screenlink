# Requirements: 03-couch-arena

## Introduction

Couch Arena is a 2–4 player top-down drift-tag game. The laptop or TV runs the Host screen; phones are the controllers. It imports only from `@screenlink/core` and `@screenlink/core/react`.

## Glossary

- **Racer**: a car in the arena, driven by a phone (human) or by the host (AI racer).
- **IT**: the racer who is "it". Touching another racer passes IT on.
- **Modifier**: a rule change for one round, chosen by vote.

## Requirement 1: Host screen

1. THE Host screen SHALL render the arena on a canvas at the display's frame rate (60 FPS target) with a fixed physics step.
2. THE Host screen SHALL show a QR code and the room code. The QR code SHALL encode a WebRTC phone link built from `VITE_PUBLIC_URL` when set, else the page's own address.
3. WHEN the page is served from `localhost`, THE Host screen SHALL warn that phones cannot reach it and say how to serve it on the LAN.
4. THE Host screen SHALL offer "Open Virtual Phone", which opens a phone-sized window connected over BroadcastChannel.
5. THE Host screen SHALL offer "Add AI Racers", which fills the empty racer slots (up to 4) with AI racers so one person can play at once.
6. EACH screen SHALL have one primary call to action: "Open Virtual Phone" while nobody has joined, "Add AI Racers" while fewer than 2 racers are present.

## Requirement 2: Match flow and phone morphing

1. IN the lobby, each phone SHALL show the `lobby` controller: a color picker (colors taken by others disabled) and a Ready button.
2. WHEN every human racer has a color and is ready, AND there are at least 2 racers, THE match SHALL count down 3 seconds and start round 1.
3. DURING the countdown and the race, every phone SHALL show the `joystick` controller: analog stick, Boost button and optional tilt steering.
4. A race round SHALL last 45 seconds. A racer earns 1 point for each second it is not IT.
5. BETWEEN rounds, phones SHALL show `choice-cards` with 3 modifiers drawn from Low Gravity, Reverse Boost, Shrinking Ring and Turbo Ghosts. The vote SHALL end after 10 seconds or when every connected human has voted; ties are broken at random; with no votes the modifier is random.
6. AFTER the vote, phones SHALL morph straight back to the joystick for the next round's countdown.
7. AFTER round 3, THE Host screen SHALL show the final standings and phones SHALL return to the lobby, ready flags cleared.

## Requirement 3: Feel

1. WHEN a racer crashes into a wall or another racer hard enough, THE host SHALL send that phone a short haptic pulse, at most once per 250 ms.
2. WHEN a racer is tagged or becomes IT, THE host SHALL send a distinct haptic pattern.
3. THE canvas SHALL show drift skid marks, an IT aura and crash sparks, and SHALL drop sparks and screen motion under `prefers-reduced-motion`.

## Requirement 4: Signal Ghost

1. WHEN a human's phone disconnects mid-round, THE Host screen SHALL toast "{name} crossed into the spirit realm—holding their seat for 30s" and draw their car as a ghost with a countdown.
2. WHILE ghosted, the car SHALL get no input. Its points SHALL be kept.
3. WHEN the phone returns within 30 s, it SHALL get its car and score back. WHEN the window passes, the car SHALL leave the arena.

## Requirement 5: Seats

1. THE room SHALL seat at most 4 humans. AI racers SHALL give up their slot to a human who joins.
2. A human who joins mid-match SHALL get a free color and a car at once.

## Non-goals

- Persisting matches across a host reload. Phones reconnect and rejoin a fresh lobby.
- Online matchmaking between rooms.
