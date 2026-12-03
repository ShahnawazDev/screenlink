ScreenLink turns phones into live controllers for a shared screen (laptop, TV or projector). A Host app sends a ControllerManifest and the connected phones morph their UI to match, with no page reload. It is a monorepo with these parts:

- **Couch Arena**: a couch party game. The shared screen shows the game; phones act as joysticks, buttons and voting cards for round modifiers.
- **Stage Pulse**: a live presentation companion. Attendees' phones show polls, a laser-pointer pad with slide navigation, and Q&A submit/upvote.
- **Portal**: a landing page linking to both apps.
- **@screenlink/core**: the shared SDK holding the Zod protocol schemas, transport adapters, room state machine and the phone controller renderer.

Phones pair with the Host by scanning a QR code (WebRTC). A BroadcastChannel adapter lets one person test the whole flow offline with a "virtual phone" in a second tab.
