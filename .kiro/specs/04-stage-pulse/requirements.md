# Requirements: 04-stage-pulse

## Introduction

Stage Pulse is a live presentation companion. The projector or laptop runs the Host screen with a Markdown slide deck; the presenter's phone becomes a laser pointer and remote; audience phones follow along, vote in polls and ask questions. It imports only from `@screenlink/core` and `@screenlink/core/react`.

## Glossary

- **Deck**: Markdown slides separated by lines containing only `---`.
- **Poll block**: a fenced code block with the language `poll` inside a slide: first line the question, `- ` lines the 2–6 options.
- **Presenter key**: a random token made when the host starts. Only links carrying it may join as presenter.

## Requirement 1: Host screen

1. THE Host screen SHALL load a built-in demo deck, render one slide at a time from sanitized Markdown, and show the slide number.
2. THE Host screen SHALL let the user paste a custom deck, split it on `---` lines outside code fences, and keep it in `localStorage`; a reset SHALL restore the demo deck.
3. THE Host screen SHALL show an audience QR code and room code, with the localhost warning from core.
4. THE Host screen SHALL offer "Open Presenter Phone", "Open Audience Phone" and a "Simulate 20 Audience Voters" toggle.
5. THE Host screen SHALL accept keyboard control: arrows/space/PageUp/PageDown for slides, P to launch or close a poll, Q to open or close Q&A, Esc to dismiss results.

## Requirement 2: Presenter phone

1. THE presenter phone SHALL show the `laser-pad` controller with Prev/Next and actions "Launch Poll" or "Close Poll", and "Open Q&A" or "Close Q&A".
2. WHILE the presenter's thumb is on the pad, THE Host screen SHALL draw a glowing red laser dot at the matching point of the slide, and hide it when the thumb lifts or after 2 s without movement.
3. A JOIN asking for the presenter role without the presenter key SHALL be seated as audience (core `ROLE_DENIED`).
4. "Launch Poll" SHALL use the current slide's poll block, else the next poll in the deck, else a built-in fallback poll.

## Requirement 3: Audience phones

1. BY default audience phones SHALL show `follow` (slide number and title), updated on every slide change.
2. WHILE a poll is open, audience phones SHALL show `poll`; votes SHALL drive animated bars on the Host screen (no animation under reduced motion).
3. A second vote from the same phone SHALL be refused with "Nice try, phantom voter—one soul, one vote." on the phone, and the Host screen SHALL count blocked phantom votes.
4. WHILE Q&A is open, audience phones SHALL show `qa` (submit and upvote), and the Host screen SHALL list the top questions live.
5. WHEN a poll closes, audience phones SHALL return to Q&A if it is open, else to `follow`; the Host screen SHALL keep the results until the next slide or Esc.

## Requirement 4: Simulated audience

1. THE toggle SHALL seat 20 simulated voters through the room's own message path (`RoomHost.inject`), so their votes obey the same rules as real phones.
2. WHILE a poll is open, each simulated voter SHALL vote once after a random delay, and about a quarter SHALL try a duplicate vote.
3. WHILE Q&A is open, simulated voters SHALL now and then submit canned questions and upvote others.
4. Turning the toggle off SHALL remove their seats.

## Non-goals

- Speaker notes, slide transitions, images uploaded from disk.
