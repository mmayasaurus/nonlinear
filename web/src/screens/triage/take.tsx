import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Heading } from 'react-aria-components/Dialog'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { ToggleButtonGroup } from 'react-aria-components/ToggleButtonGroup'
import { PriorityMark, priorityName } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Popup } from '../../parts/popup.tsx'
import type { Change } from '../../wire/Change.ts'
import type { Need } from './made-of.ts'
import { ProjectPick, TypePick, type PicksProps } from './picks.tsx'
import { missing, wantsSays } from './sort.ts'
import { cameBetween, chosenOf, givenChanges, type Given, type Taking } from './taking.ts'

interface AskWhatIsMissingProps extends Omit<PicksProps, 'onEdit'> {
  needs: readonly Need[]
  /** The name of the status that it goes to. */
  to: string
  hrefOf: (issue: string) => string
  /** The button "Take it". */
  anchor: RefObject<HTMLButtonElement | null>
  isOpen: boolean
  onClose: () => void
  returnTo: ReturnTo
  /** What was chosen here and isn't sent. */
  taking: Taking
  onChoose: (taking: Taking) => void
  /** With what was given here, as changes to the issue. */
  onTake: (changes: Change[]) => void
}

/** What a team wants to know before an issue goes to To do, asked at the button that takes it.
    Nothing changes before "Take it" is pressed here. */
export function AskWhatIsMissing({ anchor, isOpen, onClose, returnTo, ...inside }: AskWhatIsMissingProps) {
  return (
    <Popup
      label={`Take ${inside.issue.id}: something is missing`}
      side="top start"
      width={412}
      anchor={anchor}
      isOpen={isOpen}
      returnTo={returnTo}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <Missing {...inside} onClose={onClose} />
    </Popup>
  )
}

const levels = [1, 2, 3, 4] as const

function Missing({ issue, needs, to, hrefOf, taking, onChoose, onTake, onClose, off, ...known }: Omit<AskWhatIsMissingProps, 'anchor' | 'isOpen' | 'returnTo'>) {
  // What is asked stays while this is open, also if an agent fills some of it in meanwhile. What was
  // chosen before is shown again.
  const [asked] = useState(() => missing(issue, needs).concat(chosenOf(taking).filter((field) => !missing(issue, needs).includes(field))))
  const [first] = useState(issue)
  const { given } = taking
  // What somebody else set since it was chosen. From here on the owner knows of it.
  const [between] = useState(() => cameBetween(taking, issue, known.known.projects))
  const setGiven = (now: Given) => {
    const fresh = chosenOf({ given: now }).filter((field) => now[field] !== given[field])
    onChoose({ ...taking, given: now, from: { ...taking.from, ...Object.fromEntries(fresh.map((field) => [field, first[field]])) } })
  }
  const now = { ...issue, ...given }
  const lacks = missing(now, asked)
  const isElsewhere = asked.includes('estimate') || asked.includes('done_means')
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // On what was chosen before, or else on the first thing that is asked.
    const its = box.current?.querySelector<HTMLElement>('.triage-wants [aria-checked="true"]') ?? box.current?.querySelector<HTMLElement>('.triage-wants button, .triage-wants a, .ask-text a')
    its?.focus()
  }, [])
  const take = () => {
    if (off !== undefined || lacks.length > 0) return
    onTake(givenChanges(given, first, issue))
  }
  return (
    <div
      ref={box}
      className="ask triage-missing"
      // Before a choice in here takes the Enter for itself. The list of a picker is only in here for React.
      onKeyDownCapture={(event) => {
        if (event.key !== 'Enter' || !event.metaKey || !event.currentTarget.contains(event.target as Node)) return
        event.preventDefault()
        event.stopPropagation()
        take()
      }}
    >
      <Heading className="triage-missing-title" level={3}><Words>{wantsSays(to, asked)}</Words></Heading>
      {between.length > 0 && <p className="triage-between"><Words>{between.join(' ')}</Words></p>}
      <div className="triage-wants">
        {asked.includes('type') && <TypePick {...known} off={off} value={now.type} onPick={(type) => { setGiven({ ...given, type }) }} />}
        {asked.includes('project') && <ProjectPick {...known} off={off} value={now.project} onPick={(project) => { setGiven({ ...given, project }) }} />}
        {asked.includes('priority') && (
          <ToggleButtonGroup
            aria-label="Priority"
            className="triage-levels"
            selectionMode="single"
            disallowEmptySelection
            selectedKeys={now.priority === 0 ? [] : [String(now.priority)]}
            onSelectionChange={(keys) => {
              const priority = levels.find((level) => keys.has(String(level)))
              if (priority !== undefined && off === undefined) setGiven({ ...given, priority })
            }}
          >
            {levels.map((level) => (
              <ToggleButton key={level} id={String(level)} className="triage-level">
                <PriorityMark level={level} size={14} silent />
                {priorityName(level)}
              </ToggleButton>
            ))}
          </ToggleButtonGroup>
        )}
      </div>
      <p className="ask-text">
        {isElsewhere && <>You can add {asked.length === 1 ? 'it' : 'the rest'} on <TextLink href={hrefOf(issue.id)}>its own page</TextLink>. </>}
        What a team wants is set in its settings. At first it is nothing.
      </p>
      <div className="ask-answers">
        <Button onPress={onClose}>Cancel</Button>
        <Button look="primary" off={off} isDisabled={lacks.length > 0} onPress={take}>Take it</Button>
      </div>
    </div>
  )
}
