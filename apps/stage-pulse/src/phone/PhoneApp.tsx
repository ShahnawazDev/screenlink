import { type PhoneLinkParams, peerServerFromEnv } from '@screenlink/core'
import { DynamicController, usePhoneSession } from '@screenlink/core/react'
import { APP_SLUG } from '../config'

const peerServer = peerServerFromEnv(import.meta.env)

/** Presenter and audience phones share this view: the room's manifest decides which controller appears. */
export function PhoneApp({ link }: { link: PhoneLinkParams }) {
  const { props } = usePhoneSession({ app: APP_SLUG, link, peerServer })
  return <DynamicController {...props} />
}
