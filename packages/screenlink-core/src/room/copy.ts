import type { NoticeCode, NoticeTone } from '../schema'
import type { NoticeCopy } from './types'

/** Default Signal Ghost micro-copy. Apps may override any line through `RoomConfigInput.copy`. */
export const DEFAULT_COPY: NoticeCopy = {
  WELCOME: "You're in. Keep your hands inside the haunted ride.",
  WELCOME_BACK: 'Back from the spirit realm. Your seat was right where you left it.',
  ROOM_FULL: 'This room is packed. Even the ghosts are standing at the back.',
  SEAT_EXPIRED: 'Your seat drifted off into the ether. Grabbing you a fresh one...',
  DUPLICATE_VOTE: 'Nice try, phantom voter—one soul, one vote.',
  BALLOT_CLOSED: 'Too late—the ballot box has been sealed.',
  QA_CLOSED: 'Q&A is closed. Your question fades into the fog.',
  QUESTION_RECEIVED: 'Question sent. It now haunts the big screen.',
  RATE_LIMITED: 'Easy there—give the other spirits a turn.',
  ROLE_DENIED: "That role needs a secret handshake. You're in the audience for now.",
}

export const NOTICE_TONES: Readonly<Record<NoticeCode, NoticeTone>> = {
  WELCOME: 'success',
  WELCOME_BACK: 'success',
  ROOM_FULL: 'error',
  SEAT_EXPIRED: 'warn',
  DUPLICATE_VOTE: 'warn',
  BALLOT_CLOSED: 'warn',
  QA_CLOSED: 'warn',
  QUESTION_RECEIVED: 'success',
  RATE_LIMITED: 'warn',
  ROLE_DENIED: 'warn',
  INFO: 'info',
}
