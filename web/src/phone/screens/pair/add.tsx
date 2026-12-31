import { Icon } from '../../../icons/icon.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { AppIcon } from '../../parts/app-icon.tsx'
import { Screen, Small } from '../../parts/screen.tsx'
import { Steps } from '../../parts/steps.tsx'
import './pair.css'

/** The sign of Safari's own page menu. It is Apple's, so it is in no set of ours. */
function PageMenu() {
  return (
    <svg className="page-menu" viewBox="0 0 24 24" role="img" aria-label="the page menu">
      <path d="M4 7h16M4 12h16M4 17h10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

/** Two more of Safari's own signs. */
function Sign({ d }: { d: string }) {
  return <svg width="22" height="22" viewBox="0 0 24 24"><path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

/** In Safari: how it gets onto the Home Screen, in the words of Apple's guide for the iPhone,
    "Turn a website into an app in Safari on iPhone". */
export function AddToHome({ address }: { address: string }) {
  return (
    <Screen label="Put Nonlinear on your Home Screen" isLowPlain low={<SafariBar address={address} />}>
      <div className="alone">
        <AppIcon />
        <div className="pair-says">
          <h1>Put Nonlinear on your Home Screen</h1>
          <p>Nonlinear only works from your Home Screen. It can’t save data in Safari, so nothing appears here.</p>
        </div>
        <Steps>
          {[
            <>Press <PageMenu /> left of the address, then <strong>Share</strong>.</>,
            <>Scroll down, and choose <strong>Add to Home Screen</strong>.</>,
            <>Turn on <strong>Open as Web App</strong>, and press <strong>Add</strong>.</>,
            'Open Nonlinear from your Home Screen.',
          ]}
        </Steps>
        <Small>If your iPhone shows three dots or Share there instead, press that.</Small>
      </div>
    </Screen>
  )
}

/** A picture of Safari's own bar, with an arrow to what is pressed. Nothing here can be pressed. */
function SafariBar({ address }: { address: string }) {
  return (
    <div className="safari" role="img" aria-label="Safari’s own bar: the page menu is left of the address">
      <svg className="safari-arrow" viewBox="0 0 26 34" aria-hidden="true">
        <path d="M13 2v28M4 21l9 9.5 9-9.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="safari-bar" aria-hidden="true">
        <span className="safari-round safari-back"><Icon name="chevron" size={24} /></span>
        <span className="safari-address"><span><PageMenu /></span><span><Words>{address}</Words></span><Sign d="M18.5 9.5A7.5 7.5 0 1 0 19.5 13M19 4.5v5h-5" /></span>
        <span className="safari-round"><Sign d="M8.5 8.5h11v11h-11zM15.5 8V4.5h-11v11H8" /></span>
      </div>
    </div>
  )
}
