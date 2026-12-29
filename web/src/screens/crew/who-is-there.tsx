import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react'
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
import { atTime } from '../rooms/words.ts'
import { Goes } from '../goes.tsx'
import { isWritingAbout } from './agent-draft.ts'
import { AgentMenu } from './agent-menu.tsx'
import { AddAgent, AllRetired, PaidKey, useFocusInCrew, whoseWords, type CrewPageProps } from './crew-page.tsx'
import { CrewScreen } from './head.tsx'
import { HeardAt } from './heard.tsx'
import { Nearly } from './nearly.tsx'
import { PausedList, type CanPause } from './pause.tsx'
import { StopMark } from './stop-mark.tsx'
import { StoppedBar } from './stop-all.tsx'
import { stepNames } from './talk-numbers.ts'
import { groupsThere, isPaused, whatNow, whatStopped, type Group, type GroupId, type There } from './there.ts'
import './there.css'

export interface WhoIsThereProps extends CrewPageProps, Pick<CanPause, 'projects' | 'teams'> {
  /** What each is doing, by the number of its `CrewView`. Whoever isn't in here is shown as the
      crew itself says it. */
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
  onSeeOpen?: () => void
}

/** "Who is there": who is on shift and doing what, who rests until when, what is paused, and
    whose plan is nearly used up. */
