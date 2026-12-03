import { z } from 'zod'
import { MAX_PACKET_BYTES } from '../schema'

export const HOST_PEER = 'host'
export const EVERYONE = '*'

/**
 * The wrapper the BroadcastChannel adapter puts around each protocol string, so one channel
 * can carry a host and many phones. `data` is still validated by the codec on arrival.
 */
export const BroadcastFrame = z.strictObject({
  sl: z.literal(1),
  kind: z.enum(['hello', 'data', 'bye']),
  from: z.string().min(1).max(64),
  to: z.string().min(1).max(64),
  data: z.string().max(MAX_PACKET_BYTES).optional(),
})
export type BroadcastFrame = z.infer<typeof BroadcastFrame>

export const channelName = (room: string): string => `screenlink:${room}`
