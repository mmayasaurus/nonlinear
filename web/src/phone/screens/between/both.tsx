import type { ReactElement } from 'react'
import { Lead, MayBeOff } from '../../../parts/button.tsx'
import type { IconName } from '../../../icons/icons.ts'
import { Words } from '../../../parts/long-words.tsx'
import { Goes } from '../../parts/goes.tsx'
import { Sheet } from '../../parts/sheet.tsx'

interface One {
  icon: IconName | ReactElement
  /** "Keep High", "Change it to Medium". */
  press: string
  /** Whose it is, and since when. */
  note: string
  onPress: () => void
}

interface BothProps {
  issue: string
  /** "agent-a changed the priority before your change came in" */
  title: string
  /** "You changed it at 3:20 PM, without internet." */
  sub: string
  theirs: One
  mine: One
  isOpen: boolean
  /** Closed without an answer. Both values are still there, and the question comes again. */
  onClose: () => void
}

/** Something was changed twice. The phone asks which one counts, and neither goes without a
    word. */
export function Both({ issue, title, sub, theirs, mine, isOpen, onClose }: BothProps) {
  return (
    <Sheet title={title} about={issue} isOpen={isOpen} onClose={onClose} close="Later" role="alertdialog">
      <p className="between-text"><Words>{sub}</Words> Which version should you keep?</p>
      <div className="both-of-phone">
        {[theirs, mine].map((one) => (
          <Goes key={one.press}>
            <MayBeOff className="way" onPress={one.onPress}>
              <Lead icon={one.icon} size={24} />
              <span><strong><Words>{one.press}</Words></strong><span className="small"><Words>{one.note}</Words></span></span>
            </MayBeOff>
          </Goes>
        ))}
      </div>
    </Sheet>
  )
}
