import type { z } from 'zod'

export const DECODE_ERROR_CODES = [
  'NOT_A_STRING',
  'PACKET_TOO_LARGE',
  'INVALID_JSON',
  'UNSUPPORTED_VERSION',
  'UNKNOWN_TYPE',
  'INVALID_PAYLOAD',
] as const

export type DecodeErrorCode = (typeof DECODE_ERROR_CODES)[number]

export interface DecodeIssue {
  path: (string | number)[]
  message: string
}

/** Plain, JSON-serializable error object returned instead of throwing. */
export interface DecodeError {
  code: DecodeErrorCode
  message: string
  issues: DecodeIssue[]
}

export function decodeError(
  code: DecodeErrorCode,
  message: string,
  issues: DecodeIssue[] = [],
): DecodeError {
  return { code, message, issues }
}

export function fromZodError(error: z.ZodError): DecodeError {
  return decodeError(
    'INVALID_PAYLOAD',
    'packet does not match the protocol schema',
    error.issues.map((i) => ({
      path: i.path.map((p) => (typeof p === 'number' ? p : String(p))),
      message: i.message,
    })),
  )
}