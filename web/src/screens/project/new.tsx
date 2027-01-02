import { use, useRef, useState } from 'react'
import { whileAway } from '../../parts/away.ts'
import type { PickedColor } from '../../icons/marks.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, textOf, type Drafting } from '../../parts/drafts.ts'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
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
import type { Adding } from './adding.ts'
import { LeadPick, markColors, MarkPick } from './pieces.tsx'
import { asNew, nameKey, projectsIn, wrongWith, type Listed } from './several.ts'
import '../team/team.css'

export interface ProjectNewProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts'> {
  /** The prefix of the team that gets it. */
  team: string
  crew: readonly CrewView[]
  isOpen: boolean
  onClose: () => void
  /** Asks the server itself whether it has a project of this number, and not only in the trash. */
  isThere?: (project: number) => Promise<boolean>
  /** The names of the projects that the team has. */
  has?: readonly string[]
  /** Adds them one after the other, and stops at the first no. Without it no list can be pasted. */
  onAddEach?: ((projects: readonly NewProject[]) => Promise<void>) | undefined
  /** The list that is being added now, for whichever team. */
  adding?: Adding | null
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

function Destination({ team }: { team: string }) {
  return <>Team <span className="team-prefix">{team}</span></>
}

/** The small window that makes a project. Everything in it is a draft of its team: its name,
    what it is for, its mark and who leads it. "Cancel" and Esc keep all of it. */
export function ProjectNew(props: ProjectNewProps) {
  // Another team begins anew: nothing of the one before is carried over.
  return props.isOpen ? <Making key={props.team} {...props} /> : null
}

function Making({ team, crew, onClose, isThere, has = [], onAddEach, adding = null, off, useSend, useUnsaved, useDrafts }: ProjectNewProps) {
  const writing = useDrafts(aboutOf({ team }))
  const throwAway = useThrowAway(writing)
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
  const addLabel = name.trim() === '' ? 'Add project' : `Add ${name.trim()}`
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
  if (onAddEach !== undefined && name.includes('\n')) {
    return (
      <Several
        team={team}
        listed={projectsIn(name)}
        has={has}
        adding={adding}
        off={off ?? allOff}
        onAdd={(listed) => onAddEach(asNew(team, listed)).then(() => {
          // Whoever has gone somewhere else meanwhile stays there.
          const isHere = isStill()
          writing.putAway(NAME, name)
          if (isHere) onClose()
        })}
        onLetGo={() => {
          throwAway(NAME)
        }}
        onClose={onClose}
      />
    )
  }
  return (
    <Dialog
      title="Add a project"
      sub={<Destination team={team} />}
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
          onPaste={(event) => {
            const pasted = event.clipboardData.getData('text/plain').replace(/^\s+/, '')
            const { value, selectionStart, selectionEnd } = event.target as HTMLInputElement
            // Into words that stay, a list goes as any other text does.
            if (onAddEach === undefined || !/[\r\n]/.test(pasted.trim()) || selectionStart !== 0 || selectionEnd !== value.length) return
            event.preventDefault()
            write(NAME, pasted.replace(/\r\n?/g, '\n'))
          }}
        >
          <Field
            label="Name"
            autoFocus
            hint={onAddEach && 'Or paste a list. Put each project name on its own line, followed by its description and a blank line.'}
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
            label="Description"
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
            <p className="project-label">Color</p>
            <MarkPick
              value={color}
              onChange={(to: PickedColor) => {
                write(MARK, to)
              }}
            />
          </div>
          <div>
            <p className="project-label">Lead</p>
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

interface SeveralProps {
  team: string
  listed: readonly Listed[]
  has: readonly string[]
  adding: Adding | null
  off: string | undefined
  onAdd: (listed: readonly Listed[]) => Promise<void>
  onLetGo: () => void
  onClose: () => void
}

/** What was pasted, whole, before anything is made. What the team has already is never added again,
    so whoever was stopped in the middle goes on with the rest. */
function Several({ team, listed, has, adding, off, onAdd, onLetGo, onClose }: SeveralProps) {
  const [refused, setRefused] = useState<string>()
  const keys = new Set(has.map(nameKey))
  const left = listed.filter(({ name }) => !keys.has(nameKey(name)))
  const wrong = left.filter(({ name }) => wrongWith(name) !== undefined)
  const isAdding = adding?.team === team
  const many = (count: number) => (count === 1 ? '1 project' : `${String(count)} projects`)
  const note = isAdding
    ? `${String(adding.done)} of ${String(adding.of)} are done. This closes by itself.`
    : adding
      ? 'Another team’s list is being added. Wait until that is done.'
      : wrong.length > 0
        ? `Nothing can be added yet: ${wrong.length === 1 ? 'one name doesn’t' : `${String(wrong.length)} names don’t`} fit.`
        : left.length < listed.length
          ? `${String(listed.length - left.length)} of ${String(listed.length)} are there.`
          : 'Nothing is added until you press the button.'
  return (
    <Dialog
      title={`Add ${many(listed.length)}`}
      sub={<Destination team={team} />}
      isOpen
      // It can't be left in the middle, or nobody would see what became of the rest. Esc comes here.
      onClose={() => { if (!isAdding) onClose() }}
      stays={isAdding}
      width={560}
      note={<span role="status">{note}</span>}
      actions={
        <>
          <Button onPress={onLetGo} isDisabled={isAdding}>{wrong.length > 0 ? 'Paste another list' : 'Write one instead'}</Button>
          <Button
            look="primary"
            isPending={isAdding}
            isDisabled={wrong.length > 0 || (adding !== null && !isAdding)}
            off={off}
            onPress={() => {
              if (off !== undefined || adding !== null) return
              setRefused(undefined)
              onAdd(left).catch((why: unknown) => {
                setRefused(why instanceof Error ? why.message : String(why))
              })
            }}
          >
            {left.length === 0 ? 'Done' : `Add ${many(left.length)}`}
          </Button>
        </>
      }
    >
      <ul className="project-several">
        {/* What is wrong stands first, or it could be far down. */}
        {[...wrong, ...listed.filter((one) => !wrong.includes(one))].map(({ name, goal }) => {
          const isThere = keys.has(nameKey(name))
          const why = isThere ? undefined : wrongWith(name)
          return (
            <li key={name}>
              <strong><Words>{name}</Words></strong>
              {isThere && <> <span className="project-several-there">Is there</span></>}
              {why !== undefined && <p className="project-several-wrong">{why}</p>}
              {goal !== '' && <p><Words>{goal}</Words></p>}
            </li>
          )
        })}
      </ul>
      <Refused what="Not all were added." isKept>{refused}</Refused>
    </Dialog>
  )
}
