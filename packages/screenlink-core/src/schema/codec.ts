import type { z } from 'zod'
import { type DecodeError, decodeError, fromZodError } from './errors'
import { PHONE_MESSAGE_TYPES, PhoneMessage } from './events'
import { HOST_MESSAGE_TYPES, HostMessage } from './manifest'
import { PROTOCOL_VERSION } from './primitives'

export const MAX_PACKET_BYTES = 16 * 1024

export type DecodeResult<T> = { ok: true; value: T } | { ok: false; error: DecodeError }

const encoder = new TextEncoder()

const fail = (error: DecodeError): { ok: false; error: DecodeError } => ({ ok: false, error })

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function decodeWith<T>(
  raw: unknown,
  schema: z.ZodType<T>,
  knownTypes: readonly string[],
): DecodeResult<T> {
  try {
    if (typeof raw !== 'string') {
      return fail(decodeError('NOT_A_STRING', 'packet must be a string'))
    }
    // UTF-8 never needs more than 3 bytes per UTF-16 unit, so only measure when it could matter.
    if (
      raw.length > MAX_PACKET_BYTES ||
      (raw.length * 3 > MAX_PACKET_BYTES && encoder.encode(raw).byteLength > MAX_PACKET_BYTES)
    ) {
      return fail(decodeError('PACKET_TOO_LARGE', `packet exceeds ${MAX_PACKET_BYTES} bytes`))
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return fail(decodeError('INVALID_JSON', 'packet is not valid JSON'))
    }

    if (isRecord(parsed)) {
      if (Object.hasOwn(parsed, 'v') && parsed.v !== PROTOCOL_VERSION) {
        return fail(decodeError('UNSUPPORTED_VERSION', `expected protocol version ${PROTOCOL_VERSION}`))
      }
      const type = Object.hasOwn(parsed, 'type') ? parsed.type : undefined
      if (typeof type === 'string' && !knownTypes.includes(type)) {
        return fail(decodeError('UNKNOWN_TYPE', 'unknown packet type'))
      }
    }

    const result = schema.safeParse(parsed)
    if (!result.success) return fail(fromZodError(result.error))
    return { ok: true, value: result.data }
  } catch {
    return fail(decodeError('INVALID_PAYLOAD', 'internal validation error'))
  }
}

export const decodeHostMessage = (raw: unknown): DecodeResult<HostMessage> =>
  decodeWith<HostMessage>(raw, HostMessage, HOST_MESSAGE_TYPES)

export const decodePhoneMessage = (raw: unknown): DecodeResult<PhoneMessage> =>
  decodeWith<PhoneMessage>(raw, PhoneMessage, PHONE_MESSAGE_TYPES)

/** Every packet we send must be one the other side will accept. */
function fits(raw: string): string {
  if (raw.length * 3 > MAX_PACKET_BYTES && encoder.encode(raw).byteLength > MAX_PACKET_BYTES) {
    throw new RangeError(`packet exceeds ${MAX_PACKET_BYTES} bytes`)
  }
  return raw
}

/** Throws on an invalid or oversized message: encoding bad data is a programmer error. */
export const encodeHostMessage = (msg: HostMessage): string => fits(JSON.stringify(HostMessage.parse(msg)))

export const encodePhoneMessage = (msg: PhoneMessage): string => fits(JSON.stringify(PhoneMessage.parse(msg)))