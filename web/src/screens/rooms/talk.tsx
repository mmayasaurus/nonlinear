import { memo, useDeferredValue, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import type { Sending } from '../../parts/drafts.ts'
import { useGoesAway, useSentIt } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { Asked, askTitle, Left, OneFile } from '../issue/activity.tsx'
import { called } from '../issue/happened.ts'
import { useAtEnd } from './at-end.ts'
import { becomeDraft } from './become.tsx'
import type { AgentNow, CircleView, Line, MadeOf, Name, NamedView, SaidView } from './made-of.ts'
import { whoCanBeNamed } from './naming.ts'
import { newsOf } from './news.ts'
import type { TalkProps } from './props.ts'
import { useNow } from './use-now.ts'
import { agentsReach, atTime, beginning, circleSaid, circleWhy, isSettled, nameSaid, reachOf, saidKey, settledSaid, talksOf, type Entry, type Reach } from './words.ts'
import { Write } from './write.tsx'
import './rooms.css'

/** What was said in a room, and the line to write in. It is the same in the list of rooms, in the
    tab of a project and beside anything else: `small` for a narrow column. */
export function RoomTalk(props: TalkProps & { small?: boolean }) {
  const { here, others, page, writing, saying, files, off, small = false } = props
  const field = useRef<HTMLTextAreaElement>(null)
  const [toField] = useState(() => () => field.current)
  const can = useMemo(() => whoCanBeNamed(here.room, here.agents, others), [here.room, here.agents, others])
  const both = typeof here.room === 'object' && 'pair' in here.room ? here.room.pair : null
  // A letter in the field is a change of the drafts, and all messages would be drawn anew before it
  // shows. So they follow a moment later, and the next letter goes before them.
  const later = useDeferredValue(props)
  return (
    <section className={small ? 'room-talk room-talk-small' : 'room-talk'} aria-label="What was said" aria-busy={page === null || undefined}>
      <AllThatWasSaid {...later} toField={toField} />
      <Write
        here={here}
        can={can}
        writing={writing}
        saying={saying}
        files={files}
        off={off}
        field={field}
        onAddFiles={props.onAddFiles}
        onLeaveOut={props.onLeaveOut}
        onSay={(text, names, then) => {
          // Both of the two hear what is written in their talk.
          const all: Name[] = both ? both.map((crew) => ({ crew })) : names
          props.onSay({ room: here.room, text, names: all, answers: null }, then)
        }}
      />
    </section>
  )
}

const AllThatWasSaid = memo(function AllThatWasSaid(props: TalkProps & { toField: () => HTMLElement | null }) {
  const { here, page, circle, writing, off, hidesSettled = false, isLoading = false, toField } = props
  const entries = useMemo(() => talksOf(page?.lines ?? []), [page])
  const shown = hidesSettled ? entries.filter((one) => !isSettled(one)) : entries
  const newest = page?.lines.findLast((line) => 'said' in line)
  const sent = page?.lines.findLast((line) => 'said' in line && line.said.by === 'owner')
  const keyOf = (line: Line | undefined) => (line && 'said' in line ? saidKey(line.said.id) : undefined)
  const { box, hold } = useAtEnd({
    first: entries[0]?.key,
    last: keyOf(newest),
    sent: keyOf(sent),
    onEnd: () => { if (newest && 'said' in newest) props.onSeen(newest.said.id) },
  })
  const list = useNextLine()
  const keys = new Set(page?.lines.flatMap((line) => ('said' in line ? [saidKey(line.said.id)] : [])))
  const news = useNews(page === null ? null : entries)
  return (
    <>
      <p className="unseen" role="status">{news !== null && <Words>{news}</Words>}</p>
      <p className="unseen" role="status">{circle && <Words>{circleSaid(circle)}</Words>}</p>
      {/* Tab reaches it, and then the arrows scroll it: WebKit doesn't see to that by itself. */}
      <div ref={box} className="room-scrolls" role="group" aria-label={`What was said in ${here.name}`} tabIndex={0}>
        <div>
          {page?.more === true && (
            <Button size="small" again isPending={isLoading} onPress={props.onEarlier}>
              Show earlier messages
            </Button>
          )}
          <ol ref={list} className="room-lines">
            {page !== null && entries.length === 0 && circle === null && <NothingYet name={here.name} isEveryone={here.room === 'everyone'} />}
            {withDays(shown).map(({ day, at, entry }, i) => (
              <DayAndEntry key={entry.key} day={day} at={at} isFrom={i === 0 && page?.more === false && typeof here.room === 'object' && 'issue' in here.room} entry={entry} {...props} onToggle={hold} />
            ))}
            {circle && <Circle circle={circle} toField={toField} off={off} onLeave={props.onLeaveCircle} />}
          </ol>
        </div>
      </div>
      <div className="room-lost">
        <YouWereWriting {...writing} gone={(name) => (name.startsWith('become ') && page !== null && !keys.has(name.slice(7)) ? 'about a message that isn’t on this page' : null)} />
      </div>
    </>
  )
})

/** What VoiceOver says when something happens here, until something else does. */
function useNews(entries: readonly Entry[] | null): string | null {
  const [now, setNow] = useState<{ entries: readonly Entry[] | null; says: string | null }>({ entries, says: null })
  if (now.entries !== entries) {
    // The first page of a room is no news.
    const says = now.entries && entries ? newsOf(now.entries, entries) : null
    setNow({ entries, says: says ?? now.says })
  }
  return now.says
}

function withDays(entries: readonly Entry[]) {
  let before = ''
  return entries.map((entry) => {
    const day = dayAt(entry.at)
    const isNew = day !== before
    before = day
    return { day: isNew ? day : null, at: entry.at, entry }
  })
}

function NothingYet({ name, isEveryone }: { name: string; isEveryone: boolean }) {
  return (
    <li className="room-nothing">
      <Icon name="rooms" size={38} color="acc" />
      <h2>Nobody has written here yet</h2>
      <p>
        <Words>{isEveryone ? 'This is the room of everybody.' : `This is the room of ${name}.`}</Words> Agents write here when they need help, or know
        something that others should know. So can you.
      </p>
    </li>
  )
}

// ---------- One line ----------

type OneProps = Omit<TalkProps, 'page' | 'circle' | 'saying' | 'files'> & {
  /** Right before a talk opens or folds. */
  onToggle: () => void
}

function DayAndEntry({ day, at, isFrom, entry, ...props }: OneProps & { day: string | null; at: number; isFrom: boolean; entry: Entry }) {
  return (
    <>
      {day !== null && (
        <li className="room-day">
          <span>
            <When at={at} form="day" />
            {isFrom && <>, from <When at={at} form="time" /></>}
          </span>
        </li>
      )}
      {entry.is === 'talk' ? (
        <Talk said={entry.said} answers={entry.answers} {...props} />
      ) : (
        <li data-key={entry.key} className="room-said">
          {entry.is === 'asks' ? <Asks ask={entry.ask} {...props} /> : <LeftHere entry={entry} {...props} />}
        </li>
      )}
    </>
  )
}

const agentCalled = ({ agents, others }: { agents: readonly AgentNow[]; others: readonly AgentNow[] }, name: string) =>
  [...agents, ...others].find((one) => one.name === name)

function Asks({ ask, here, others, owner, question }: OneProps & { ask: Extract<Entry, { is: 'asks' }>['ask'] }) {
  const who = ask.crew ?? 'system'
  const agent = agentCalled({ agents: here.agents, others }, who)
  return (
    <>
      <Portrait name={called(who)} face={agent?.portrait} size={36} silent />
      <div className="room-said-all">
        <SaidHead name={ask.answer === null ? called(who) : askTitle(ask)} family={agent?.family} at={ask.asked_at} />
        {ask.answer === null ? question(ask) : <Asked ask={ask} people={{ crew: [], owner }} />}
      </div>
    </>
  )
}

function LeftHere({ entry: { handoff }, here, others }: OneProps & { entry: Extract<Entry, { is: 'handoff' }> }) {
  const agent = agentCalled({ agents: here.agents, others }, handoff.by)
  return (
    <>
      <Portrait name={called(handoff.by)} face={agent?.portrait} size={36} silent />
      <div className="room-said-all">
        <SaidHead name={`${called(handoff.by)} let it go, and left a handoff`} at={handoff.at} />
        <Left handoff={handoff} />
      </div>
    </>
  )
}

function SaidHead({ name, family, at, outside = false }: { name: string; family?: string | undefined; at: number; outside?: boolean }) {
  return (
    <p className="room-said-head">
      <strong><Words>{name}</Words></strong>
      {family !== undefined && <span><Words>{family}</Words></span>}
      <When at={at} form="time" />
      {outside && <FromOutside />}
    </p>
  )
}

// ---------- A talk ----------

interface TalkOfProps extends OneProps {
  said: SaidView
  answers: readonly SaidView[]
}

/** A message with the answers below it. A settled one is one line, until somebody opens it. */
function Talk({ said, answers, ...props }: TalkOfProps) {
  const { settling, onSettle, onToggle, off } = props
  const [isOpen, setOpen] = useState(false)
  const line = useRef<HTMLLIElement>(null)
  const id = useId()
  const key = saidKey(said.id)
  const sending = settling[key]
  const inside = <Messages said={said} answers={answers} {...props} />
  const settle = (settled: boolean) => { onSettle(said.id, settled) }
  /** What is there after a talk was settled or opened: the button that does the opposite. */
  const goesOn = () => line.current?.querySelector<HTMLElement>('.room-settled-line, .room-again button') ?? line.current

  if (said.settled === null) {
    return (
      <li ref={line} data-key={key} className="room-talk-of" tabIndex={-1}>
        {inside}
        {said.opened_again && <Again said={said} opened={said.opened_again} sending={sending} off={off} returnTo={goesOn} onSettle={() => { settle(true) }} />}
        <Refused what="Not settled.">{sending?.refused}</Refused>
      </li>
    )
  }
  const { who, many } = settledSaid(said.settled[0], answers.length)
  return (
    <li ref={line} data-key={key} className="room-settled" tabIndex={-1}>
      <div className="room-settled-head">
        <MayBeOff className="room-settled-line" aria-expanded={isOpen} {...(isOpen && { 'aria-controls': id })} again onPress={() => { onToggle(); setOpen(!isOpen) }}>
          <Icon name="chevron" size={13} color="mut" />
          <Icon name="check" size={17} color="done" />
          <span className="room-settled-who"><strong><Words>{who}</Words></strong>, {many}</span>
          {!isOpen && <span className="room-settled-about"><Title lines={1}>{`“${beginning(said.text)}”`}</Title></span>}
        </MayBeOff>
        {isOpen && <OpenAgain sending={sending} off={off} returnTo={goesOn} onOpen={() => { settle(false) }} />}
      </div>
      <Refused what="Not opened.">{sending?.refused}</Refused>
      {isOpen && <div id={id} className="room-settled-all">{inside}</div>}
    </li>
  )
}

interface SettlesProps {
  sending: Sending | undefined
  off: string | undefined
  returnTo: () => HTMLElement | null
}

function OpenAgain({ sending, off, returnTo, onOpen }: SettlesProps & { onOpen: () => void }) {
  const sentIt = useSentIt(sending?.isSaving ?? false)
  const box = useGoesAway<HTMLSpanElement>(returnTo, sentIt.isOwn)
  return (
    <span ref={box} className="room-settled-act">
      <Button look="text" isPending={sending?.isSaving ?? false} off={off} onPress={() => { sentIt.sent(); onOpen() }}>Open it again</Button>
    </span>
  )
}

function Again({ said, opened, sending, off, returnTo, onSettle }: SettlesProps & { said: SaidView; opened: NonNullable<SaidView['opened_again']>; onSettle: () => void }) {
  const sentIt = useSentIt(sending?.isSaving ?? false)
  const box = useGoesAway<HTMLDivElement>(returnTo, sentIt.isOwn)
  const now = useNow()
  const had = opened.settled_by === 'owner' ? 'You' : opened.settled_by
  const by = opened.by === 'owner' ? 'you' : opened.by
  return (
    <div ref={box} className={said.by === 'owner' ? 'room-again room-again-own' : 'room-again'}>
      <Note icon="undo" color="acc" right={<Button look="text" isPending={sending?.isSaving ?? false} off={off} onPress={() => { sentIt.sent(); onSettle() }}>Settle it</Button>}>
        <Words>{`${had} had settled this. It is open again since ${by} ${opened.by_answer ? 'answered' : 'opened it'} ${atTime(opened.at, now)}.`}</Words>
      </Note>
    </div>
  )
}

/** Something about a message, below it. */
function Note({ icon, mark, color = 'mut', right, children }: { icon?: IconName; mark?: ReactNode; color?: 'mut' | 'done' | 'acc'; right?: ReactNode; children: ReactNode }) {
  return (
    <p className="room-note">
      {icon ? <Icon name={icon} size={15} color={color} /> : mark}
      <span>{children}</span>
      {right}
    </p>
  )
}

function Messages({ said, answers, ...props }: TalkOfProps) {
  return (
    <>
      <Message said={said} {...props} />
      {answers.length > 0 && (
        <ol className={said.by === 'owner' ? 'room-answers room-answers-own' : 'room-answers'}>
          {answers.map((one) => (
            <li key={saidKey(one.id)} data-key={saidKey(one.id)}>
              <Message said={one} isAnswer {...props} />
            </li>
          ))}
        </ol>
      )}
      <AnsweredBelow said={said} answers={answers} {...props} />
    </>
  )
}

/** The issue of this room, for "whoever has TST-21". */
const issueOf = ({ here }: Pick<OneProps, 'here'>) => (typeof here.room === 'object' && 'issue' in here.room ? here.room.issue : undefined)

/** Below the answers to a message of an agent: how long the answer took, or why it isn't there. */
function AnsweredBelow({ said, answers, here, others, onCopyLine }: TalkOfProps) {
  const now = useNow()
  if (said.by === 'owner') return null
  const says = agentsReach(said, answers, (crew) => [...here.agents, ...others].find(({ id }) => id === crew)?.name, issueOf({ here }), now)
  if (says === null) return null
  return (
    <div className="room-below">
      {'answered' in says ? <Note icon="check" color="done"><Words>{says.answered}</Words></Note> : <OneReach reach={says} onCopyLine={onCopyLine} />}
    </div>
  )
}

function Message({ said, isAnswer = false, ...props }: OneProps & { said: SaidView; isAnswer?: boolean }) {
  const { here, others, issue, fileHref, madeHref } = props
  const { by, at, text, outside, files, became } = said
  const all = [...here.agents, ...others]
  const nameOf = (one: NamedView) => all.find(({ id }) => id === one.to)?.name
  // What the core says about who is named. The words in the text can be anything.
  const names = said.names.map((one) => ('object' === typeof one.who ? nameOf(one) : nameSaid(one.who, undefined, issueOf({ here })))).filter((name) => name !== undefined)
  const words = <Markdown text={text} outside={outside} names={names} />
  const below = (
    <>
      {files.length > 0 && (
        <div className="room-files">
          {files.map((file) => <OneFile key={`${String(file.id)} ${String(file.version)}`} file={file} note="Open it here" href={fileHref(file)} />)}
        </div>
      )}
      {became.map((made) => <Made key={JSON.stringify(made)} made={made} by={by} issue={issue} href={madeHref(made)} />)}
    </>
  )
  const more = <More said={said} {...props} />
  if (by === 'owner') {
    return (
      <div className="room-own" data-message>
        <p className="room-own-when">You, <When at={at} form="time" /></p>
        <div className="room-own-line">{more}<div className="room-own-ground">{words}</div></div>
        {below}
        <HowFar names={said.names} crew={all} issue={issueOf({ here })} onCopyLine={props.onCopyLine} />
      </div>
    )
  }
  const agent = all.find(({ name }) => name === by)
  return (
    <div className="room-said" data-message>
      <Portrait name={by} face={agent?.portrait} size={isAnswer ? 28 : 36} silent />
      <div className="room-said-all">
        <SaidHead name={by} family={agent?.family} at={at} outside={outside} />
        {words}
        {below}
      </div>
      {more}
    </div>
  )
}

/** What there is to do with a message. */
function More({ said, off, writing, onMake, onCopyLink }: OneProps & { said: SaidView }) {
  const isWritten = writing.drafts[becomeDraft(said)] !== undefined
  const whose = said.by === 'owner' ? 'your message' : `the message of ${said.by}`
  const list = () => document.querySelector<HTMLElement>('.room-scrolls')
  return (
    <span className="room-more">
      <Menu label="This message" width={316} returnTo={list} button={<IconButton icon="more" label={`More about ${whose}`} size={28} />}>
        <MenuSection title="Make something of it">
          <MenuItem icon={<StatusMark kind="todo" size={17} silent />} note="Something to do" off={off} onAction={() => { onMake('issue', said) }}>An issue…</MenuItem>
          <MenuItem icon={<Icon name="seal" size={17} color="check" />} note={isWritten ? 'Go on with what you wrote' : 'Counts for everybody from now on'} off={off} onAction={() => { onMake('decision', said) }}>A decision…</MenuItem>
          <MenuItem icon={<Icon name="brain" size={17} color="mut" />} note={isWritten ? 'Go on with what you wrote' : 'Good to know. Kept in the shared brain'} off={off} onAction={() => { onMake('fact', said) }}>A fact…</MenuItem>
        </MenuSection>
        <MenuRule />
        <MenuItem icon="link" onAction={() => { onCopyLink(said.id) }}>Copy a link to it</MenuItem>
      </Menu>
    </span>
  )
}

/** What a message became. */
function Made({ made, by, issue, href }: { made: MadeOf; by: string; issue: TalkProps['issue']; href: string }) {
  if ('issue' in made) {
    const one = issue(made.issue)
    return (
      <Note mark={<StatusMark kind={one?.status ?? 'todo'} size={15} silent />}>
        Became an issue: <TextLink look="words" href={one?.href ?? href}><Words>{one ? `${made.issue}, ${one.title}` : made.issue}</Words></TextLink>
      </Note>
    )
  }
  if ('fact' in made) return <Note icon="brain">Saved as a fact. <TextLink look="words" href={href}>Open</TextLink></Note>
  return <Note icon="seal">{by === 'owner' ? 'You made this a decision.' : 'This is a decision now.'} <TextLink look="words" href={href}>Open</TextLink></Note>
}

interface HowFarProps {
  names: readonly NamedView[]
  crew: readonly Pick<AgentNow, 'id' | 'name' | 'portrait'>[]
  /** The issue that it is about, for "whoever has TST-21". */
  issue: string | undefined
  onCopyLine: (crew: number) => void
}

/** How far a message of the owner's got, for each name in it. The page of an issue has it below a
    comment, too. */
export function HowFar({ names, crew, issue, onCopyLine }: HowFarProps) {
  const now = useNow()
  const rows = names.map((one) => {
    const agent = crew.find(({ id }) => id === one.to)
    return { reach: reachOf(one, agent?.name, issue, now), agent }
  })
  const [only] = rows
  if (!only) return null
  if (rows.length === 1) return <OneReach reach={only.reach} onCopyLine={onCopyLine} />
  return (
    <ul className="room-reach" aria-label="How far it got">
      {rows.map(({ reach, agent }) => (
        <li key={reach.key}>
          <Portrait name={reach.name} face={agent?.portrait} size={24} silent />
          <strong><Words>{reach.name}</Words></strong>
          <Icon name={reach.mark} size={16} color={reach.mark === 'check' ? 'done' : 'mut'} />
          <span>
            <strong>{reach.state}</strong>
            {reach.more !== null && <> <small>{reach.more}</small></>}
          </span>
          {reach.isFinished && <CopyLine reach={reach} onCopyLine={onCopyLine} />}
        </li>
      ))}
    </ul>
  )
}

function OneReach({ reach, onCopyLine }: { reach: Reach; onCopyLine: (crew: number) => void }) {
  return (
    <Note icon={reach.mark} color={reach.mark === 'check' ? 'done' : 'mut'} right={reach.isFinished && <CopyLine reach={reach} onCopyLine={onCopyLine} />}>
      <Words>{reach.sentence}</Words>
    </Note>
  )
}

function CopyLine({ reach: { crew, name }, onCopyLine }: { reach: Reach; onCopyLine: (crew: number) => void }) {
  if (crew === null) return null
  return <Button look="text" label={`Copy a line for it, for ${name}`} onPress={() => { onCopyLine(crew) }}>Copy a line for it</Button>
}

// ---------- Back and forth ----------

/** Two agents went back and forth, and aren't told of each other any more. */
function Circle({ circle, toField, off, onLeave }: { circle: CircleView; toField: () => HTMLElement | null; off: string | undefined; onLeave: (circle: CircleView) => void }) {
  const isOwn = useRef(false)
  // It goes with a word of the owner's, or with "Leave it".
  const box = useGoesAway<HTMLLIElement>(toField, () => isOwn.current)
  // After a no it is still there, and then it goes by itself.
  useLayoutEffect(() => { isOwn.current = false }, [circle])
  return (
    <li ref={box} className="room-circle">
      <h2><Icon name="rooms" color="acc" /> <Words>{circleSaid(circle)}</Words></h2>
      <p><Words>{circleWhy(circle)}</Words></p>
      <div className="room-circle-acts">
        <Button look="primary" icon="comment" onPress={() => { toField()?.focus() }}>Say something</Button>
        <Button off={off} onPress={() => { isOwn.current = true; onLeave(circle) }}>Leave it</Button>
      </div>
    </li>
  )
}
