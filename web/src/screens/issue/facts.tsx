import { use, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { LabelDot, priorities, PriorityMark, priorityName, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { isKeyFor } from '../../keys.ts'
import { Day, daysOver, useClock } from '../../parts/ago.tsx'
import { whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { DayPick } from '../../parts/day-pick.tsx'
import { Field as Line } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { typeName } from '../said/said.ts'
import type { Change } from '../../wire/Change.ts'
import type { Field } from '../../wire/Field.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { StatusView } from '../../wire/StatusView.ts'
import { useToday } from '../brain/today.ts'
import { useAsked } from '../issues/claim-question.tsx'
import { AreaAsk } from '../issues/area.tsx'
import type { IssueYours } from '../yours/of-issue.ts'
import { OwnFields } from '../yours/own-fields.tsx'
import { labelInFull, onAndOff, pickedLabels } from '../issues/edits.ts'
import { useAsSeen } from './as-seen.ts'
import { formatStatusTime, statusSpans, waitedInline } from './in-statuses.ts'
import { Face, type People } from './pieces.tsx'
import { factKeys, isOnItsWay, sentFrom, type Choices, type OpenFact, type Place, type StatusTimes, type To, type Writing } from './props.ts'
import { forget, SavingNote } from './saving.tsx'

/** For a change that has no words to put away. */
const nothing = () => undefined

interface FactsProps {
  issue: IssueView
  choices: Choices
  people: People
  spent: string | null
  statusTimes?: StatusTimes | undefined
  to: To
  writing: Writing
  onEdit: (change: Change, then: () => void) => void
  /** Until when it is put away, if it is. */
  snoozed?: ReactNode
  yours?: IssueYours | undefined
  /** Its size, its step and its cycle, behind the owner. */
  planned?: ReactNode
  /** Which detail picker a shortcut opened. */
  openFact?: OpenFact | null | undefined
  onOpenFact?: ((fact: OpenFact | null) => void) | undefined
}

/** "Nobody", "None" and so on are choices too, with a name that no other one has. */
const NONE = ' none'
const NEW_AREA = ' new area'
const levels = { checks: 'Checks', agent: 'Another agent', owner: 'You' } as const
const agentNote = {
  nobody: 'No one reviews this work. “Done” means only that an agent marked it complete.',
  owner: 'Only you can accept this work',
  any_other: 'An agent who didn’t work on this issue',
  other_kind: 'An agent who didn’t work on this issue, preferably using a different kind of model',
}
const levelName = (level: string) => (Object.hasOwn(levels, level) ? levels[level as keyof typeof levels] : level)


/** The lines of the column stay in sight while a value is chosen: its choices hang beside it. */
const BESIDE = 'left top'

/** What the issue is set to. A press on a value opens the choices. */
export function Facts({ issue, choices, people, spent, statusTimes, to, writing, onEdit, snoozed, yours, planned, openFact, onOpenFact }: FactsProps) {
  const { statuses, labels, projects } = choices
  const today = useToday()
  const milestones = projects.find(({ id }) => id === issue.project)?.milestones ?? []
  const status = statuses.find(({ name }) => name === issue.status)
  const shown = statuses.filter((one) => !one.hidden || one === status)
  const own = labels.filter((label) => issue.labels.includes(labelInFull(label))).map(({ id }) => id)
  /** Before a status ends the claim of whoever has it, that is asked: as the list does it. */
  const ask = useAsked()
  const list = useRef<HTMLDivElement>(null)
  const statusAt = useRef<HTMLDivElement>(null)
  const areaAt = useRef<HTMLDivElement>(null)
  const [addingArea, setAddingArea] = useState<{ from: string | null }>()
  const newArea = useState('')
  const off = use(AllOff)
  const isOff = off !== undefined
  const [ownOpen, setOwnOpen] = useState<OpenFact | null>(null)
  const open = onOpenFact ? (openFact ?? null) : ownOpen
  const setOpen = onOpenFact ?? setOwnOpen
  const openFor = (fact: OpenFact) => ({
    isOpen: open === fact,
    onOpenChange: (isOpen: boolean) => {
      if (isOpen) setOpen(fact)
      else if (open === fact) setOpen(null)
    },
  })
  /** While focus sits on a value button, `Picker` would take `s`, `p`, `l` and `a` for its own
      list instead of opening that field. Other letters stay with the picker. */
  const onKeyDownCapture = (event: KeyboardEvent<HTMLElement>) => {
    if (isOff || open !== null || isComposing(event.nativeEvent) || document.querySelector('.veil, .pop') !== null) return
    const { target, currentTarget } = event
    if (!(target instanceof HTMLElement) || !currentTarget.contains(target) || !target.matches('.picker-button')) return
    const fact = factKeys.find(([does]) => isKeyFor(does, event.nativeEvent))?.[1]
    if (fact === undefined) return
    event.preventDefault()
    event.stopPropagation()
    setOpen(fact)
  }
  useLayoutEffect(() => {
    if (open !== null) list.current?.querySelector(`[data-fact="${open}"] button`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [open])
  const [isTouching, setTouching] = useState(false)
  /** `there`: what stands there now. */
  const edit = (field: Field, there: Change['from'], from: Change['from'], now: Change['to']) => {
    if (there !== now) onEdit({ field, from, to: now }, nothing)
  }
  const seen = {
    status: useAsSeen(status?.id ?? null, open === 'status'),
    priority: useAsSeen(issue.priority, open === 'priority'),
    type: useAsSeen(issue.type),
    area: useAsSeen(issue.area),
    project: useAsSeen(issue.project),
    milestone: useAsSeen(issue.milestone?.id ?? null),
    proof: useAsSeen(issue.own_proof_level),
  }
  /** A text that is one of a few, or nothing. */
  const words = (field: 'type' | 'area', label: string, all: readonly string[]) => {
    const value = issue[field]
    const known = value === null || all.includes(value) ? all : [value, ...all]
    return (
      <Fact name={label} place={field} writing={writing} outside={issue.outside && value !== null} {...(field === 'area' && { at: areaAt })}>
        <Picker
          label={label}
          look="plain"
          none="None"
          side={BESIDE}
          {...(known.length > 8 && { search: 'Find one' })}
          choices={[
            { id: NONE, name: 'None' },
            ...known.map((name) => ({ id: name, name: field === 'type' ? typeName(name) : name })),
            ...(field === 'area' && !issue.outside ? [{ id: NEW_AREA, name: 'New area…', icon: 'plus' as const }] : []),
          ]}
          value={value}
          onOpenChange={seen[field].onOpenChange}
          onChange={(now) => {
            if (field === 'area' && now === NEW_AREA) setAddingArea({ from: seen.area.from })
            else edit(field, value, seen[field].from, now === NONE ? null : now)
          }}
        />
        {field === 'area' && addingArea && <AreaAsk anchor={areaAt} returnTo={() => areaAt.current?.querySelector('button') ?? null}
          off={off} kept={newArea} onChoose={(area) => { edit('area', value, addingArea.from, area) }} onClose={() => { setAddingArea(undefined) }} />}
      </Fact>
    )
  }
  const touches = useTouches(issue.touches, writing, onEdit)
  const owners: PickerChoice<string>[] = [
    { id: 'owner', name: 'You', icon: <Face of="owner" people={people} size={20} /> },
    // Who has left the crew, or works only in another team, still has the issue until somebody takes that away.
    ...[...people.crew.map(({ name }) => name), ...issue.owners.filter((name) => name !== 'owner' && !people.crew.some((one) => one.name === name))]
      .map((name) => ({ id: name, name, icon: <Face of={name} people={people} size={20} plain /> })),
  ]
  const first = (
    <>
      <Fact name="Status" place="status" writing={writing} at={statusAt}>
        <span className="issue-status-row">
          <Picker
            label="Status"
            look="plain"
            none={issue.status}
            icon={<StatusMark kind={issue.status_kind} silent />}
            choices={shown.map(({ id, name, kind }) => ({ id, name, icon: <StatusMark kind={kind} silent /> }))}
            value={status?.id ?? null}
            side={BESIDE}
            {...openFor('status')}
            onChange={(now) => {
              const from = seen.status.from
              if (now !== status?.id) ask([{ what: { issue: issue.id }, changes: [{ field: 'status', from, to: now }] }], statusAt)
            }}
          />
          <StatusTime
            since={issue.status_since}
            today={today}
            teamStatuses={statuses}
            currentStatusId={status?.id ?? null}
            statusTimes={statusTimes}
          />
        </span>
      </Fact>
      <Fact name="Priority" place="priority" writing={writing}>
        <Picker
          label="Priority"
          look="plain"
          none="No priority"
          choices={priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} silent /> }))}
          value={priorities.find((level) => level === issue.priority) ?? 0}
          side={BESIDE}
          {...openFor('priority')}
          onChange={(now) => {
            edit('priority', issue.priority, seen.priority.from, now)
          }}
        />
      </Fact>
      <Fact name="Owner" place="owners" writing={writing}>
        <Picker
          several
          label="Owner"
          look="plain"
          none="No owner"
          search="Find an owner"
          side={BESIDE}
          {...openFor('owners')}
          choices={owners}
          value={issue.owners}
          onChange={(now) => {
            onEdit({ field: 'owners', from: null, to: onAndOff(issue.owners, now) }, nothing)
          }}
        />
      </Fact>
      {planned}
      <Fact name="Labels" place="labels" writing={writing}>
        <Picker
          several
          label="Labels"
          look="plain"
          none="None"
          search="Find a label"
          side={BESIDE}
          width={262}
          {...openFor('labels')}
          choices={labels.map((label) => ({
            id: label.id,
            name: label.name,
            icon: <LabelDot color={label.color} />,
            ...(label.group !== null && { group: label.group }),
          }))}
          value={own}
          onChange={(now) => {
            // What was shown goes along: a label of the same group that came meanwhile is asked about.
            onEdit({ field: 'labels', from: { add: own, remove: [] }, to: onAndOff(own, pickedLabels(labels, now, own, issue.team)) }, nothing)
          }}
          foot={
            to.labels !== null && (
              <>
                Create labels in <TextLink href={to.labels}>team settings</TextLink>.
              </>
            )
          }
        />
      </Fact>
      <Fact name="Due date" place="due_on" writing={writing}>
        <Due
          issue={issue}
          onChange={(from, now) => {
            edit('due_on', issue.due_on, from, now)
          }}
        />
      </Fact>
      {words('type', 'Type', choices.types)}
      {words('area', 'Area', choices.areas)}
      <Fact name="Project" place="project" writing={writing}>
        <Picker
          label="Project"
          search="Find a project"
          look="plain"
          none="None"
          choices={[
            { id: 0, name: 'None' },
            ...projects.map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={17} /> })),
          ]}
          value={issue.project}
          side={BESIDE}
          onOpenChange={seen.project.onOpenChange}
          onChange={(now) => {
            edit('project', issue.project, seen.project.from, now === 0 ? null : now)
          }}
        />
      </Fact>
      {milestones.length > 0 && (
        <Fact name="Milestone" place="milestone" writing={writing}>
          <Picker
            label="Milestone"
            look="plain"
            none="None"
            choices={[{ id: 0, name: 'None' }, ...milestones]}
            value={issue.milestone?.id ?? 0}
            side={BESIDE}
            onOpenChange={seen.milestone.onOpenChange}
            onChange={(now) => {
              edit('milestone', issue.milestone?.id ?? null, seen.milestone.from, now === 0 ? null : now)
            }}
          />
        </Fact>
      )}
      {yours?.starts && (
        <Fact name="Start date" place="starts_on" writing={writing}>
          <Starts {...yours.starts} />
        </Fact>
      )}
      {snoozed && (
        <div className="issue-about" data-fact="snooze">
          <dt>Snoozed</dt>
          <dd>{snoozed}</dd>
        </div>
      )}
    </>
  )
  const last = (
    <>
      <Fact name="Checked by" place="proof_level" writing={writing}>
        <Picker
          label="Checked by"
          look="plain"
          none={levelName(issue.proof_level)}
          width={270}
          choices={[
            {
              id: NONE,
              // Never the same name as the choice below it. What its team has is only known
              // while nothing was chosen for this issue and no check waits.
              name: issue.own_proof_level === null && issue.waiting_check_by === null
                ? `Team default (${levelName(issue.owner_accepts ? 'owner' : issue.proof_level)})`
                : 'Team default',
              note: 'Use the team’s review rules',
            },
            { id: 'checks', name: levels.checks, note: 'When work finishes, all requirements must be marked as met for the issue to move to Done' },
            { id: 'agent', name: levels.agent, note: agentNote[issue.who_checks.who] },
            { id: 'owner', name: levels.owner, note: 'Only you can accept this work' },
          ]}
          value={issue.own_proof_level ?? NONE}
          side={BESIDE}
          onOpenChange={seen.proof.onOpenChange}
          onChange={(now) => {
            edit('proof_level', issue.own_proof_level, seen.proof.from, now === NONE ? null : now)
          }}
        />
      </Fact>
      <Fact
        name="Affected files"
        place="touches"
        writing={writing}
        outside={issue.outside && issue.touches.length > 0}
        isWriting={isTouching}
        onGoOn={() => {
          setTouching(true)
        }}
        onAgain={touches.again}
      >
        <Touches touches={issue.touches} {...touches} isOpen={isTouching} onOpenChange={setTouching} />
      </Fact>
      {spent !== null && (
        <div className="issue-about">
          <dt>Time spent</dt>
          <dd>
            <span className="issue-about-only">{spent}</span>
          </dd>
        </div>
      )}
    </>
  )
  // The owner's own fields stand by themselves, so the column is in two parts then. The letters
  // count in all of it.
  const ownFields = yours?.fields?.all.length ? yours.fields : undefined
  return (
    <div ref={list} className="issue-facts-all" onKeyDownCapture={onKeyDownCapture}>
      <dl className="issue-facts">{first}{!ownFields && last}</dl>
      {ownFields && (
        <>
          <OwnFields fields={ownFields} people={people} writing={writing} />
          <dl className="issue-facts">{last}</dl>
        </>
      )}
    </div>
  )
}

