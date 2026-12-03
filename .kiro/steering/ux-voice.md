---
inclusion: fileMatch
fileMatchPattern: "apps/**/*.tsx"
---

## UX & Voice Guidelines

Apply these rules to all React components in `apps/**/*.tsx` files.

### Visual Design

- Use a clean, modern dark UI with high contrast
- Ensure one unmistakable primary CTA per screen
- Support reduced motion for accessibility (respect prefers-reduced-motion)
- Use Tailwind CSS for styling; leverage the existing dark theme

### Micro-copy

- Use playful, mischievous micro-copy for disconnect/error/duplicate-action states
- Examples:
  - "Signal Ghost detected – trying to reconnect..."
  - "Oops, looks like we're already dancing with that one!"
  - "Double-tap confirmed. No time travel, sorry."
- Keep toast messages witty but clear
- Avoid robotic or sterile language in non-critical messages

### Feedback Components

- Add a "Signal Ghost" status indicator for reconnect scenarios
- Use subtle animations for transitions where motion is not reduced
- Error states should be informative but not visually jarring