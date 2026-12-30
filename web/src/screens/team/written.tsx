import { useRef } from 'react'
import { Button } from '../../parts/button.tsx'
import type { Draft, Drafting } from '../../parts/drafts.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import type { Writing } from '../issue/props.ts'
import { isUnderWay } from './in-turn.ts'

/** The drafts of a thing on such a page. Each knows what stood there when its first letter came. */
export type StepWriting = Drafting & Pick<Writing, 'writeOver'>

interface Written {
  /** The name of its draft. */
  name: string
  /** What stands there now. */
  text: string
  writing: StepWriting
  isSending: boolean
  off: string | undefined
  /** As the server keeps it. */
  clean?: (text: string) => string
  /** Whether it can be saved like that. */
  isWhole?: (text: string) => boolean
  /** The key of the line in which saves of this field wait for each other. `onSave` wants the
      draft's own `from` then, rather than the last unconfirmed send. */
  inTurn?: string
  /** `from`: what stood there when the writing began. `then` once the server has it. */
  onSave: (from: string, to: string, then: () => void) => void
}

const asItIs = (text: string) => text

/** A text that is changed where it stands. With each letter it is a draft, and it stays one until
    the server has just those words. */
export function useWritten({ name, text, writing, isSending, off, clean = asItIs, isWhole = () => true, inTurn, onSave }: Written) {
  /** What was sent last. While that is on its way, the next change begins where it ends. */
  const sent = useRef<string | null>(null)
  const draft: Draft | undefined = writing.drafts[name]
  return {
    draft,
    shown: draft?.text ?? text,
    write: (now: string) => {
      writing.writeOver(name, now, text)
    },
    save: () => {
      if (draft === undefined || off !== undefined) return
      const { text: written } = draft
      const [from, to] = [clean(draft.from), clean(written)]
      const before = isSending ? sent.current : null
      // It is on its way already, and stays a draft until the server has it.
      if (before === to || !isWhole(to)) return
      // What stood there before can be a change too: an earlier one may still wait in the line, also
      // from before somebody left the page and came back.
      const waits = inTurn !== undefined && isUnderWay(inTurn)
      if (before === null && !waits && (to === from || to === text)) {
        writing.throwAway(name)
        return
      }
      sent.current = to
      onSave(inTurn !== undefined ? from : (before ?? from), to, () => {
        writing.putAway(name, written)
      })
    },
  }
}

/** That something is only a draft, and what can be done about it. It goes with a press on either. */
export function NotYet({ returnTo, onSave, onDrop }: { returnTo: ReturnTo; onSave: () => void; onDrop: () => void }) {
  const box = useGoesAway<HTMLParagraphElement>(returnTo)
  return (
    <p ref={box} className="not-yet">
      This isn’t saved yet. <Button look="text" onPress={onSave}>Save it</Button> <Button look="text" onPress={onDrop}>Throw mine away</Button>
    </p>
  )
}
