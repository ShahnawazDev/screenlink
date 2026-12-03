import { z } from 'zod'
import { Id, PROTOCOL_VERSION, Seq, SignedUnit, Timestamp, UnitInterval, label } from './primitives'

const env = { v: z.literal(PROTOCOL_VERSION), ts: Timestamp, playerId: Id }
const input = { ...env, seq: Seq }

export const INPUT_EVENT_TYPES = [
  'JOYSTICK',
  'BUTTON',
  'POLL_VOTE',
  'LASER_MOVE',
  'SLIDE_NAV',
  'QA_SUBMIT',
  'QA_UPVOTE',
  'CARD_VOTE',
  'LOBBY_UPDATE',
] as const

export const LIFECYCLE_EVENT_TYPES = ['JOIN', 'HEARTBEAT', 'DISCONNECT', 'REJOIN'] as const

export const PHONE_MESSAGE_TYPES = [...INPUT_EVENT_TYPES, ...LIFECYCLE_EVENT_TYPES] as const

export const InputEvent = z.discriminatedUnion('type', [
  z.strictObject({ ...input, type: z.literal('JOYSTICK'), x: SignedUnit, y: SignedUnit }),
  z.strictObject({ ...input, type: z.literal('BUTTON'), buttonId: Id, pressed: z.boolean() }),
  z.strictObject({ ...input, type: z.literal('POLL_VOTE'), pollId: Id, optionId: Id }),
  /** `active: false` means the thumb left the pad; absent means true. */
  z.strictObject({
    ...input,
    type: z.literal('LASER_MOVE'),
    x: UnitInterval,
    y: UnitInterval,
    active: z.boolean().optional(),
  }),
  z.strictObject({ ...input, type: z.literal('SLIDE_NAV'), direction: z.enum(['prev', 'next']) }),
  z.strictObject({ ...input, type: z.literal('QA_SUBMIT'), text: label(280) }),
  z.strictObject({ ...input, type: z.literal('QA_UPVOTE'), questionId: Id }),
  z.strictObject({ ...input, type: z.literal('CARD_VOTE'), roundId: Id, cardId: Id }),
  z.strictObject({ ...input, type: z.literal('LOBBY_UPDATE'), colorId: Id, ready: z.boolean() }),
])
export type InputEvent = z.infer<typeof InputEvent>

export const LifecycleEvent = z.discriminatedUnion('type', [
  /** `role` asks for a non-default role; `key` proves the phone may have it (e.g. the presenter link). */
  z.strictObject({
    ...env,
    type: z.literal('JOIN'),
    displayName: label(24),
    role: Id.optional(),
    key: z.string().min(1).max(128).optional(),
  }),
  z.strictObject({ ...env, type: z.literal('HEARTBEAT') }),
  z.strictObject({
    ...env,
    type: z.literal('DISCONNECT'),
    reason: z.enum(['user', 'timeout', 'transport']),
  }),
  z.strictObject({ ...env, type: z.literal('REJOIN'), lastSeq: Seq }),
])
export type LifecycleEvent = z.infer<typeof LifecycleEvent>

/** Phone -> Host: every input and lifecycle event. */
export const PhoneMessage = z.union([InputEvent, LifecycleEvent])
export type PhoneMessage = z.infer<typeof PhoneMessage>

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

/**
 * An input event before the phone session stamps its envelope (`v`, `ts`, `playerId`, `seq`).
 * JOYSTICK uses screen axes: x grows to the right, y grows downward.
 */
export type InputDraft = DistributiveOmit<InputEvent, 'v' | 'ts' | 'playerId' | 'seq'>
