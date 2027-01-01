import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { useDrafts, useNotNow, useSend } from '../../store/hooks.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { OpinionRound } from '../../wire/OpinionRound.ts'
import { oneLine, type IssueDraft } from '../new/draft.ts'
import { linesIn, linesOut } from '../new/kept.ts'
import { DoneMeans } from '../new/new-issue.tsx'
import { useUndoing } from '../shell/undoing.tsx'

interface Props {
  issue: IssueView
  value: OpinionRound
  close: () => void
}

const texts = (lines: IssueDraft['doneMeans']) => lines.map(({ text }) => text.trim()).filter(Boolean)

/** Keep the version the owner opened. A later edit mustn't replace it under the preview. */
export function Build({ issue, value, close }: Props) {
  const [seen] = useState(issue)
  const [choice, choose] = useState(String(value.opinions[0]?.crew ?? 'own'))
  const agent = value.opinions.find((one) => String(one.crew) === choice)
  const undoing = useUndoing()
  const { send, isSaving, refused, changed, forget } = useSend(undoing.sent)
  const cancel = () => { forget(); close() }
  const off = useNotNow()
  const writing = useDrafts(issue.id)
  const name = `plan ${String(value.round)} ${choice} `
  const description = textOf(writing, name + 'description', agent?.answer.steps.join('\n') ?? seen.description)
  const steps = agent?.answer.steps.map(oneLine) ?? []
  const initial = linesOut(steps.map((text, i) => ({ id: String(i), text })))
  const means = textOf(writing, name + 'means', initial)
  const parts = textOf(writing, name + 'parts', initial)
  const done = texts(linesIn(means))
  const children = texts(linesIn(parts))
  const empty = seen.description === description && !done.length && !children.length
  const save = () => {
    send({ owner: { build_opinion: {
      id: seen.id, round: value.round, from: seen.description, description,
      existing: seen.done_means.map((line) => line.id), done_means: done, parts: children,
    } } }, (events) => {
      writing.putAway(name + 'description', description)
      writing.putAway(name + 'means', means)
      writing.putAway(name + 'parts', parts)
      if (events?.length) undoing.changed('Plan created.', events, [seen.id])
      close()
    })
  }
  const rows = (field: 'means' | 'parts', text: string) => <PlanLines key={name + field} text={text} parts={field === 'parts'} rests={isSaving}
    onChange={(to) => { changed(); writing.write(name + field, to) }} />
  return <Dialog title="Create a plan" width={580} isOpen onClose={cancel}
    note={seen.id + (children.length ? ' · New sub-issues are unassigned.' : ' · No work starts yet.')}
    actions={<>
      <Button onPress={cancel}>Cancel</Button>
      <Button look="primary" isDisabled={empty} isPending={isSaving} off={off} onPress={save}>
        {children.length === 0 ? 'Create a plan' : 'Create a plan and ' + number(children.length) + (children.length === 1 ? ' sub-issue' : ' sub-issues')}
      </Button>
    </>}>
    <div className="opinion-plan">
      <div className="opinion-option">
        <strong>Approach</strong>
        <Segments label="Approach" choices={[...value.opinions.map(({ name, crew }) => ({ id: String(crew), name })), { id: 'own', name: 'My own words' }]}
          value={choice} onChange={(to) => { changed(); choose(to) }} />
      </div>
      <Field label="Description" lines={2} value={description} isReadOnly={isSaving} onChange={(to) => { changed(); writing.write(name + 'description', to) }} />
      {seen.done_means.length > 0 && <div className="plan-quiet">
        <p>These requirements stay on the issue.</p>
        {seen.done_means.map((line) => <p key={line.id}><Words>{line.text}</Words></p>)}
      </div>}
      {rows('means', means)}
      {rows('parts', parts)}
      <Refused what="Couldn’t save the plan." isKept>{refused}</Refused>
    </div>
  </Dialog>
}

/** Use New issue’s list editor. Keep the identifiers of the lines while somebody types. */
function PlanLines({ text, parts, rests, onChange }: { text: string; parts: boolean; rests: boolean; onChange: (to: string) => void }) {
  const [before, keep] = useState(() => linesIn(text))
  const lines = linesIn(text, before)
  return <DoneMeans parts={parts} count={texts(lines).length} rests={rests} lines={lines} canClear onChange={(to) => {
    keep(to)
    onChange(linesOut(to))
  }} />
}
