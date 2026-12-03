/** The portal's copy-paste SDK quickstart: a third ScreenLink app (a live lunch vote) in 15 lines. */
export const QUICKSTART = `import { ballotResults, buildPhoneUrl, readPhoneLink, type ControllerManifest } from '@screenlink/core'
import { DynamicController, QrCode, usePhoneSession, useRoomCode, useRoomHost } from '@screenlink/core/react'
import { useEffect } from 'react'

const link = readPhoneLink(location.search) // phones open ?phone=1&room=CODE
const lunch: ControllerManifest = { mode: 'poll', manifestId: 'lunch', revision: 0, pollId: 'lunch', question: 'Lunch?',
  options: [{ id: 'pizza', label: '🍕 Pizza' }, { id: 'tacos', label: '🌮 Tacos' }], locked: false }

const Phone = () => <DynamicController {...usePhoneSession({ app: 'lunch-vote', link: link! }).props} />

function Host() {
  const room = useRoomCode('lunch-vote')
  const { host, snapshot } = useRoomHost({ app: 'lunch-vote', room, config: { maxSeats: 50 } })
  useEffect(() => host?.morph('player', lunch), [host])
  const ballot = snapshot?.room.ballots['lunch']
  return <><QrCode value={buildPhoneUrl(location.href, { room, transport: 'rtc' })} /><pre>{JSON.stringify(ballot && ballotResults(ballot))}</pre></>
}

export const App = () => (link ? <Phone /> : <Host />)
`
