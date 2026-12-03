# ScreenLink

ScreenLink turns phones into live controllers for a shared screen (laptop, TV or projector). The **host** app sends a `ControllerManifest`; every connected **phone** re-renders as that controller in place, with no page reload. Phones pair by scanning a QR code (WebRTC through the free, keyless PeerJS broker). A BroadcastChannel transport lets one person test everything offline with a "virtual phone" window.

## Where to start

- New app: use the `scaffold-screenlink-app` skill. It creates `apps/<slug>` in a ScreenLink checkout with a working host screen and phone controller.
- Which controller to send: `skills/scaffold-screenlink-app/references/manifest-modes.md` lists all seven modes, their fields and the input each one sends back.

## How a ScreenLink app is built

```
phone: usePhoneSession → <DynamicController/>      host: useRoomHost → RoomHost
        sends validated input events  ──────────►  room state machine (seats, ballots, Q&A, scores)
        morphs on each MANIFEST       ◄──────────  host.morph(role, manifest)
```

- `@screenlink/core`: Zod protocol schemas and codec, `RoomHost`, `PhoneSession`, transports, link helpers (`buildPhoneUrl`, `readPhoneLink`), selectors (`ballotResults`, `topQuestions`).
- `@screenlink/core/react`: `DynamicController`, `usePhoneSession`, `useRoomHost`, `useRoomCode`, `PairingCard`, `PairingStatus`, `QrCode`, `openPhoneWindow`, `joinBaseUrl`, `ui` class strings.
- One bundle serves both screens: `readPhoneLink(location.search)` returns link params on a phone URL (`?phone=1&room=CODE&t=rtc|bc`) and `null` on the host.

## Host API in one breath

`host.morph(role, manifest, playerId?)` shows a controller (per seat with `playerId`); `host.onEffect(fn)` delivers `input`, `joined`, `ghosted`, `left` and `rejected` effects; `host.score(id, delta)`, `host.lockBallot(id, locked)`, `host.haptic(id, pattern)`, `host.notify(id, text, tone)`. The room holds a disconnected seat for 30 s ("Signal Ghost"), counts one vote per voter per ballot, and stamps manifest revisions itself (send `revision: 0`).

## Rules

- Apps import only from `@screenlink/core` and `@screenlink/core/react`, never from another app.
- Every message goes through core's Zod schemas. Never hand-build packets; use `RoomHost` and `PhoneSession`. A new message type or mode belongs in `packages/screenlink-core/src/schema`, with fast-check arbitraries and round-trip tests.
- No paid API keys or secrets. Self-host the broker with `VITE_PEERJS_HOST`/`_PORT`/`_PATH`/`_SECURE` if needed.
- Phone UI: dark and high-contrast, one primary action per screen, `prefers-reduced-motion` respected, playful copy for disconnects, errors and duplicate actions.
