import { use, useRef, useState } from 'react'
import { whileAway } from '../../parts/away.ts'
import type { PickedColor } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, textOf, type Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { AllOff } from '../../parts/off.tsx'
import { isOnItsWay } from '../../parts/on-its-way.ts'
import { Refused } from '../../parts/refused.tsx'
import { same } from '../../store/shown.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { NewProject } from '../../wire/NewProject.ts'
import type { Op } from '../../wire/Op.ts'
import { notesOfThisWindow } from '../new/notes.ts'
import { useStillSays } from '../panes/still-says.ts'
import { aboutOf, type FromStore } from '../panes/store.ts'
import { LeadPick, markColors, MarkPick } from './pieces.tsx'

export interface ProjectNewProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts'> {
  /** The prefix of the team that gets it. */
  team: string
  crew: readonly CrewView[]
  isOpen: boolean
  onClose: () => void
  /** Asks the server itself whether it has a project of this number, and not only in the trash. */
  isThere?: (project: number) => Promise<boolean>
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

function Making({ team, crew, onClose, isThere, off, useSend, useUnsaved, useDrafts }: ProjectNewProps) {
  const writing = useDrafts(aboutOf({ team }))
  const sending = useSend()
  const allOff = use(AllOff)
  const all = [NAME, GOAL, MARK, LEAD].map((one) => textOf(writing, one)) as [string, string, string, string]
  const [name, goal, mark, lead] = all
  const isStill = useStillSays(JSON.stringify(all))
  const color = markColors.find((one) => one === mark) ?? markColors[0] ?? null
  // The server has it, and the window is still there. Until then nothing is made twice.
  const [isTaken, setTaken] = useState(false)
  const [isLooking, setLooking] = useState(false)
  /** What became of it, if the server said yes and it isn't simply there. */
  const [found, setFound] = useState<{ what: string; why: string }>()
  /** The number under which somebody asked for it more than once. */
  const askedAgain = useRef<string>(undefined)
  const project: NewProject = { team, name: name.trim(), goal: goal.trim(), color, state: null, priority: 0, lead: lead === '' ? null : lead, starts_on: null, due_on: null }
  const addLabel = name.trim() === '' ? 'Add it' : `Add ${name.trim()}`
  const op: Op = { owner: { add_project: project } }
  // Also if it was sent before this window went and came back.
  const isBusy = isOnItsWay(useUnsaved(), op) || sending.isSaving || isLooking || isTaken
  const write = (which: string, text: string) => {
    letGoOfNo(sending)
    setFound(undefined)
    writing.write(which, text)
  }
  const make = () => {
    if (off !== undefined || allOff !== undefined || isBusy || name.trim() === '') return
    // The same words go out under the same number, also from a page that was loaded anew, or after
    // the server broke before it said yes. By that it never makes a second project of them.
    const notes = notesOfThisWindow('projects')
    const texts = { name, goal, mark, lead }
    const before = notes.all()[team]
    const isRepeat = before !== undefined && same(before.texts, texts)
    const { request, op: its } = isRepeat ? before : { request: crypto.randomUUID(), op }
    if (isRepeat) askedAgain.current = request
    setFound(undefined)
    // Before it goes: the page can be loaded anew at any moment.
    notes.put(team, { request, op: its, texts })
    const isMade = () => {
      notes.drop(team)
      const isSame = isStill()
      // Each one goes only if it still says what was sent.
      for (const [one, sent] of [[NAME, name], [GOAL, goal], [MARK, mark], [LEAD, lead]] as const) writing.putAway(one, sent)
      // Whoever has written on meanwhile goes on with what is left. And if the window is about
      // another team by now, it isn't this one's to close.
      if (!isSame) return
      setTaken(true)
      onClose()
    }
    sending.send(its, (made) => {
      if (isThere === undefined || typeof made !== 'number') {
        isMade()
        return
      }
      // The same number brings the same answer, however long ago that was. The project can be in the
      // trash by now. Then it is made anew if somebody asked for it again, and else it stays there.
      setLooking(true)
      isThere(made)
        .then(
          (is) => {
            if (is) {
              isMade()
              return
            }
            if (askedAgain.current !== request) {
              notes.drop(team)
              setFound({ what: `${name.trim()} is in the trash.`, why: '' })
              return
            }
            const next = crypto.randomUUID()
            notes.put(team, { request: next, op: its, texts })
            sending.send(its, isMade, { request: next, isRepeat: false })
          },
          (why: unknown) => {
            // The words and the number stay.
            setFound({ what: 'Nonlinear can’t tell yet whether it was added.', why: `${why instanceof Error ? why.message : String(why)} Press “${addLabel}” again to find out. It is never added twice.` })
          },
        )
        .finally(() => {
          setLooking(false)
        })
    }, { request, isRepeat })
  }
  return (
    <Dialog
      title="Add a project"
      isOpen
      // Also while it is being made: that goes on, and if the server says no, the window says so.
      onClose={onClose}
      width={560}
      note="Everything else is in its settings."
      actions={
        <>
          <Button onPress={onClose}>{isBusy ? 'Close' : 'Cancel'}</Button>
          <Button look="primary" isDisabled={name.trim() === ''} isPending={isBusy} off={off} onPress={make}>{addLabel}</Button>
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
              write(NAME, text)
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
              write(GOAL, text)
            }}
          />
        </div>
        <div className="project-new-two">
          <div>
            <p className="project-label">Mark</p>
            <MarkPick
              value={color}
              onChange={(to: PickedColor) => {
                write(MARK, to)
              }}
            />
          </div>
          <div>
            <p className="project-label">Who leads it</p>
            <LeadPick
              crew={crew}
              value={lead === '' ? null : lead}
              onChange={(to) => {
                write(LEAD, to ?? '')
              }}
            />
            <p className="opened-note">You can leave this empty.</p>
          </div>
        </div>
        <Refused what={found?.what ?? 'Not added.'} isKept>{found?.why ?? sending.refused}</Refused>
      </div>
    </Dialog>
  )
}
