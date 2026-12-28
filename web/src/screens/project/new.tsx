import { use, useLayoutEffect, useRef, useState } from 'react'
import { whileAway } from '../../parts/away.ts'
import type { PickedColor } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { AllOff } from '../../parts/off.tsx'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Refused } from '../../parts/refused.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NewProject } from '../../wire/NewProject.ts'
import type { Op } from '../../wire/Op.ts'
import { aboutOf, type FromStore } from '../panes/store.ts'
import { LeadPick, markColors, MarkPick } from './pieces.tsx'

export interface ProjectNewProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts'> {
  /** The prefix of the team that gets it. */
  team: string
  crew: readonly CrewView[]
  isOpen: boolean
  onClose: () => void
  off?: string | undefined
}

/** The names of what somebody chose for a new project, among the drafts of its team. */
const NAME = 'new project name'
const GOAL = 'new project goal'
const MARK = 'new project mark'
const LEAD = 'new project lead'

/** Whether somebody began a project for this team and didn't make it. Then the button that
    opens the small window says "Go on writing". */
export function isMakingProject(ofTeam: Pick<Drafting, 'drafts'>): boolean {
  return [NAME, GOAL, MARK, LEAD].some((name) => textOf(ofTeam, name).trim() !== '')
}

/** The small window that makes a project. Everything in it is a draft of its team: its name,
    what it is for, its mark and who leads it. "Cancel" and Esc keep all of it. */
export function ProjectNew(props: ProjectNewProps) {
  // Another team begins anew: nothing of the one before is carried over.
  return props.isOpen ? <Making key={props.team} {...props} /> : null
}

function Making({ team, crew, onClose, off, useSend, useUnsaved, useDrafts }: ProjectNewProps) {
  const writing = useDrafts(aboutOf({ team }))
  const sending = useSend()
  const allOff = use(AllOff)
  const all = [NAME, GOAL, MARK, LEAD].map((one) => textOf(writing, one)) as [string, string, string, string]
  const [name, goal, mark, lead] = all
  /** What it all says at the moment when the answer comes. Nothing once this window has gone. */
  const now = useRef<string>(undefined)
  useLayoutEffect(() => {
    now.current = JSON.stringify(all)
    return () => {
      now.current = undefined
    }
  })
  const color = markColors.find((one) => one === mark) ?? markColors[0] ?? null
  // The server has it, and the window is still there. Until then nothing is made twice.
  const [isTaken, setTaken] = useState(false)
  const project: NewProject = { team, name: name.trim(), goal: goal.trim(), color, state: null, priority: 0, lead: lead === '' ? null : lead, starts_on: null, due_on: null }
  const op: Op = { owner: { add_project: project } }
  // Also if it was sent before this window went and came back.
  const isBusy = isOnItsWay(useUnsaved(), op) || sending.isSaving || isTaken
  const make = () => {
    if (off !== undefined || allOff !== undefined || isBusy || name.trim() === '') return
    sending.send(op, () => {
      // Asked before anything is put away, which draws the window anew.
      const isSame = now.current === JSON.stringify(all)
      // Each one goes only if it still says what was sent.
      for (const [one, sent] of [[NAME, name], [GOAL, goal], [MARK, mark], [LEAD, lead]] as const) writing.putAway(one, sent)
      // Whoever has written on meanwhile goes on with what is left. And if the window is about
      // another team by now, it isn't this one's to close.
      if (!isSame) return
      setTaken(true)
      onClose()
    })
  }
  return (
    <Dialog
      title="Make a project"
      isOpen
      // While it is being made, the window stays: it closes when the project is there.
      onClose={() => {
        if (!isBusy) onClose()
      }}
      width={560}
      note="Everything else is in its settings."
      actions={
        <>
          <Button isDisabled={isBusy} onPress={onClose}>Cancel</Button>
          <Button look="primary" isDisabled={name.trim() === ''} isPending={isBusy} off={off} onPress={make}>Make it</Button>
        </>
      }
    >
      <div className="project-new">
        <div
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            make()
          }}
        >
          <Field
            label="Name"
            autoFocus
            off={whileAway(off)}
            value={name}
            onChange={(text) => {
              writing.write(NAME, text)
            }}
          />
        </div>
        <div
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || !event.metaKey) return
            event.preventDefault()
            make()
          }}
        >
          <Field
            label="What it is for"
            lines={1}
            hint="Every agent reads this before it starts."
            off={whileAway(off)}
            value={goal}
            onChange={(text) => {
              writing.write(GOAL, text)
            }}
          />
        </div>
        <div className="project-new-two">
          <div>
            <p className="project-label">Mark</p>
            <MarkPick
              value={color}
              onChange={(to: PickedColor) => {
                writing.write(MARK, to)
              }}
            />
          </div>
          <div>
            <p className="project-label">Who leads it</p>
            <LeadPick
              crew={crew}
              value={lead === '' ? null : lead}
              onChange={(to) => {
                writing.write(LEAD, to ?? '')
              }}
            />
            <p className="opened-note">You can leave this empty.</p>
          </div>
        </div>
        <Refused what="Not made." isKept>{sending.refused}</Refused>
      </div>
    </Dialog>
  )
}