interface FactProps {
  name: string
  place: Place
  writing: Writing
  /** Somebody outside wrote the value. */
  outside?: boolean
  /** For what hangs on this line. */
  at?: RefObject<HTMLDivElement | null>
  /** Its field is open now. */
  isWriting?: boolean
  /** Opens its field again, if it has one that isn't on the page. */
  onGoOn?: () => void
  /** "Try again", where there are words that can have changed since. */
  onAgain?: () => void
  children: ReactNode
}

function Fact({ name, place, writing, outside = false, at, isWriting = false, onGoOn, onAgain, children }: FactProps) {
  return (
    <div ref={at} className="issue-about" data-fact={place}>
      <dt>{name}</dt>
      <dd>
        {children}
        {outside && <Icon name="cloud" size={15} color="mut" label="From outside" />}
        <SavingNote place={place} writing={writing} isWriting={isWriting} onGoOn={onGoOn} onAgain={onAgain} />
      </dd>
    </div>
  )
}

interface StatusTimeProps {
  since: number
  today: string
  teamStatuses: readonly StatusView[]
  currentStatusId: number | null
  statusTimes: StatusTimes | undefined
}

/** How long the issue has been in its present status, and on press a small window with how long
    it spent in each status from its history. */
function StatusTime({ since, today, teamStatuses, currentStatusId, statusTimes }: StatusTimeProps) {
  const around = use(AllOff)
  const timeText = waitedInline(since, today)
  if (!statusTimes) {
    return (
      <span className="issue-status-since">
        <span className="issue-status-comma" aria-hidden="true">,</span>
        <span className="issue-status-since-plain">{timeText}</span>
      </span>
    )
  }
  const label = timeText === 'today' ? 'In this status since today, show time in each status' : `In this status for ${timeText}, show time in each status`
  const spans = statusTimes.entries ? statusSpans(statusTimes.entries, teamStatuses, currentStatusId, statusTimes.allStatuses ?? teamStatuses) : []
  return (
    <span className="issue-status-since">
      <span className="issue-status-comma" aria-hidden="true">,</span>
      {/* Reading history doesn't change anything, so it stays reachable while Nonlinear is away. */}
      <AllOff value={undefined}>
        <Popup
          label="Time in each status"
          side="bottom end"
          width={280}
          {...(statusTimes.isOpen !== undefined && { isOpen: statusTimes.isOpen })}
          onOpenChange={statusTimes.onOpenChange}
          button={
            <Button look="quiet" size="tiny" label={label}>
              {timeText}
            </Button>
          }
        >
          <div className="issue-status-pop">
            {statusTimes.problem !== undefined ? (
              <div className="issue-status-pop-state">
                <p role="alert" className="issue-note"><Words>{statusTimes.problem}</Words></p>
                <Button look="quiet" size="small" off={whileAway(around)} onPress={statusTimes.again}>
                  Try again
                </Button>
              </div>
            ) : statusTimes.loading || statusTimes.entries === undefined ? (
              <p role="status" className="issue-note issue-status-pop-state">Loading…</p>
            ) : (
              <ul className="issue-status-times" aria-label="Time in each status">
                {spans.map((row) => (
                  <li key={row.id} className="issue-status-times-row">
                    <StatusMark kind={row.kind} silent />
                    <span className="issue-status-times-name"><Words>{row.name}</Words></span>
                    {row.isCurrent && statusTimes.fetchedAt !== undefined ? (
                      <LiveStatusTime ms={row.ms} since={statusTimes.fetchedAt} />
                    ) : (
                      <span className="issue-status-times-time">{formatStatusTime(row.ms)}</span>
                    )}
                    {row.isCurrent && <span className="issue-status-times-now">now</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Popup>
      </AllOff>
    </span>
  )
}

/** Keeps the ongoing visit's duration moving with the page clock while the popup stays open. */
function LiveStatusTime({ ms, since }: { ms: number; since: number }) {
  const words = useClock((now) => formatStatusTime(ms + Math.max(0, now - since)))
  return <span className="issue-status-times-time">{words}</span>
}

function Due({ issue: { due_on: on, finished_at: finished }, onChange }: { issue: IssueView; onChange: (from: string | null, day: string | null) => void }) {
  const seen = useAsSeen(on)
  const isOver = useClock((now) => on !== null && finished === null && daysOver(on, now) > 0)
  return (
    <span className={on === null ? 'issue-value issue-value-none' : isOver ? 'issue-value issue-value-over' : 'issue-value'}>
      <DayPick
        label="Due date"
        value={on}
        onOpenChange={seen.onOpenChange}
        onChange={(to) => { onChange(seen.from, to) }}
        button={
          <Button look="plain" size="small" {...(on !== null && { icon: 'calendar' })}>
            <span className="unseen">Due date: </span>
            {on === null ? 'No date' : <Day on={on} form="plain" />}
          </Button>
        }
      />
    </span>
  )
}

/** The day on which it is meant to begin. */
function Starts({ on, onChange }: NonNullable<IssueYours['starts']>) {
  const seen = useAsSeen(on)
  return (
    <span className={on === null ? 'issue-value issue-value-none' : 'issue-value'}>
      <DayPick
        label="Start date"
        value={on}
        onOpenChange={seen.onOpenChange}
        onChange={(to) => {
          if (to !== on) onChange(seen.from, to)
        }}
        button={
          <Button look="plain" size="small" {...(on !== null && { icon: 'calendar' })}>
            <span className="unseen">Start date: </span>
            {on === null ? 'No date' : <Day on={on} form="plain" />}
          </Button>
        }
      />
    </span>
  )
}

/** Whoever opens the list wants to add to it, so the caret stands behind the last path. One
    and the same function, or it would move the caret with each letter. */
export function caretAtEnd(field: HTMLTextAreaElement | null) {
  field?.setSelectionRange(field.value.length, field.value.length)
}

const paths = (text: string) => text.split('\n').map((path) => path.trim()).filter((path) => path !== '')

/** What is written in the list of its files, one on each line, and what sends it. */
function useTouches(touches: readonly string[], writing: Writing, onEdit: FactsProps['onEdit']) {
  const shown = touches.join('\n')
  const draft = writing.drafts['touches']
  const text = draft?.text ?? shown
  const sent = sentFrom(writing, 'touches')
  const isGoing = isOnItsWay(writing, 'touches')
  // While a change is on its way, the next one begins where that one ends.
  const from = isGoing && sent !== null ? sent : (draft?.from ?? shown)
  const save = () => {
    onEdit({ field: 'touches', from: paths(from), to: paths(text) }, () => {
      writing.putAway('touches', text)
    })
  }
  return {
    text,
    save,
    isSame: paths(text).join('\n') === paths(from).join('\n'),
    /** "Try again": sends what stands there now. */
    again: () => {
      if (!draft || sent === paths(text).join('\n')) writing.onAgain('touches')
      else save()
    },
    onChange: (now: string) => {
      if (now === from && !isGoing) forget(writing, 'touches')
      else writing.writeOver('touches', now, shown)
    },
  }
}

type TouchesProps = Omit<ReturnType<typeof useTouches>, 'again'> & {
  touches: readonly string[]
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
}

/** Its files. They are saved with the button, because a small window closes more easily than a
    page. "Cancel" only closes it: what was typed stays a draft. */
function Touches({ touches, text, isSame, save, onChange, isOpen, onOpenChange }: TouchesProps) {
  return (
    <span className={touches.length === 0 ? 'issue-value issue-value-none' : 'issue-value'}>
      <FieldAsk
        title="Affected files"
        side="left top"
        width={360}
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        button={
          <Button look="plain" size="small">
            <span className="unseen">Affected files: </span>
            <span className="issue-value-words">
              {touches.length === 0 ? 'No files listed' : <Words>{touches.map((path) => path.split('/').at(-1) || path).join(', ')}</Words>}
            </span>
          </Button>
        }
        answers={(close) => (
          <>
            <Button
              look="primary"
              isDisabled={isSame}
              onPress={() => {
                save()
                close()
              }}
            >
              Save
            </Button>
            <Button look="quiet" onPress={close}>
              Cancel
            </Button>
          </>
        )}
      >
        <Line
          label="One path on each line"
          lines={4}
          autoFocus
          inputRef={caretAtEnd}
          value={text}
          hint="Agents see it when two issues change the same files."
          onChange={onChange}
        />
      </FieldAsk>
    </span>
  )
}