export function WhoIsThere(props: WhoIsThereProps) {
  const { members, retired, accounts, links, chosen = null, beside, writing, onAdd, bringingBack = {}, off } = props
  const { there, pauses, goingOn = {}, nearly, talk, talkHref, stopped = null, projects, teams } = props
  const now = useNow()
  const list = useRef<HTMLElement>(null)
  const { willComeBack } = useFocusInCrew(list, chosen, members)
  const paid = accounts.filter(({ signed_in, own_key }) => signed_in === 'paid_key' && !own_key).map(({ label }) => label)
  const isPaid = ({ account }: CrewView) => account !== null && paid.includes(account)
  const crew = members.map((member) => member.crew)
  return (
    <CrewScreen
      page="crew"
      title="Who is there"
      action={
        <>
          {!stopped && members.length > 0 && (
            <>
              <Button icon="pause" off={off} onPress={() => { props.onPause() }}>Pause…</Button>
              <Button icon={<StopMark />} off={off} onPress={props.onStop}>Stop everything</Button>
            </>
          )}
          <AddAgent writing={writing} onAdd={onAdd} off={off} />
        </>
      }
    >
      <PaidKey names={crew.filter(isPaid).map(({ name }) => name)} href={links.accounts} />
      <StoppedBar stopped={stopped} onLetGoOn={props.onLetGoOn} onSeeOpen={props.onSeeOpen} off={off} />
      <div className="crew-body">
        <section className="crew-list" aria-label="Crew" ref={list} tabIndex={-1}>
          <div className="crew-inside there-inside">
            <YouWereWriting {...writing} gone={(name) => whoseWords(name, members, retired)} />
            {members.length === 0 ? (
              <div className="crew-empty">
                <Empty icon="crew" title="Nobody is in the crew yet">
                  Give an agent a name here, and then tell it that name.
                </Empty>
              </div>
            ) : (
              <>
                {!stopped && nearly.map((one) => (
                  <Nearly
                    key={`${one.account} ${one.has.issue}`}
                    one={one}
                    crew={crew}
                    off={off}
                    onTakeOver={() => { props.onTakeOver(one) }}
                    onSomebodyElse={() => { props.onGive([one.has.issue], one.has.crew) }}
                    onLeave={() => { props.onLeave(one) }}
                  />
                ))}
                {!stopped && <PausedList {...{ pauses, goingOn, projects, teams, accounts, crew, off }} onGoOn={props.onGoOn} />}
                <Groups {...props} groups={groupsThere(members, there, stopped)} stopped={stopped} now={now} isPaid={isPaid} list={list} />
                {!stopped && (
                  <section className="there-card there-talk" aria-label="Talk between agents">
                    <Icon name="rooms" size={19} color="acc" />
                    <h2>Talk between agents</h2>
                    <p><strong>{stepNames[talk]}</strong> <span>· It uses their plans</span></p>
                    <Button href={talkHref} label="Change… how much agents talk with each other">Change…</Button>
                  </section>
                )}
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
          </div>
        </section>
        {beside && <div className="crew-beside">{beside}</div>}
      </div>
    </CrewScreen>
  )
}

const marks: Record<Exclude<GroupId, 'ended'>, [IconName, Color]> = {
  shift: ['sun', 'prog'], resting: ['away', 'mut'], out: ['blocked', 'stuck'], free: ['moon', 'mut'], off: ['moon', 'mut'], asked: ['away', 'mut'], idle: ['moon', 'mut'],
}

/** Gives the focus back to what had it in a line that has moved. An agent that goes from one group
    to another stays the same line, but WebKit takes the focus from whatever moves. */
function useKeepsFocus(list: RefObject<HTMLElement | null>, order: string) {
  const had = useRef<Element | null>(null)
  useLayoutEffect(() => {
    const box = list.current
    if (!box) return
    const onIn = ({ target }: FocusEvent) => { had.current = target instanceof Element ? target : null }
    const onOut = ({ target, relatedTarget }: FocusEvent) => {
      if (relatedTarget) had.current = null
      // Nothing has it now. If the line only moved, the effect below has given it back by then.
      else queueMicrotask(() => { if (document.activeElement !== target && target instanceof Element && target.isConnected) had.current = null })
    }
    box.addEventListener('focusin', onIn)
    box.addEventListener('focusout', onOut)
    return () => {
      box.removeEventListener('focusin', onIn)
      box.removeEventListener('focusout', onOut)
    }
  }, [list])
  useLayoutEffect(() => {
    const one = had.current
    if (one instanceof HTMLElement && one.isConnected && document.activeElement === document.body) one.focus()
  }, [order])
}

interface GroupsProps extends WhoIsThereProps {
  groups: readonly Group[]
  stopped: StoppedView | null
  now: number
  isPaid: (crew: CrewView) => boolean
  list: RefObject<HTMLElement | null>
}

function Groups(props: GroupsProps) {
  const { groups, stopped, list } = props
  const next = useNextLine()
  useKeepsFocus(list, groups.map(({ rows }) => rows.map(({ member }) => member.crew.id).join()).join(' '))
  return (
    <>
      <div className="there-titles there-columns" aria-hidden="true">
        <span>Agent</span>
        <span>Right now</span>
        <span>Runs on</span>
        <span>{stopped ? '' : 'Last heard from'}</span>
      </div>
      {/* One list for all groups, so that an agent keeps its line when it goes to another one. */}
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
  const { row, group, stopped, now, isPaid, links, chosen = null, writing, off, pauses, list } = props
  const { member: { crew }, now: state } = row
  const place = useRef<HTMLLIElement>(null)
  const isChosen = crew.id === chosen
  const one = stopped?.agents.find((agent) => agent.crew === crew.id)
  const after = stopped ? whatStopped(row, one, now) : null
  const { words, color, waits } = after ?? whatNow(row, isPaused(row.member, pauses, now), now)
  // On the ground of the one that is chosen some colors would be hard to read.
  const look = { color: `var(--${isChosen && color !== 'mut' ? 'ink' : color})` }
  const isLoud = color !== 'ink' && color !== 'mut'
  const starting = props.startingAgain?.[crew.id]
  /** Its words stand beside the button, and not in the line. */
  const isBeside = waits.length > 0
  const give = waits.length === 1 ? 'Give it to…' : 'Give them to…'
  return (
    <li ref={place} tabIndex={-1} className="crew-row there-row" data-key={crew.id} data-agent={crew.id} data-chosen={isChosen || undefined}>
      <Leads href={links.agent(crew.id)} className="crew-line there-columns" current={isChosen}>
        <span className="crew-who there-who">
          <Portrait name={crew.name} face={crew.portrait} size={32} silent />
          <span>
            <span className="there-name"><strong><Words>{crew.name}</Words></strong> <small>{state?.family ?? crew.family}</small></span>
            <small className="there-now-below" style={isLoud ? look : undefined} data-loud={isLoud || undefined}>{isBeside ? <><span className="unseen">{words}</span>{'\u00a0'}</> : <Words>{words}</Words>}</small>
          </span>
        </span>
        <span className="there-now" style={look} data-loud={isLoud || undefined}>{isBeside ? <span className="unseen">{words}</span> : <Words>{words}</Words>}</span>
        <span className="there-runs">
          {group === 'ended' ? 'Started by Nonlinear' : group === 'asked' ? <Words>{`In ${one?.where ?? 'another program'}`}</Words> : isPaid(crew) ? (
            <span className="crew-costs"><Icon name="key" size={17} /><Words>{`${crew.account ?? ''}, on a paid key`}</Words></span>
          ) : <Words>{crew.account ?? 'No account yet'}</Words>}
        </span>
        <span className="there-heard">{group !== 'ended' && <Right row={row} group={group} said={after?.right ?? null} since={one?.heard_at ?? null} />}</span>
      </Leads>
      {isBeside && (
        <span className="there-give">
          <span aria-hidden="true"><Words>{words}</Words></span>
          <Button look="text" off={off} label={`${give} somebody else: ${waits.join(', ')}`} onPress={() => { props.onGive(waits, crew.id) }}>{give}</Button>
        </span>
      )}
      <span className="there-does">
        <span className="there-more unseen">
          <AgentMenu
            name={crew.name}
            off={off}
            isWriting={isWritingAbout(writing.drafts, crew.id)}
            returnTo={() => list.current}
            onChange={() => { props.onChange(crew) }}
            onShowSignOn={() => { props.onShowSignOn(crew) }}
            onPause={stopped ? undefined : () => { props.onPause(crew) }}
            onTakeBack={() => { props.onTakeBack(crew) }}
            onRetire={() => { props.onRetire(crew) }}
          />
        </span>
        {group === 'ended' && (
          <Goes to={place} className="there-again">
            {starting?.refused !== undefined && !starting.isSaving && <small role="alert" className="crew-no"><Words>{starting.refused}</Words></small>}
            <Button look="text" off={off} isPending={starting?.isSaving ?? false} label={`Start again: ${crew.name}`} onPress={() => { props.onStartAgain(crew) }}>Start again</Button>
          </Goes>
        )}
      </span>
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
  if (group === 'resting' && back !== '') return <strong>{back}</strong>
  if (group === 'out' && typeof shift === 'object' && 'out_of_plan' in shift) return <strong><When at={shift.out_of_plan.until} form="line" /></strong>
  if (last_heard === null) return 'Not yet'
  const isGone = group === 'off' || (group === 'idle' && shift === 'off')
  return isGone ? <>Since <When at={last_heard} /></> : <HeardAt at={last_heard} begins />
}
