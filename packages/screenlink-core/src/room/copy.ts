import { type HostMessage, type NoticeCode, type NoticeTone, PROTOCOL_VERSION, cleanText } from '../schema'
import type { NoticeCopy, RoomConfig } from './types'

/** Default Signal Ghost micro-copy. Apps may override any line through `RoomConfigInput.copy`. */
export const DEFAULT_COPY: NoticeCopy = {
  WELCOME: "You're in. Keep your hands inside the haunted ride.",
  WELCOME_BACK: 'Back from the spirit realm. Your seat was right where you left it.',
  ROOM_FULL: 'This room is packed. Even the ghosts are standing at the back. Ask the host to free a seat.',
  SEAT_EXPIRED: 'Your seat drifted off into the ether. Grabbing you a fresh one...',
  SEAT_MOVED: 'Your controller floated off to another tab or device. Rejoin here to pull it back.',
  DUPLICATE_VOTE: 'Nice try, phantom voter—one soul, one vote.',
  BALLOT_CLOSED: 'Too late—the ballot box has been sealed.',
  QA_CLOSED: 'Q&A is closed. Your question fades into the fog.',
  QUESTION_RECEIVED: 'Question sent. It now haunts the big screen.',
  RATE_LIMITED: 'No room on the haunted board for that one. Upvote a question close to yours.',
  ROLE_DENIED: "That role needs a secret handshake. You're in the audience for now.",
}

export const NOTICE_TONES: Readonly<Record<NoticeCode, NoticeTone>> = {
  WELCOME: 'success',
  WELCOME_BACK: 'success',
  ROOM_FULL: 'error',
  SEAT_EXPIRED: 'warn',
  SEAT_MOVED: 'warn',
  DUPLICATE_VOTE: 'warn',
  BALLOT_CLOSED: 'warn',
  QA_CLOSED: 'warn',
  QUESTION_RECEIVED: 'success',
  RATE_LIMITED: 'warn',
  ROLE_DENIED: 'warn',
  INFO: 'info',
}

/** Notices the phone acts on, not just shows. They are always sent: an empty app line falls back to the default. */
export const ACTION_NOTICES: ReadonlySet<NoticeCode> = new Set<NoticeCode>([
  'WELCOME',
  'WELCOME_BACK',
  'SEAT_EXPIRED',
  'ROOM_FULL',
  'SEAT_MOVED',
])

/** The NOTICE for `code` in the room's own words, or null when the app silenced it. */
export function noticeMessage(config: RoomConfig, code: Exclude<NoticeCode, 'INFO'>, ts: number): HostMessage | null {
  const line = cleanText(config.copy[code] ?? '', 160).trim()
  const text = line || (ACTION_NOTICES.has(code) ? DEFAULT_COPY[code] : '')
  if (!text) return null
  return { v: PROTOCOL_VERSION, ts: Math.max(0, Math.floor(ts)), type: 'NOTICE', code, tone: NOTICE_TONES[code], text }
}
