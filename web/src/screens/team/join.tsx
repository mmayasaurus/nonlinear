import { useState } from 'react'
import { LabelDot } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { Joining } from '../../wire/Joining.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import { useRestsForNewWords } from '../crew/rests.ts'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'

interface LabelJoinProps {
  label: LabelView
  /** Those that it can be joined with. */
  others: readonly LabelView[]
  /** How many issues a label has. */
  issuesOf: (label: number) => number
  chosen: number | null
  onChoose: (label: number) => void
  /** What joining it with the chosen one would do. Nothing until the server has said it. */
  before: Joining | undefined
  problem: string | undefined
  onJoin: (before: Joining) => void
  onClose: () => void
  returnTo?: ReturnTo | undefined
  isSaving: boolean
  refused?: string | undefined
  off?: string | undefined
}

const called = ({ group, name }: LabelView) => (group === null ? name : `${group}, ${name}`)

/** Which label another one is joined with, and what becomes of their issues. */
export function LabelJoin({ label, others, issuesOf, chosen, onChoose, before, problem, onJoin, onClose, returnTo, isSaving, refused, off }: LabelJoinProps) {
  const [long, setLong] = useState(others.length > 12)
  if (!long && others.length > 12) setLong(true)
  const nothing = others.length === 0 ? 'No other labels can merge with this one.' : undefined
  const options = {
    label: 'The other label',
    off: isSaving ? 'Merging labels…' : undefined,
    value: chosen === null ? null : String(chosen),
    onChange: (id: string) => { onChoose(Number(id)) },
    choices: others.map((one) => ({ id: String(one.id), name: called(one), note: counted(issuesOf(one.id), 'issue'), icon: <LabelDot color={one.color} /> })),
  }
  const into = others.find(({ id }) => id === chosen)
  const { begins, isStill } = useRestsForNewWords(before && (before.lose_issues > 0 || before.lose_projects > 0) ? before.mark : '')
  return (
    <Dialog
      title={`Merge ${label.name} with another label`}
      sub={<Words>{whatHappens(label.name, issuesOf(label.id))}</Words>}
      width={480}
      isOpen
      onClose={onClose}
      {...(returnTo && { returnTo })}
      note="You can undo this."
      actions={
        <>
          <Button onPress={onClose}>{isSaving ? 'Close' : 'Cancel'}</Button>
          <Button look="primary" isDisabled={!into || !before} isPending={isSaving} off={off} onPressStart={begins} onPress={() => { if (before && isStill()) onJoin(before) }}>Merge labels</Button>
        </>
      }
    >
      <div className="team-new">
        {!long && nothing ? <p>{nothing}</p> : long ? (
          <Picker {...options} nothing={nothing} none="Choose a label" look="field" />
        ) : (
          <Choices {...options} hideLabel look="lines" />
        )}
        {into && before && <p role="status"><Words>{inWords(before, into)}</Words></p>}
        {problem && <Refused what="Couldn’t check the merge. Choose a label and try again.">{problem}</Refused>}
        {refused !== undefined && <Refused what="No labels were merged.">{refused}</Refused>}
      </div>
    </Dialog>
  )
}

function whatHappens(name: string, has: number): string {
  const first = has === 0 ? `No issue has ${name}.` : has === 1 ? `The issue labeled ${name} gets the other label.` : `All ${String(has)} issues labeled ${name} get the other label.`
  return `${first} Then ${name} is gone.`
}

/** "11 issues and 1 project get Good to start with. 2 of them lose another label …" */
export function inWords({ issues, projects, lose_issues: lost, lose_projects: lostProjects }: Joining, into: LabelView): string {
  const all = [issues > 0 && counted(issues, 'issue'), projects > 0 && counted(projects, 'project')].filter((one) => one !== false)
  const gets = all.length === 0 ? `Whatever has it has ${into.name} already.` : `${all.join(' and ')} ${issues + projects === 1 ? 'gets' : 'get'} ${into.name}.`
  const loses = lost + lostProjects
  if (loses === 0) return gets
  return `${gets} ${loses === 1 ? '1 of them loses' : `${String(loses)} of them lose`} another label of the group ${into.group ?? ''}, because that allows only one.`
}
