import { useState } from 'react'
import { PriorityMark, priorityName, ProjectMark, StatusMark } from '../../../icons/marks.tsx'
import { dayInWords, useClock } from '../../../parts/ago.tsx'
import { dayAt } from '../../../parts/days.ts'
import type { Sending } from '../../../parts/drafts.ts'
import { Field } from '../../../parts/field.tsx'
import { listed } from '../../../parts/listed.ts'
import { Refused } from '../../../parts/refused.tsx'
import type { Choices } from '../../../screens/issue/props.ts'
import { labelChoices } from '../../../screens/issues/choices.tsx'
import { pickedLabels } from '../../../screens/issues/edits.ts'
import { nothingKnown } from '../../../screens/issues/view.ts'
import { oneLine, type IssueDraft } from '../../../screens/new/draft.ts'
import type { Priority } from '../../../icons/marks.tsx'
import { Due } from '../../parts/due.tsx'
import { Pick } from '../../parts/pick.tsx'
import { Big, Pill, Say } from '../../parts/press.tsx'
import { Screen } from '../../parts/screen.tsx'
import { Sheet } from '../../parts/sheet.tsx'
import { NONE, priorityChoices, projectLines } from '../issue/change.tsx'
import './new.css'

export interface NewIssueProps {
  /** What was written so far. It is kept with each letter, also if the app is closed. */
  draft: IssueDraft
  onChange: (draft: IssueDraft) => void
  /** What the draft's team has to choose from. */
  choices: Choices
  /** Back to where it was opened. The draft stays. */
  cancel: string
  /** Files it. The draft goes once the issue is safe on the phone. Until then nothing in it can be
      changed: what goes is what was sent, and nobody loses what they write meanwhile. */
  onCreate: () => void
  sending: Sending
}

type Open = 'status' | 'priority' | 'labels' | 'project' | 'due'
const titles: Record<Open, string> = { status: 'Status', priority: 'Priority', labels: 'Labels', project: 'Project', due: 'Due' }

/** A new issue. A title is enough, and "Create it" sits right above the keyboard. */
export function NewIssue({ draft, onChange, choices, cancel, onCreate, sending }: NewIssueProps) {
  const [open, setOpen] = useState<Open | null>(null)
  const today = useClock(dayAt)
  const rests = sending.isSaving
  const close = () => { setOpen(null) }
  const put = (some: Partial<IssueDraft>) => { onChange({ ...draft, ...some }) }
  // Without a choice it is where the core puts a new one: To do.
  const status = choices.statuses.find(({ id }) => id === draft.status) ?? choices.statuses.find(({ kind }) => kind === 'todo')
  const project = choices.projects.find(({ id }) => id === draft.project)
  const labels = draft.labels.flatMap((id) => choices.labels.find((one) => one.id === id)?.name ?? [])
  const pickOne = (some: Partial<IssueDraft>) => { put(some); close() }
  return (
    <>
      <Screen
        label="New issue"
        head={
          <header className="new-head">
            <Say href={cancel}>Cancel</Say>
            <h1>New issue</h1>
            <span />
          </header>
        }
        isLowPlain
        low={
          <>
            <div className="pills">
              <Pill isPending={rests} icon={<StatusMark kind={status?.kind ?? 'todo'} size={20} silent />} label={`Status: ${status?.name ?? 'To do'}`} onPress={() => { setOpen('status') }}>{status?.name ?? 'To do'}</Pill>
              <Pill isPending={rests} icon={<PriorityMark level={draft.priority} size={19} silent />} label={`Priority: ${priorityName(draft.priority)}`} onPress={() => { setOpen('priority') }}>{priorityName(draft.priority)}</Pill>
              <Pill isPending={rests} icon="tag" label={labels.length === 0 ? 'Label' : `Label: ${listed(labels)}`} onPress={() => { setOpen('labels') }}>{labels.length === 0 ? 'Label' : labels.join(', ')}</Pill>
              <Pill isPending={rests} icon={<ProjectMark color={project?.color} size={19} />} label={project ? `Project: ${project.name}` : 'Project'} onPress={() => { setOpen('project') }}>{project?.name ?? 'Project'}</Pill>
              <Pill isPending={rests} icon="calendar" label={draft.dueOn === null ? 'Due' : `Due: ${dayInWords(draft.dueOn, today, 'day')}`} onPress={() => { setOpen('due') }}>{draft.dueOn === null ? 'Due' : dayInWords(draft.dueOn, today, 'day')}</Pill>
            </div>
            <Refused what="Issue not created." isKept>{sending.refused}</Refused>
            <Big look="yes" isDisabled={draft.title.trim() === ''} isPending={sending.isSaving} onPress={onCreate}>Create issue</Big>
          </>
        }
      >
        <div className="new-words">
          <div className="new-title">
            <Field label="Title" hideLabel placeholder="Title" look="bare" lines={1} autoFocus value={draft.title} isReadOnly={rests} onChange={(text) => { put({ title: oneLine(text) }) }} />
          </div>
          <div className="new-text">
            <Field label="Add a description" hideLabel placeholder="Add a description" look="bare" lines={3} value={draft.description} isReadOnly={rests} onChange={(description) => { put({ description }) }} />
          </div>
        </div>
      </Screen>
      {open !== null && (
        <Sheet key={open} title={titles[open]} isOpen onClose={close} close={open === 'labels' ? 'Done' : 'Close'}>
          {open === 'status' && (
            <Pick
              label="Status"
              choices={choices.statuses.filter(({ hidden }) => !hidden).map((one) => ({ id: String(one.id), name: one.name, icon: <StatusMark kind={one.kind} size={22} silent /> }))}
              value={status ? [String(status.id)] : []}
              onPick={(id, isOn) => { if (isOn) pickOne({ status: Number(id) }); else close() }}
            />
          )}
          {open === 'priority' && (
            <Pick label="Priority" choices={priorityChoices} value={[String(draft.priority)]} onPick={(id, isOn) => { if (isOn) pickOne({ priority: Number(id) as Priority }); else close() }} />
          )}
          {open === 'labels' && (
            <Pick
              label="Labels"
              several
              choices={labelChoices({ ...nothingKnown, labels: [...choices.labels] })}
              value={draft.labels.map(String)}
              onPick={(id, isOn) => {
                const now = isOn ? [...draft.labels, Number(id)] : draft.labels.filter((one) => one !== Number(id))
                put({ labels: pickedLabels(choices.labels, now, draft.labels) })
              }}
            />
          )}
          {open === 'project' && (
            <Pick
              label="Project"
              choices={projectLines(choices.projects)}
              value={[draft.project === null ? NONE : String(draft.project)]}
              onPick={(id, isOn) => { if (isOn) pickOne({ project: id === NONE ? null : Number(id) }); else close() }}
            />
          )}
          {open === 'due' && <Due value={draft.dueOn} onPick={(dueOn) => { pickOne({ dueOn }) }} />}
        </Sheet>
      )}
    </>
  )
}
