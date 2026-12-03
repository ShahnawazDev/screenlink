import { readPhoneLink } from '@screenlink/core'
import { HostApp } from './host/HostApp'
import { PhoneApp } from './phone/PhoneApp'

// One bundle, two screens: a phone link (?phone=1&room=…) opens the controller, anything else the host.
const link = readPhoneLink(window.location.search)

export function App() {
  return link ? <PhoneApp link={link} /> : <HostApp />
}
