import { AppIcon } from '../../parts/app-icon.tsx'
import { Big } from '../../parts/press.tsx'
import { Screen, Small } from '../../parts/screen.tsx'

/** The Mac has said, sealed, that this phone was canceled. The phone has cleared itself. */
export function Gone({ pair }: { pair: string }) {
  return (
    <Screen label="This phone was disconnected on your Mac" isLowPlain low={<Big look="yes" href={pair}>Pair again</Big>}>
      <div className="alone alone-middle">
        <AppIcon />
        <h1>This phone was disconnected on your Mac</h1>
        <p>Nonlinear cleared its data from this phone. Your Mac still has everything it received. Unsent changes are lost.</p>
        <Small>To pair this phone again, open Settings on your Mac, choose Phones and other devices, then Add a phone.</Small>
      </div>
    </Screen>
  )
}
