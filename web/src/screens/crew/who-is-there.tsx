import { MenuItem } from '../../parts/actions/offer.tsx'
import { usePaneSize } from '../../parts/panes/active.ts'
import { useRef, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { Color } from '../../theme/palettes.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { AgentNow, NearlyUsed, PauseView, StoppedView, Talk } from '../rooms/made-of.ts'
import { useNow } from '../rooms/use-now.ts'
import { fromNextStart, programs, runningAs } from './words.ts'
import { atTime } from '../rooms/words.ts'
import { Goes } from '../goes.tsx'
import { FoldersCard } from './folders-page.tsx'
import { AddAgent, AllRetired, PaidKey, useFocusInCrew, useSelection, whoseWords, type CrewPageProps } from './crew-page.tsx'
import { CrewScreen } from './head.tsx'
import { HeardAt } from './heard.tsx'
import { Nearly, type GiveControl } from './nearly.tsx'
import { PausedList, type CanPause } from './pause.tsx'
import { StopMark } from './stop-mark.tsx'
import { StoppedBar } from './stop-all.tsx'
import { stepNames } from './talk-numbers.ts'
import { allowanceWords, groupsThere, isPaused, whatNow, whatStopped, type Group, type GroupId, type There } from './there.ts'
import './there.css'

export interface WhoIsThereProps extends CrewPageProps, Pick<CanPause, 'projects' | 'teams'> {
  /** What each is doing, by the number of its `CrewView`. Whoever isn't in here is shown as the
      crew itself says it. */
  give?: GiveControl
  there: readonly AgentNow[]
  pauses: readonly PauseView[]
  goingOn?: Readonly<Record<number, Sending>>
  onGoOn: (pause: PauseView) => void
  /** Opens `PauseNew`, for one agent or for anything. */
  onPause: (crew?: CrewView) => void
  /** Opens `TakeBack`. */
  onTakeBack: (crew: CrewView) => void
  /** Opens `StopAll`. */
  onStop: () => void
  nearly: readonly NearlyUsed[]
  /** Gives the issue to the one that is proposed. It asks first, as moving a claim always does. */
  onTakeOver: (one: NearlyUsed) => void
  /** Opens the menu that gives issues to anybody. `from`: who has them now. */
  onGive: (issues: readonly string[], from: number) => void
  onLeave: (one: NearlyUsed) => void
  /** Which step is on. */
  talk: Talk
  talkHref: string
  /** Everything is stopped. */
  stopped?: StoppedView | null
  onStartAgain: (crew: CrewView) => void
  startingAgain?: Readonly<Record<number, Sending>>
  /** Asks first who goes on. */
  onLetGoOn: () => void
  resumeOff?: string | undefined
  onSeeOpen?: () => void
}

type PageProps = CrewPageProps & Partial<WhoIsThereProps>

/** "Who is there": who is on shift and doing what, who rests until when, what is paused, and
    whose plan is nearly used up. */
export function WhoIsThere(props: PageProps) {
  const { members, retired, accounts, links, chosen = null, beside, writing, onAdd, bringingBack = {}, off } = props
  const { there = [], pauses = [], goingOn = {}, nearly = [], talk, talkHref, stopped = null, projects = [], teams = [], folders, countsProblem, total, drop } = props
  const now = useNow()
  const list = useRef<HTMLElement>(null)
  const { willComeBack } = useFocusInCrew(list, chosen, members)
  const selection = useSelection(props, list)
  const paid = accounts.filter(({ signed_in, own_key }) => signed_in === 'paid_key' && !own_key).map(({ label }) => label)
  const isPaid = ({ account }: CrewView) => account !== null && paid.includes(account)
  const crew = members.map(runningAs)
  const pane = usePaneSize()
  const compact = pane && pane.width < 560
  return (
    <CrewScreen
      page="crew"
      title="Crew"
      menu={compact && props.onPause && (
        <>
          <MenuItem off={off} onAction={() => { props.onPause?.() }}>Pause new work…</MenuItem>
          {!stopped && props.onStop && <MenuItem off={off} onAction={props.onStop}>Stop everything</MenuItem>}
        </>
      )}
      action={
        <>
          {!compact && props.onPause && (
            <Goes to={list} className="account-does">
              <Button icon="pause" off={off} onPress={() => { props.onPause?.() }}>Pause new work…</Button>
              {!stopped && props.onStop && <Button icon={<StopMark />} off={off} onPress={props.onStop}>Stop everything…</Button>}
            </Goes>
          )}
          <AddAgent writing={writing} onAdd={onAdd} off={off} />
        </>
      }
    >
      <PaidKey names={crew.filter(isPaid).map(({ name }) => name)} href={links.accounts} />
      {props.onLetGoOn && <StoppedBar stopped={stopped} onLetGoOn={props.onLetGoOn} onSeeOpen={props.onSeeOpen} off={off ?? props.resumeOff} />}
      <div className="crew-body">
        <section className="crew-list" aria-label="Crew" ref={list} tabIndex={-1} data-place="crew" data-plain-list
          onKeyDown={(event) => {
            if (event.key === 'Escape' && selection.selected.length && !props.moving && event.currentTarget.contains(event.target as Node)) {
              event.stopPropagation()
              selection.clear()
            }
          }}>
          <div className="crew-inside there-inside">
            {props.paused}
            {props.onGoOn && <PausedList {...{ pauses, goingOn, projects, teams, accounts, crew, off }} isStopped={stopped !== null} onGoOn={props.onGoOn} />}
            {countsProblem && <p role="alert">{countsProblem}</p>}
            <YouWereWriting {...writing} {...(drop && { drop })} gone={(name) => whoseWords(name, members, retired)} />
            {members.length === 0 ? (
              <div className="crew-empty">
                <Empty icon="crew" title="No agents yet">
                  Give an agent a name here, and then tell it that name.
                </Empty>
              </div>
            ) : (
              <>
                {!stopped && nearly.map((one) => (
                  <Nearly
                    key={`${one.account} ${one.has.issue}`}
                    one={one}
                    give={props.give}
                    crew={crew}
                    off={off}
                    onTakeOver={() => { props.onTakeOver?.(one) }}
                    onSomebodyElse={() => { props.onGive?.([one.has.issue], one.has.crew) }}
                    onLeave={() => { props.onLeave?.(one) }}
                  />
                ))}
                {total && <h2 className="crew-counts">{members.length} {members.length === 1 ? 'agent' : 'agents'}, {total}</h2>}
                <Groups {...props} selection={selection} groups={groupsThere(members, there, stopped)} stopped={stopped} now={now} isPaid={isPaid} list={list} />
              </>
            )}
            <AllRetired
              retired={retired}
              bringingBack={bringingBack}
              off={off}
              onBringBack={(one) => {
                willComeBack(one.id)
                props.onBringBack(one)
              }}
            />
            {!stopped && talk && talkHref && (
              <section className="there-card there-talk" data-setting="talk" aria-label="Talk between agents">
                <Icon name="rooms" size={19} color="acc" />
                <h2>Talk between agents</h2>
                <p><strong>{stepNames[talk]}</strong> <span>· It uses their plans</span></p>
                <Button href={talkHref} label="Change… how much agents talk with each other">Change…</Button>
              </section>
            )}
            {folders && <FoldersCard {...folders} />}
            {props.contextSettings}
          </div>
          {selection.toolbar}
        </section>
        {beside && <div className="crew-beside">{beside}</div>}
      </div>
    </CrewScreen>
  )
}

const marks: Record<Exclude<GroupId, 'ended'>, [IconName, Color]> = {
  shift: ['sun', 'prog'], resting: ['away', 'mut'], out: ['blocked', 'stuck'], free: ['moon', 'mut'], off: ['moon', 'mut'], asked: ['away', 'mut'], idle: ['moon', 'mut'],
}

interface GroupsProps extends PageProps {
  selection: ReturnType<typeof useSelection>
  groups: readonly Group[]
  stopped: StoppedView | null
  now: number
  isPaid: (crew: CrewView) => boolean
  list: RefObject<HTMLElement | null>
}

function Groups(props: GroupsProps) {
  const { groups, stopped } = props
  const next = useNextLine()
  return (
    <>
      <div className="there-titles there-columns" aria-hidden="true">
        <span>Agent</span>
        <span>Right now</span>
        <span>Runs on</span>
        <span>{stopped ? '' : 'Last heard from'}</span>
      </div>
      {/* One list for all groups, so that an agent keeps its line, and the focus with it, when it goes to another one. */}
      <ul className="there-list" ref={next}>
        {groups.flatMap(({ id, title: called, note, rows }) => [
          <li key={id} className="there-head">
            {id === 'ended' ? <StopMark /> : <Icon name={marks[id][0]} size={17} color={marks[id][1]} />}
            <h2><Words>{called}</Words></h2>
            {note !== '' && <p><Words>{note}</Words></p>}
          </li>,
          ...rows.map((row) => <Row key={row.member.crew.id} {...props} row={row} group={id} />),
        ])}
      </ul>
    </>
  )
}

function Row(props: GroupsProps & { row: There; group: GroupId }) {
  const { row, group, stopped, now, isPaid, links, chosen = null, selection, off, pauses = [] } = props
  const { member: { crew }, now: state } = row
  const place = useRef<HTMLLIElement>(null)
  const running = props.running?.get(crew.id)
  const isChosen = crew.id === chosen
  const [one, ...others] = stopped?.agents.filter((agent) => agent.crew === crew.id) ?? []
  const after = stopped ? whatStopped(row, one, now) : null
  const { words, color, waits } = after ?? (props.askedToStop?.includes(crew.id)
    ? { words: 'Stop requested', color: 'prog', waits: [] }
    : whatNow(row, isPaused(row.member, pauses, now), now))
  // On the ground of the one that is chosen some colors would be hard to read.
  const look = { color: `var(--${isChosen && color !== 'mut' ? 'ink' : color})` }
  const isLoud = color !== 'ink' && color !== 'mut'
  const starting = props.startingAgain?.[crew.id]
  /** Its words stand beside the button, and not in the line. */
  const isBeside = waits.length === 1
  const left = row.member.plan?.left
  const run = runningAs(row.member)
  const next = group === 'ended' || group === 'asked' ? undefined : fromNextStart(row.member)
  const account = props.accounts.find((one) => one.label === run.account)
  const maker = account && programs[account.program].maker
  const info = left && 'out' in left && left.out.allowance === null
    ? `${maker ?? 'The provider'} says that a limit is reached. It didn’t say which.`
    : left && 'unknown' in left ? 'Plan: Not known'
      : left && 'nearly' in left ? allowanceWords(left.nearly.name).nearly : row.usedUp
  const giveIssue = (id: string) => props.give ? props.give(id, 'Give it to…') : (
    <Button look="text" off={off} label={`Give it to… somebody else: ${id}`} onPress={() => { props.onGive?.([id], crew.id) }}>Give it to…</Button>
  )
  return (
    <li ref={place} tabIndex={stopped ? -1 : undefined} className="crew-row there-row" data-key={crew.id} data-actions data-agent={crew.id} data-chosen={isChosen ? true : undefined} data-selected={selection.has(crew.id) ? true : undefined}>
      <Leads href={links.agent(crew.id)} className="crew-line there-columns" current={isChosen}>
        <span className="crew-who there-who">
          <Portrait name={crew.name} face={crew.portrait} size={32} silent />
          <span>
            <span className="there-name"><strong><Words>{crew.name}</Words></strong> <small>{row.member.plan?.model ?? state?.family ?? run.family}</small></span>
            {running && <small>{running}</small>}
            <small className="there-now-below" style={isLoud ? look : undefined} data-loud={isLoud || undefined}>{isBeside ? <><span className="unseen">{words}</span>{'\u00a0'}</> : <Words>{words}</Words>}</small>
          </span>
        </span>
        <span className="there-now" style={look} data-loud={isLoud || undefined}>{isBeside ? <span className="unseen">{words}</span> : <Words>{words}</Words>}</span>
        <span className="there-runs">
          {group === 'ended' ? 'Started by Nonlinear' : group === 'asked' ? <Words>{`In ${one?.where ?? 'another program'}`}</Words> : isPaid(run) ? (
            <span className="crew-costs"><Icon name="key" size={17} /><Words>{`${run.account ?? ''}, on a paid key`}</Words></span>
          ) : <Words>{run.account ?? 'No accounts yet'}</Words>}
          {next && <small><Words>{next}</Words></small>}
          {info && <small><Words>{info}</Words></small>}
        </span>
        <span className="there-heard">{group !== 'ended' && <Right row={row} group={group} said={after?.right ?? null} since={one?.heard_at ?? null} />}</span>
      </Leads>
      {isBeside && (
        <span className="there-give">
          <span aria-hidden="true"><Words>{words}</Words></span>
          {waits[0] && giveIssue(waits[0])}
        </span>
      )}
      {waits.length > 1 && waits.map((issue) => <div className="crew-tasks" key={issue}>{issue} {giveIssue(issue)}</div>)}
      {others.map((other, index) => <div className="crew-tasks" key={index}>
        <Words>{[other.where, whatStopped(row, other, now).words].filter(Boolean).join(' · ')}</Words>
      </div>)}
      {selection.tick(crew)}
      <span className="there-does">
        <span className="there-more">
          {selection.menu(crew)}
        </span>
        {group === 'ended' && props.onStartAgain && (
          <Goes to={place} className="there-again">
            {starting?.refused !== undefined && !starting.isSaving && <small role="alert" className="crew-no"><Words>{starting.refused}</Words></small>}
            <Button look="text" off={off} isPending={starting?.isSaving ?? false} label={`Start again: ${crew.name}`} onPress={() => { props.onStartAgain?.(crew) }}>Start again</Button>
          </Goes>
        )}
      </span>
      {running && props.tasks?.(crew)}
    </li>
  )
}

interface RightProps {
  row: There
  group: GroupId
  /** What stands there instead of a time. */
  said: string | null
  /** When it heard that everything stops. */
  since: number | null
}

/** At the right of a line: when it is back, or when it was last heard from. */
function Right({ row: { member: { last_heard }, now }, group, said, since }: RightProps): ReactNode {
  const shift = now?.shift
  const rests = typeof shift === 'object' && 'resting' in shift ? shift.resting.until : null
  const back = useClock((at) => (rests === null ? '' : `Back ${atTime(rests, at)}`))
  if (said !== null) return said
  if (since !== null) return <>Since <When at={since} /></>
  const heard = last_heard === null ? null : <small><HeardAt at={last_heard} begins /></small>
  if (group === 'resting') return <><strong>{back || 'Back: Not known'}</strong>{heard}</>
  if (group === 'out' && typeof shift === 'object' && 'out_of_plan' in shift) return <><strong>Back <When at={shift.out_of_plan.until} form="at" /></strong>{heard}</>
  if (last_heard === null) return 'Not yet'
  return <HeardAt at={last_heard} begins />
}
