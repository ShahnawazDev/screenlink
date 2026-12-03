# Stage Pulse 👻

### Your phone is now part of this talk

Scan the QR code on the right to join. No app, no login, no page reloads.

---

## How it works

1. The big screen sends a **ControllerManifest**
2. Every phone in the room morphs to match it
3. Taps, votes and laser moves flow back in real time

```ts
room.morph('audience', { mode: 'poll', pollId, question, options, locked: false })
```

---

## Quick poll

```poll
What haunts your deploys the most?
- Flaky tests
- Timezones
- Cache invalidation
- Naming things
```

Presenter: tap **Launch Poll**. Everyone else: vote on your phone.

---

## The laser is real

Presenter, drag your thumb across the laser pad.

The red dot you see here is your phone, live, at up to 60 updates a second.

---

## One soul, one vote

| Packet | What the room does |
| --- | --- |
| First vote | Counted |
| Same vote again | Refused, with a polite haunting |
| Vote after the poll closes | Refused |

Try voting twice. The phantom voter detector is watching.

---

## Signal Ghost

Lose your connection and your seat is held for **30 seconds**.

Come back in time and you pick up right where you left off.

---

## Rate the vibes

```poll
How spooky was this talk?
- Mildly haunted
- Properly possessed
- I have seen a ghost
```

---

## Questions?

Presenter: tap **Open Q&A**.

Ask on your phone, and upvote the questions you want answered.

---

# Thanks! 🎃

Built with **ScreenLink**: phones as live controllers for any shared screen.
