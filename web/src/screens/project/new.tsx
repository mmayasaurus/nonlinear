import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NewProject } from '../../wire/NewProject.ts'
import { Problem, useSending, type Drafts } from '../panes/sending.tsx'
import { LeadPick, markColors, MarkPick } from './pieces.tsx'

export interface ProjectNewProps extends Drafts {
  /** The prefix of the team that gets it. */
  team: string
  crew: readonly CrewView[]
  isOpen: boolean
  onClose: () => void
  onMake: (project: NewProject) => Promise<void>
  off?: string | undefined
}

/** The small window that makes a project. Its name and what it is for are drafts: only "Cancel"
    throws them away, and Esc doesn't. */
export function ProjectNew(props: ProjectNewProps) {
  // What was chosen for the last one doesn't count for the next.
  return props.isOpen ? <Making {...props} /> : null
}

function Making({ team, crew, onClose, onMake, drafts, onDraft, off }: ProjectNewProps) {
  const [nameKey, goalKey] = [`new-project-name-${team}`, `new-project-goal-${team}`]
  const [name, goal] = [drafts[nameKey] ?? '', drafts[goalKey] ?? '']
  const [color, setColor] = useState<string>(markColors[0] ?? 'mut')
  const [lead, setLead] = useState<string | null>(null)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('make')
  const putAway = () => {
    onDraft(nameKey, null)
    onDraft(goalKey, null)
    onClose()
  }
  const make = () => {
    if (off !== undefined || name.trim() === '') return
    const project = { team, name: name.trim(), goal: goal.trim(), color, state: null, priority: 0, lead, starts_on: null, due_on: null }
    send('make', () => onMake(project), putAway)
  }
  return (
    <Dialog
      title="Make a project"
      isOpen
      onClose={onClose}
      width={560}
      note="Everything else is in its settings."
      actions={
        <>
          <Button isDisabled={isSending} onPress={putAway}>Cancel</Button>
          <Button look="primary" isDisabled={name.trim() === ''} isPending={isSending} off={off} onPress={make}>Make it</Button>
        </>
      }
    >
      <div className="project-new">
        <Field
          label="Name"
          autoFocus
          value={name}
          isReadOnly={isSending}
          onChange={(text) => {
            onDraft(nameKey, text)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') make()
            else event.continuePropagation()
          }}
        />
        <Field
          label="What it is for"
          lines={1}
          hint="Every agent reads this before it starts."
          value={goal}
          isReadOnly={isSending}
          onChange={(text) => {
            onDraft(goalKey, text)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.metaKey) make()
            else event.continuePropagation()
          }}
        />
        <div className="project-new-two">
          <div>
            <p className="project-label">Mark</p>
            <MarkPick value={color} onChange={setColor} />
          </div>
          <div>
            <p className="project-label">Who leads it</p>
            <LeadPick crew={crew} value={lead} onChange={setLead} />
            <p className="opened-note">You can leave this empty.</p>
          </div>
        </div>
        <Problem kept>{problem}</Problem>
      </div>
    </Dialog>
  )
}
