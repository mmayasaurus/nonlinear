import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { Writing } from './props.ts'
import { useGoesAway } from './pieces.tsx'
import { SavingNote } from './saving.tsx'

/** Why nobody else can say that it is done. */
export function OnlyYou({ issue }: { issue: IssueView }) {
  const why = issue.own_proof_level === 'owner' ? 'it was chosen for this issue' : 'its team has it like that'
  return (
    <p className="issue-only-you">
      <Icon name="seal" size={17} />
      Only you can accept it: {why}
    </p>
  )
}

interface VerdictProps {
  writing: Writing
  /** The words may be empty. */
  onAccept: (text: string) => void
  onSendBack: (text: string) => void
}

/** What you can say about finished work. It stays at the bottom, whatever is scrolled. */
export function Verdict({ writing, onAccept, onSendBack }: VerdictProps) {
  const [goesBack, setGoesBack] = useState(writing.drafts['send back'] !== undefined)
  const again = useRef<HTMLButtonElement>(null)
  const box = useGoesAway<HTMLDivElement>()
  const saw = writing.drafts.check?.text ?? ''
  const missing = writing.drafts['send back']?.text ?? ''
  const isSaving = writing.saving.check?.state === 'saving'
  const note = <SavingNote place="check" writing={writing} isWriting />
  const write = (place: 'check' | 'send back') => (now: string) => {
    writing.onDraft(place, now === '' ? null : { from: '', text: now })
  }
  const inside = goesBack ? (
    <>
      <Field label="What is missing?" lines={2} autoFocus value={missing} onChange={write('send back')} />
      <div className="issue-verdict-row">
        <p className="issue-note">It goes back to To do with these words, for whoever takes it next.</p>
        <Button
          onPress={() => {
            writing.onDraft('send back', null)
            setGoesBack(false)
            // The button that opened this isn't there before the next moment.
            requestAnimationFrame(() => again.current?.focus())
          }}
        >
          Cancel
        </Button>
        <Button
          look="primary"
          isDisabled={missing.trim() === ''}
          isPending={isSaving}
          onPress={() => {
            onSendBack(missing.trim())
          }}
        >
          Send it back
        </Button>
      </div>
      {note}
    </>
  ) : (
    <>
      <div className="issue-verdict-row">
        <Field label="What you saw" hideLabel placeholder="Say what you saw, if you like" value={saw} onChange={write('check')} />
        <Button
          ref={again}
          size="large"
          icon="undo"
          onPress={() => {
            setGoesBack(true)
          }}
        >
          Send back…
        </Button>
        <Button
          look="primary"
          size="large"
          icon="check"
          isPending={isSaving}
          onPress={() => {
            onAccept(saw.trim())
          }}
        >
          Accept
        </Button>
      </div>
      {note}
    </>
  )
  // One box for both, so that it only goes away when there is nothing to say any more.
  return (
    <div ref={box} className="issue-verdict">
      {inside}
    </div>
  )
}
