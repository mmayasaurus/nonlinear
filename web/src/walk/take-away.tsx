import { Icon } from '../icons/icon.tsx'
import { Button } from '../parts/button.tsx'
import { Dialog } from '../parts/dialog.tsx'
import { clean } from '../parts/markdown.tsx'
import { Refused } from '../screens/said/refused.tsx'
import type { ReturnTo } from '../parts/hanging.ts'
import type { MacPane } from '../wire/MacPane.ts'
import type { Walk } from '../wire/Walk.ts'
import { GoButton, Say } from './pieces.tsx'

export interface TakeAwayProps {
  walk: Walk
  /** Who uses it now: "2 phones still use it." */
  usedBy?: string | undefined
  isSaving?: boolean
  /** Why it didn't work, in the server's words. Drop it when this closes and when it is sent again. */
  refused?: string | undefined
  off?: string | undefined
  onOpenMac: (pane: MacPane) => void
  onYes: () => void
  onClose: () => void
  returnTo?: ReturnTo
}

/** Taking a connection away: what ends, and what stays at the company. Both stand there before
    the press. */
export function TakeAway({ walk: { away, company }, usedBy, isSaving = false, refused, off, onOpenMac, onYes, onClose, returnTo }: TakeAwayProps) {
  // While it is on its way nobody would hear whether it worked.
  const close = () => {
    if (!isSaving || off !== undefined) onClose()
  }
  return (
    <Dialog
      isOpen
      stays
      width={630}
      title={company === null ? 'Take this connection away?' : `Take the connection with ${company} away?`}
      sub={usedBy && clean(usedBy)}
      note="Your issues and your backups on this Mac aren’t touched."
      onClose={close}
      actions={
        <>
          <Button onPress={close}>Keep it</Button>
          <Button look="danger" isPending={isSaving} onPress={onYes} off={off}>Take it away</Button>
        </>
      }
      {...(returnTo && { returnTo })}
    >
      <div className="walk-away">
        <section>
          <h3>What ends here</h3>
          <div className="walk-card">
            <p><Icon name="away" color="mut" /><span><Say>{away.ends}</Say></span></p>
          </div>
        </section>
        <section>
          <h3>{company === null ? 'What stays' : `What stays at ${company}`}</h3>
          <div className="walk-card">
            <p><Icon name="cloud" color="mut" /><span><Say>{away.stays}</Say></span></p>
            {away.does !== '' && (
              <div>
                <p><Say>{away.does}</Say></p>
                <GoButton go={away.go} says={away.go_says} company={company} look="text" onOpenMac={onOpenMac} />
              </div>
            )}
          </div>
        </section>
        {refused !== undefined && !isSaving && <Refused what="It is still connected.">{clean(refused)}</Refused>}
      </div>
    </Dialog>
  )
}
