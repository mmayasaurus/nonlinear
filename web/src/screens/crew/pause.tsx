import { useState, type ReactElement, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { dayAt } from '../../parts/days.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { letGoOfNo, type Sending } from '../../parts/drafts.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { whoDid } from '../history/past.ts'
import type { Ms, PauseView, PauseWhat } from '../rooms/made-of.ts'
import { useNow } from '../rooms/use-now.ts'
import { atTime } from '../rooms/words.ts'
import { No } from './no.tsx'
import { OwnTime, readOwnTime, type OwnTimeValue } from './own-time.tsx'
import { useRestsForNewWords } from './rests.ts'
import { untilChoices, untilSaid, type Until } from './times.ts'
import './there.css'

/** Everything that can be paused, beside everybody. */
export interface CanPause {
  teams: readonly Pick<TeamView, 'prefix' | 'name'>[]
  projects: readonly Pick<ProjectView, 'id' | 'name' | 'color'>[]
  accounts: readonly Pick<AccountView, 'label'>[]
  crew: readonly Pick<CrewView, 'id' | 'name' | 'portrait'>[]
}

const kinds = [
  { id: 'all', name: 'Everybody' }, { id: 'team', name: 'A team' }, { id: 'project', name: 'A project' }, { id: 'account', name: 'An account' }, { id: 'crew', name: 'One agent' },
] as const
type Kind = (typeof kinds)[number]['id']

function kindOf(what: PauseWhat): [Kind, string] {
  if (what === 'all') return ['all', '']
  if ('team' in what) return ['team', what.team]
  if ('project' in what) return ['project', String(what.project)]
  return 'account' in what ? ['account', what.account] : ['crew', String(what.crew)]
}

/** What there is of a kind, by the same `id` as in `kindOf`. */
function choicesOf(kind: Kind, { teams, projects, accounts, crew }: CanPause): PickerChoice<string>[] {
  switch (kind) {
    case 'all': return []
    case 'team': return teams.map(({ prefix, name }) => ({ id: prefix, name, note: prefix }))
    case 'project': return projects.map(({ id, name, color }) => ({ id: String(id), name, icon: <ProjectMark color={color} /> }))
    case 'account': return accounts.map(({ label }) => ({ id: label, name: label, icon: 'key' }))
    case 'crew': return crew.map(({ id, name, portrait }) => ({ id: String(id), name, icon: <Portrait name={name} face={portrait} size={20} silent /> }))
  }
}

function whatIs(kind: Kind, id: string): PauseWhat {
  switch (kind) {
    case 'all': return 'all'
    case 'team': return { team: id }
    case 'project': return { project: Number(id) }
    case 'account': return { account: id }
    case 'crew': return { crew: Number(id) }
  }
}

const names: Record<Exclude<Kind, 'all'>, { which: string; none: string }> = {
  team: { which: 'Which team?', none: 'Choose a team' }, project: { which: 'Which project?', none: 'Choose a project' },
  account: { which: 'Which account?', none: 'Choose an account' }, crew: { which: 'Which agent?', none: 'Choose an agent' },
}

/** What the pause does, in two parts. */
function means(kind: Kind, name: string | undefined): [string, string] {
  if (kind === 'crew') return [`${name ?? 'This agent'} can’t claim new issues.`, 'Current work and message delivery continue as usual.']
  const who = kind === 'all' ? 'No agent can claim new issues.' : kind === 'account' ? `Agents on ${name ?? 'this account'} can’t claim new issues.` : 'Agents can’t claim new issues here.'
  return [who, 'Agents keep working on claimed issues and still receive messages.']
}

export interface PauseNewProps extends CanPause {
  /** What is chosen when it opens, such as the agent whose menu it came from. */
  start?: PauseWhat
  /** It is about this one only, as at "Another time…" on a board. */
  isFixed?: boolean
  saving: Sending
  /** `until` in UTC milliseconds, `null` for no end. */
  onPause: (what: PauseWhat, until: Ms | null) => void
  onClose: () => void
  returnTo?: ReturnTo | undefined
  off?: string | undefined
}

/** "Pause new work": what, and for how long. */
export function PauseNew({ start = 'all', isFixed = false, saving, onPause, onClose, returnTo, off, ...can }: PauseNewProps) {
  const now = useNow()
  const [from] = useState(() => kindOf(start))
  const [kind, setKind] = useState<Kind>(from[0])
  const [picked, setPicked] = useState<Partial<Record<Kind, string>>>({ [from[0]]: from[1] })
  const [chosen, setChosen] = useState<Until | null>(null)
  const [own, setOwn] = useState<OwnTimeValue>(() => ({ day: dayAt(now), text: '' }))

  const lines = untilChoices(now)
  // While it is open the evening can come, and that line goes.
  const until = lines.find(({ id }) => id === chosen) ?? lines.find(({ id }) => id === 'evening' || id === 'morning')
  // Then the same button means another time, and nobody has read that yet. An hour that goes on by a
  // minute is still that hour.
  const { begins, isStill } = useRestsForNewWords(lines.map((line) => line.id).join(' '))
  const choices = choicesOf(kind, can)
  // Where there is only one, that is it.
  const id = picked[kind] ?? (choices.length === 1 ? choices[0]?.id : undefined)
  const one = choices.find((choice) => choice.id === id)
  const read = readOwnTime(own, 'ahead', now)
  const at = until?.id === 'own' ? ('at' in read ? read.at : undefined) : until?.at
  const isReady = at !== undefined && (kind === 'all' || one !== undefined)
  const [first, rest] = means(kind, one?.name)
  const { isSaving, refused } = saving
  // While it is being saved nobody would hear whether it worked.
  const close = () => {
    if (isSaving && off === undefined) return
    letGoOfNo(saving)
    onClose()
  }
  return (
    <Dialog
      isOpen
      width={540}
      title="Pause new work"
      onClose={close}
      {...(returnTo && { returnTo })}
      note={refused !== undefined && !isSaving ? <No>{refused}</No> : 'You can resume new work at any time.'}
      actions={
        <>
          <Button onPress={close}>Cancel</Button>
          <Button
            look="primary"
            icon="pause"
            off={off}
            onPressStart={begins}
            isPending={isSaving}
            isDisabled={!isReady}
            onPress={() => { if (isReady && isStill()) onPause(whatIs(kind, id ?? ''), at) }}
          >
            {at === undefined || at === null ? 'Pause' : `Pause until ${untilSaid(at, now)}`}
          </Button>
        </>
      }
    >
      <div className="pause-new">
        <section>
          <h3>What do you want to pause?</h3>
          {isFixed ? <p className="pause-fixed"><Words>{kind === 'all' ? 'Everybody' : (one?.name ?? '')}</Words></p> : (
            <>
              <Segments label="What do you want to pause?" choices={kinds} value={kind} onChange={(value) => { saving.changed?.(); setKind(value) }} size="medium" />
              {kind !== 'all' && (
                <Picker
                  label={names[kind].which}
                  look="field"
                  size="medium"
                  choices={choices}
                  none={names[kind].none}
                  value={one?.id ?? null}
                  onChange={(now) => { saving.changed?.(); setPicked({ ...picked, [kind]: now }) }}
                />
              )}
            </>
          )}
        </section>
        <section>
          <h3>How long?</h3>
          <Choices label="How long?" hideLabel look="lines" choices={lines} value={until?.id ?? null} onChange={(value) => { saving.changed?.(); setChosen(value) }} />
          {until?.id === 'own' && <OwnTime value={own} onChange={(value) => { saving.changed?.(); setOwn(value) }} read={read} />}
        </section>
        <p><strong><Words>{first}</Words></strong> {rest}</p>
      </div>
    </Dialog>
  )
}

/** "at 2:55 PM", and of another day only which one it was. */
function dayOrTime(at: Ms, now: Ms): string {
  const day = when(at, now, 'on')
  if (day === 'today') return atTime(at, now)
  return day === 'yesterday' ? day : `on ${day}`
}

/** The face of what is paused. Its name stands beside it. */
function markOf(what: PauseWhat, name: string, { projects, crew }: CanPause): ReactElement {
  if (what === 'all') return <Icon name="crew" size={20} color="mut" />
  if ('project' in what) return <ProjectMark color={projects.find(({ id }) => id === what.project)?.color ?? 'mut'} size={20} />
  if ('crew' in what) return <Portrait name={name} face={crew.find(({ id }) => id === what.crew)?.portrait} size={30} silent />
  return <Icon name={'team' in what ? 'several' : 'key'} size={20} color="mut" />
}

interface PausedListProps extends CanPause {
  pauses: readonly PauseView[]
  /** How far "Continue" has come, for each pause by its number. */
  goingOn: Readonly<Record<number, Sending>>
  onGoOn: (pause: PauseView) => void
  off: string | undefined
  /** Everything is stopped, so these count once work resumes. */
  isStopped?: boolean
}

/** What is paused, above the crew. Nothing while nothing is. */
export function PausedList({ pauses, goingOn, onGoOn, off, isStopped = false, ...can }: PausedListProps) {
  const now = useNow()
  const lines = useNextLine()
  // One that has just run out goes by itself, also before the server says so.
  const all = pauses.filter(({ until }) => until === null || until > now)
  if (all.length === 0) return null
  return (
    <section className="there-paused" aria-label="Paused">
      <div className="there-head">
        <Icon name="pause" size={16} color="acc" />
        <h2>{`Paused, ${String(all.length)}`}</h2>
        <p>{isStopped ? 'These pauses remain in effect when you resume work.' : 'Agents can finish claimed issues but can’t claim new ones.'}</p>
      </div>
      <ul className="there-card" ref={lines}>
        {all.map((one) => {
          const { isSaving = false, refused } = goingOn[one.id] ?? {}
          const name = one.what === 'all' ? 'Everybody' : one.name
          return (
            <li key={one.id} data-key={one.id}>
              <span className="there-mark">{markOf(one.what, name, can)}</span>
              <div>
                <h3><Words>{name}</Words></h3>
                <p><Words>{`${whoDid(one.by)} paused it ${dayOrTime(one.at, now)}`}</Words></p>
                {refused !== undefined && !isSaving && <No>{refused}</No>}
              </div>
              <strong>{`Until ${untilSaid(one.until, now)}`}</strong>
              <Button off={off} isPending={isSaving} label={isStopped ? `Remove the pause for ${name}` : `Resume new work for ${name}`} onPress={() => { onGoOn(one) }}>{isStopped ? 'Remove pause' : 'Resume'}</Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

interface PausedBarProps {
  /** The pause that holds here, if there is one. The bar stays in its place without it: VoiceOver
      only reads words that come into something that it knows already. */
  pause: PauseView | null
  goingOn: Sending
  /** "Another time…": opens `PauseNew` for the same thing. */
  onAnother: () => void
  onGoOn: () => void
  off?: string | undefined
}

/** The buttons of a bar. When the bar goes with them, the page has the focus. */
export function BarDoes({ children }: { children: ReactNode }) {
  return <div className="bar-does" ref={useGoesAway<HTMLDivElement>()}>{children}</div>
}

/** Above a board or a list, while its project or team is paused. */
export function PausedBar({ pause, goingOn: { isSaving, refused }, onAnother, onGoOn, off }: PausedBarProps) {
  const now = useNow()
  const isOn = pause !== null && (pause.until === null || pause.until > now)
  return (
    <div className="paused-bar" data-on={isOn || undefined}>
      {isOn && <Icon name="pause" size={19} color="acc" />}
      <div role="status">
        {isOn && (
          <p>
            <strong>{`Paused until ${untilSaid(pause.until, now)}.`}</strong> New claims are paused {pause.what === 'all' ? 'for everyone' : 'team' in pause.what ? `for team ${pause.what.team}` : 'here'}.
            <span className="paused-more"> Work on claimed issues continues.</span>
          </p>
        )}
        {isOn && refused !== undefined && !isSaving && <Refused what="New claims are still paused.">{refused}</Refused>}
      </div>
      {isOn && (
        <BarDoes key={JSON.stringify(pause.what)}>
          <Button off={off} onPress={onAnother}>Change duration…</Button>
          <Button look="primary" off={off} isPending={isSaving} onPress={onGoOn}>Resume</Button>
        </BarDoes>
      )}
    </div>
  )
}
