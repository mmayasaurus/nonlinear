import '../theme/theme.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { usualLook, useLook } from '../theme/look.ts'
import { Phone } from './parts/phone.tsx'
import { AddToHome } from './screens/pair/add.tsx'

/** The phone's app. So far it has nothing to talk to: no storage, and no way to the Mac. So it
    says the one thing that is true wherever it is opened, and what connects it puts the other
    screens here. */
function PhoneApp() {
  // The look of the Mac comes with the pairing. Until then it goes by the iPhone.
  useLook(usualLook)
  return <div className="phone-page"><Phone><AddToHome address={window.location.host} /></Phone></div>
}

const root = document.getElementById('root')
if (!root) throw new Error('phone.html has no element with the id "root".')
createRoot(root).render(<StrictMode><PhoneApp /></StrictMode>)
