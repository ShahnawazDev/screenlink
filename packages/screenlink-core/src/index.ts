// @screenlink/core: protocol, room state machine, transports and phone session. No React here;
// the renderer lives in "@screenlink/core/react".
export * from './schema'
export * from './room'
export {
  RoomHost,
  type RoomHostOptions,
  type RoomHostSnapshot,
  type TransportInfo,
} from './room/host'
export * from './transport'
export * from './phone'
