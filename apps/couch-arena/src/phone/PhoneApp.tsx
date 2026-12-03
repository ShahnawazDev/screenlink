import { type PhoneLinkParams, peerServerFromEnv } from '@screenlink/core'
import { DynamicController, usePhoneSession } from '@screenlink/core/react'
import { APP_SLUG } from '../config'

const peerServer = peerServerFromEnv(import.meta.env)

export function PhoneApp({ link }: { link: PhoneLinkParams }) {
  const { props } = usePhoneSession({ app: APP_SLUG, link, peerServer })
  return <DynamicController {...props} />
}
