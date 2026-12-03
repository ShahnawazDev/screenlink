import { z } from 'zod'
import { HexColor, Id, PROTOCOL_VERSION, Seq, Timestamp, hasUniqueIds, label, text } from './primitives'

const base = { manifestId: Id, revision: Seq }

const slideBounds = {
  check: (m: { slideIndex: number; slideCount: number }) => m.slideIndex < m.slideCount,
  params: { message: 'slideIndex must be less than slideCount', path: ['slideIndex'] },
}

export const JoystickManifest = z.strictObject({
  mode: z.literal('joystick'),
  ...base,
  stick: z.strictObject({ deadzone: z.number().min(0).lt(1) }),
  buttons: z
    .array(
      z.strictObject({
        id: Id,
        label: label(24),
        kind: z.enum(['action', 'boost']).optional(),
      }),
    )
    .min(1)
    .max(4),
  tilt: z.strictObject({ enabled: z.boolean() }).optional(),
}).refine((m) => hasUniqueIds(m.buttons), {
  message: 'button ids must be unique',
  path: ['buttons'],
})

export const PollManifest = z
  .strictObject({
    mode: z.literal('poll'),
    ...base,
    pollId: Id,
    question: label(200),
    options: z.array(z.strictObject({ id: Id, label: label(60) })).min(2).max(6),
    locked: z.boolean(),
  })
  .refine((m) => hasUniqueIds(m.options), {
    message: 'option ids must be unique',
    path: ['options'],
  })

export const LaserPadManifest = z
  .strictObject({
    mode: z.literal('laser-pad'),
    ...base,
    slideIndex: Seq,
    slideCount: z.number().int().min(1),
    showPrevNext: z.boolean(),
    haptics: z.strictObject({ pulseMs: z.number().int().min(0).max(500) }),
    /** Extra presenter buttons, e.g. "Launch Poll". Pressing one sends BUTTON { buttonId }. */
    actions: z
      .array(z.strictObject({ id: Id, label: label(24) }))
      .max(3)
      .optional(),
  })
  .refine(slideBounds.check, slideBounds.params)
  .refine((m) => m.actions === undefined || hasUniqueIds(m.actions), {
    message: 'action ids must be unique',
    path: ['actions'],
  })

export const ChoiceCardsManifest = z
  .strictObject({
    mode: z.literal('choice-cards'),
    ...base,
    roundId: Id,
    purpose: z.enum(['modifier', 'qa-upvote']),
    cards: z
      .array(
        z.strictObject({
          id: Id,
          title: label(40),
          body: text(140).optional(),
        }),
      )
      .min(2)
      .max(4),
  })
  .refine((m) => hasUniqueIds(m.cards), {
    message: 'card ids must be unique',
    path: ['cards'],
  })

/** Pre-game lobby: pick a colour, then ready up. Sent per seat so `selectedColorId` and `ready` are that phone's own. */
export const LobbyManifest = z
  .strictObject({
    mode: z.literal('lobby'),
    ...base,
    title: label(60),
    colors: z
      .array(z.strictObject({ id: Id, label: label(24), hex: HexColor, taken: z.boolean() }))
      .min(2)
      .max(8),
    selectedColorId: Id.nullable(),
    ready: z.boolean(),
  })
  .refine((m) => hasUniqueIds(m.colors), { message: 'color ids must be unique', path: ['colors'] })
  .refine((m) => m.selectedColorId === null || m.colors.some((c) => c.id === m.selectedColorId), {
    message: 'selectedColorId must be one of colors',
    path: ['selectedColorId'],
  })

/** Audience view between interactions: which slide the room is on. */
export const FollowManifest = z
  .strictObject({
    mode: z.literal('follow'),
    ...base,
    slideIndex: Seq,
    slideCount: z.number().int().min(1),
    title: text(120),
    caption: text(200).optional(),
  })
  .refine(slideBounds.check, slideBounds.params)

/** Live Q&A. The room fills `questions` (top 10 by votes); the phone remembers its own upvotes. */
export const QaManifest = z
  .strictObject({
    mode: z.literal('qa'),
    ...base,
    sessionId: Id,
    prompt: label(120),
    canSubmit: z.boolean(),
    questions: z.array(z.strictObject({ id: Id, text: label(280), votes: Seq })).max(10),
  })
  .refine((m) => hasUniqueIds(m.questions), {
    message: 'question ids must be unique',
    path: ['questions'],
  })

export const CONTROLLER_MODES = [
  'joystick',
  'poll',
  'laser-pad',
  'choice-cards',
  'lobby',
  'follow',
  'qa',
] as const
export type ControllerMode = (typeof CONTROLLER_MODES)[number]

export const ControllerManifest = z.discriminatedUnion('mode', [
  JoystickManifest,
  PollManifest,
  LaserPadManifest,
  ChoiceCardsManifest,
  LobbyManifest,
  FollowManifest,
  QaManifest,
])
export type ControllerManifest = z.infer<typeof ControllerManifest>
export type JoystickManifest = z.infer<typeof JoystickManifest>
export type PollManifest = z.infer<typeof PollManifest>
export type LaserPadManifest = z.infer<typeof LaserPadManifest>
export type ChoiceCardsManifest = z.infer<typeof ChoiceCardsManifest>
export type LobbyManifest = z.infer<typeof LobbyManifest>
export type FollowManifest = z.infer<typeof FollowManifest>
export type QaManifest = z.infer<typeof QaManifest>

export const NOTICE_CODES = [
  'WELCOME',
  'WELCOME_BACK',
  'ROOM_FULL',
  'SEAT_EXPIRED',
  'DUPLICATE_VOTE',
  'BALLOT_CLOSED',
  'QA_CLOSED',
  'QUESTION_RECEIVED',
  'RATE_LIMITED',
  'ROLE_DENIED',
  'SEAT_MOVED',
  'INFO',
] as const
export const NoticeCode = z.enum(NOTICE_CODES)
export type NoticeCode = z.infer<typeof NoticeCode>
export const NoticeTone = z.enum(['info', 'success', 'warn', 'error'])
export type NoticeTone = z.infer<typeof NoticeTone>

export const HOST_MESSAGE_TYPES = ['MANIFEST', 'NOTICE', 'HAPTIC', 'PONG'] as const

const hostEnv = { v: z.literal(PROTOCOL_VERSION), ts: Timestamp }

/** Host -> Phone envelope. */
export const HostMessage = z.discriminatedUnion('type', [
  z.strictObject({ ...hostEnv, type: z.literal('MANIFEST'), manifest: ControllerManifest }),
  z.strictObject({ ...hostEnv, type: z.literal('NOTICE'), code: NoticeCode, tone: NoticeTone, text: label(160) }),
  /** Vibration pattern in ms (on, off, on, ...), passed to navigator.vibrate. */
  z.strictObject({
    ...hostEnv,
    type: z.literal('HAPTIC'),
    pattern: z.array(z.number().int().min(0).max(1000)).min(1).max(10),
  }),
  z.strictObject({ ...hostEnv, type: z.literal('PONG') }),
])
export type HostMessage = z.infer<typeof HostMessage>
