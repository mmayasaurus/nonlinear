import { AppIcon } from '../../parts/app-icon.tsx'
import { Big } from '../../parts/press.tsx'
import { Screen, Small } from '../../parts/screen.tsx'

/** The Mac has said, sealed, that this phone was canceled. The phone has cleared itself. */
export function Gone({ pair }: { pair: string }) {
  return (
    <Screen label="This phone was canceled on your Mac" isLowPlain low={<Big look="yes" href={pair}>Pair it again</Big>}>
      <div className="alone alone-middle">
        <AppIcon />
        <h1>This phone was canceled on your Mac</h1>
        <p>Everything that Nonlinear kept here is gone. Your Mac still has all of it, but for what hadn’t reached it yet.</p>
        <Small>Is it your phone, and you want it back? Pair it again: on your Mac, Preferences, Phones, Add a phone.</Small>
      </div>
    </Screen>
  )
}
