import { useAskOpinions } from '../opinions/asking.ts'
import { usePaneActive } from '../../parts/panes/active.ts'
import { PageLinks } from '../docs/page-links.tsx'
import { memo, useDeferredValue, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import type { Draft, Sending } from '../../parts/drafts.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu, MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { Ask, Popup } from '../../parts/popup.tsx'
import { askOfDraft } from '../../parts/question.tsx'
import { Refused } from '../../parts/refused.tsx'
import { parseCodeQuotes } from '../../parts/side-tabs/code-quote.ts'
import { MessageQuoteTags } from '../../parts/side-tabs/quote-tags.tsx'
import { Title } from '../../parts/title.tsx'
import { Asked, askTitle, Left, OneFile } from '../issue/activity.tsx'
import { called } from '../issue/happened.ts'
import { LostAmongAll, overAnswer } from '../waiting/lost.tsx'
import { KeepsPlace, useAtEnd } from './at-end.ts'
import { becomeDraft, withProject } from './become.tsx'
import { MOST, seenUpTo, unreadFrom, useInSight } from './in-sight.ts'
import type { AgentNow, CircleView, MadeOf, Name, NamedView, SaidView } from './made-of.ts'
import { whoCanBeNamed } from './naming.ts'
import { newsOf } from './news.ts'
import type { TalkProps } from './props.ts'
import { useSentOnce } from './taken.ts'
import { useNow } from './use-now.ts'
import { agentsReach, atTime, beginning, circleSaid, circleWhy, howMany, isOwn, isSettled, nameSaid, reachOf, roomKey, saidKey, settledSaid, talksOf, writerOf, type Entry, type Reach } from './words.ts'
import { Write } from './write.tsx'
import './rooms.css'

/** What was said in a room, and the line to write in. It is the same in the list of rooms, in the
    tab of a project and beside anything else: `small` for a narrow column. */
export function RoomTalk(props: TalkProps & { small?: boolean }) {
  return <RoomTalkOf key={props.sameRoom ?? roomKey(props.here.room)} {...props} />
}

function RoomTalkOf(props: TalkProps & { small?: boolean }) {
  const { here, others, page, writing, saying, files, off, small = false } = props
  const field = useRef<HTMLTextAreaElement>(null)
  const [toField] = useState(() => () => field.current)
  const can = useMemo(() => whoCanBeNamed(here.room, here.agents, others), [here.room, here.agents, others])
  const reply = writing.drafts['room reply']?.text
  const answers = reply && /^[cm][1-9][0-9]*$/.test(reply) ? (reply.startsWith('c') ? { comment: Number(reply.slice(1)) } : { message: Number(reply.slice(1)) }) : null
  const parent = useMemo(() => reply && page?.lines.find((line) => 'said' in line && saidKey(line.said.id) === reply), [page, reply])
  const both = typeof here.room === 'object' && 'pair' in here.room ? here.room.pair : null
  // A letter in the field is a change of the drafts, and all messages would be drawn anew before it
  // shows. So they follow a moment later, and the next letter goes before them.
  const later = useDeferredValue(props)
  return (
    <section className={small ? 'room-talk room-talk-small' : 'room-talk'} aria-label="Conversation" aria-busy={page === null || undefined}>
      <AllThatWasSaid {...later} toField={toField} />
      {answers && <div className="room-reply">
        <Icon name="undo" size={16} color="acc" />
        <span role="status">{parent && 'said' in parent ? <>
          <strong><Words>{isOwn(parent.said) ? 'Replying to yourself' : `Replying to ${parent.said.by}`}</Words></strong>{' '}
          {parent.said.outside && <FromOutside />} <When at={parent.said.at} form="time" /> <Words>{beginning(parent.said.text)}</Words>
        </> : <Words>{`Replying to ${reply ?? ''}`}</Words>}</span>
        <IconButton icon="close" label="Cancel reply" onPress={() => { writing.throwAway('room reply'); field.current?.focus() }} />
      </div>}
      <Write
        here={here}
        can={can}
        writing={writing}
        saying={saying}
        files={files}
        off={off}
        field={field}
        small={small}
        onAddFiles={props.onAddFiles}
        onLeaveOut={props.onLeaveOut}
        onOpenQuote={props.onOpenQuote}
        onSay={(text, names, going, then) => {
          // Both of the two hear what is written in their talk.
          const all: Name[] = both ? both.map((crew) => ({ crew })) : names
          return props.onSay({ room: here.room, text, names: all, answers }, going, (current) => {
            if (reply) writing.putAway('room reply', reply)
            then(current)
          })
        }}
      />
    </section>
  )
}

const AllThatWasSaid = memo(function AllThatWasSaid(props: TalkProps & { toField: () => HTMLElement | null }) {
  const { here, page, circle, off, hidesSettled = false, isLoading = false, toField } = props
  const { lines, newest, wrote, hasEarlier, hasLater, earlier, later, follow, goTo } = useInSight(page?.lines)
  const entries = useMemo(() => talksOf(lines), [lines])
  const shown = useMemo(() => (hidesSettled ? entries.filter((one) => !isSettled(one)) : entries), [entries, hidesSettled])
  const unread = page?.unread
  const first = unread && saidKey(unread[0])
  const inOrder = useMemo(() => first ? unreadFrom(page.lines, first) : undefined, [first, page])
  // Keep the separator in place while the messages below it are being read.
  const [divider, setDivider] = useState(first)
  if (first && !divider) setDivider(first)
  if (!first && props.markedAll && divider) setDivider(null)
  const [jump, setJump] = useState<{ key: string }>()
  const [outOfSight, setOutOfSight] = useState(false)
  const active = usePaneActive()
  const reported = useRef<{ key: string; at: number } | null>(null)
  const { box, isAtEnd, lookUp, lookDown, leave, toggled } = useAtEnd({
    hasNewest: !hasLater,
    last: newest && saidKey(newest.id),
    watch: active ? shown : undefined,
    wrote,
    onVisible: (at) => {
      setOutOfSight(!!first && !isShownIn(at, first))
      if (!active || off !== undefined || (!first && (hasLater || page?.unread === null))) return
      const seen = seenUpTo(lines, shown, reported.current, (key, folded) => isShownIn(at, key, folded), inOrder)
      if (!seen) return
      reported.current = { key: saidKey(seen.id), at: seen.at }
      props.onSeen(seen.id)
    },
    onMoved: follow,
  })
  const target = jump ?? props.jump
  const reached = useRef<typeof target>(undefined)
  // Both search and the unread button can point beyond the current page or
  // the slice of it that is drawn. Load only as far back as the target.
  useLayoutEffect(() => {
    if (!target || reached.current === target || !page || isLoading) return
    const frame = requestAnimationFrame(() => {
      const line = messageIn(box.current, target.key)
      if (line) {
        // Once the local jump ends, the link or search result behind it mustn't take us back.
        reached.current = props.jump
        line.scrollIntoView({ block: 'center' })
        if (jump) {
          box.current?.focus({ preventScroll: true })
          setJump(undefined)
        }
        return
      }
      const index = page.lines.findIndex((one) => 'said' in one && saidKey(one.said.id) === target.key)
      const post = page.lines[index]
      if (post && !lines.includes(post)) {
        leave()
        goTo(Math.max(0, index - 20))
      } else if (index < 0 && page.more) props.onEarlier()
      else {
        reached.current = props.jump
        if (jump) setJump(undefined)
      }
    })
    return () => { cancelAnimationFrame(frame) }
  })
  const [toBox] = useState(() => () => box.current)
  const list = useNextLine()
  const [removing, remove] = useState<{ said: SaidView; anchor: React.RefObject<HTMLButtonElement | null> }>()
  const cancel = () => { remove(undefined) }
  const keys = new Set(lines.flatMap((line) => ('said' in line ? [saidKey(line.said.id)] : [])))
  const isWhole = !hasEarlier && page?.more === false
  const unsaved = props.useUnsaved()
  /** Words that have no field here any more. The answer to a question is a draft of its issue, also
      where the room is that of a project. */
  const gone = (about: string, name: string, { text }: Draft) => {
    if (page === null) return null
    if (name.startsWith('become ') && !name.endsWith(' project')) return about === roomKey(here.room) && !keys.has(name.slice(7)) ? 'about a message that isn’t on this page' : null
    const id = askOfDraft(name)
    if (id === null) return null
    const line = page.lines.find((one) => 'asks' in one && one.asks.id === id)
    if (line && 'asks' in line) return line.asks.answer === null ? null : overAnswer(line.asks, text, unsaved)
    return about === issueOf({ here }) && !page.more ? `as a reply to a question about ${about} that’s no longer here` : null
  }
  return (
    <>
      <News page={page} />
      <p className="unseen" role="status">{circle && <Words>{circleSaid(circle)}</Words>}</p>
      {/* Tab reaches it, and then the arrows scroll it: WebKit doesn't see to that by itself. */}
      <div ref={box} className="room-scrolls" role="group" aria-label={`Messages in ${here.name}`} tabIndex={0}>
        <div>
          {(hasEarlier || page?.more === true) && (
            <Further isPending={isLoading && !hasEarlier} returnTo={toBox} onPress={() => { leave(); if (!earlier()) props.onEarlier(true) }}>Show earlier messages</Further>
          )}
          <ol ref={list} className="room-lines">
            {page?.lines.length === 0 && circle === null && <NothingYet name={here.name} isEveryone={here.room === 'everyone'} />}
            {withDays(shown).map(({ day, at, entry }, i) => (
              <DayAndEntry key={entry.key} day={day} at={at} isFrom={i === 0 && isWhole && typeof here.room === 'object' && 'issue' in here.room} entry={entry} {...props} divider={divider} remove={remove} toBox={toBox} onToggled={toggled} />
            ))}
            {circle && props.onLeaveCircle && !hasLater && <Circle key={`${roomKey(circle.room)} ${String(circle.at)}`} circle={circle} toField={toField} off={off} leaving={props.leaving} onLeave={props.onLeaveCircle} />}
          </ol>
          {hasLater && <Further isPending={false} returnTo={toBox} onPress={later}>Show later messages</Further>}
        </div>
      </div>
      {first && outOfSight && <div className="room-jump">
        <Button size="small" isPending={!!jump && isLoading} onPress={() => { setJump({ key: first }) }}>
          {`${howMany(unread[1], 'unread message')} · Jump to first unread`}
        </Button>
      </div>}
      {removing && <Ask
        title="Move this message to Trash?"
        about={isOwn(removing.said) ? 'Your message' : removing.said.by}
        note={<When at={removing.said.at} form="near" />}
        anchor={removing.anchor} returnTo={toBox} isOpen onClose={cancel}
        answers={<>
          <Button look="primary" off={off} onPress={() => { cancel(); props.onTrash?.(removing.said.id) }}>Move to Trash</Button>
          <Button onPress={cancel}>Cancel</Button>
        </>}
      >
        <p className="room-trash-quote">{removing.said.outside && <FromOutside />} <Words>{beginning(removing.said.text) || removing.said.files[0]?.name || ''}</Words></p>
        Replies and anything you created from this message will stay. You can restore the message from Trash.
      </Ask>}
      <KeepsPlace box={box} isAtEnd={isAtEnd} lookUp={lookUp} lookDown={lookDown} of={shown} />
      <div className="room-lost">
        <LostAmongAll together={withProject} useAllDrafts={props.useAllDrafts} write={props.write} gone={gone} />
      </div>
    </>
  )
})

/** Whether `key` (or its folded settled summary row) is currently displayed inside `box`. */
function messageIn(box: HTMLElement | null, key: string) {
  return box?.querySelector<HTMLElement>(`[data-post="${key}"]`)
}

function isShownIn(box: HTMLElement, key: string, foldedParent?: string): boolean {
  const one = messageIn(box, key) ?? box.querySelector<HTMLElement>(`[data-key="${foldedParent ?? key}"]`)
  if (!one) return false
  const frame = box.getBoundingClientRect()
  const rect = one.getBoundingClientRect()
  return rect.height > 0 && rect.bottom > frame.top && rect.top < frame.bottom
}

/** Brings more messages into sight, and goes when there are no more. */
function Further({ isPending, returnTo, onPress, children }: { isPending: boolean; returnTo: () => HTMLElement | null; onPress: () => void; children: string }) {
  // Whoever pressed it knows why it is gone.
  const box = useGoesAway<HTMLDivElement>(returnTo, () => true)
  return (
    <div ref={box} className="room-further">
      <Button size="small" again isPending={isPending} onPress={onPress}>{children}</Button>
    </div>
  )
}

/** So many pieces of news stay on the page. Whoever listens has heard those before them. */
const MOST_NEWS = 3

/** What VoiceOver says when something happens here, also what isn't in sight. Each piece is an
    element of its own: the same words twice are two pieces of news, and both are read. */
function News({ page }: Pick<TalkProps, 'page'>) {
  const entries = useMemo(() => (page === null ? null : talksOf(page.lines.slice(-MOST))), [page])
  const [now, setNow] = useState<{ entries: readonly Entry[] | null; told: { key: number; says: string }[] }>({ entries, told: [] })
  if (now.entries !== entries) {
    // The first page of a room is no news.
    const news = now.entries && entries ? newsOf(now.entries, entries) : []
    const next = (now.told.at(-1)?.key ?? 0) + 1
    setNow({ entries, told: news.length === 0 ? now.told : [...now.told, ...news.map((says, i) => ({ key: next + i, says }))].slice(-MOST_NEWS) })
  }
  return (
    <div className="unseen" role="log" aria-label="What happens here">
      {now.told.map(({ key, says }) => <p key={key}><Words>{says}</Words></p>)}
    </div>
  )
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
      <h2>No messages yet</h2>
      <p>
        <Words>{isEveryone ? 'Everyone shares this room.' : `This room is for ${name}.`}</Words> You and your agents can ask for help or share updates here.
      </p>
    </li>
  )
}

// ---------- One line ----------

type OneProps = Omit<TalkProps, 'page' | 'circle' | 'saying' | 'files'> & {
  /** This room's own scroll box, for returning focus from a menu. */
  toBox: () => HTMLElement | null
  toField: () => HTMLElement | null
  divider: string | null | undefined
  remove: (one: { said: SaidView; anchor: React.RefObject<HTMLButtonElement | null> }) => void
  /** A talk has just opened or folded by a press. */
  onToggled: () => void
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
        <SaidHead name={`${called(handoff.by)} left a handoff`} at={handoff.at} />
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

interface SettleAction {
  isBusy: boolean
  onSettle: () => void
}

/** A message with the answers below it. A settled one is one line, until somebody opens it. */
function Talk({ said, answers, ...props }: TalkOfProps) {
  const { settling, onSettle, onToggled, off } = props
  const [isOpen, setOpen] = useState(false)
  const wasOpen = useRef(false)
  const toggled = useEffectEvent(onToggled)
  // Before anything else is drawn: what comes in the same moment has nothing to do with it.
  useLayoutEffect(() => {
    if (wasOpen.current !== isOpen) toggled()
    wasOpen.current = isOpen
  }, [isOpen])
  const line = useRef<HTMLLIElement>(null)
  const id = useId()
  const key = saidKey(said.id)
  const sending = settling[key]
  const settle = (settled: boolean, then: () => void) => { onSettle?.(said.id, settled, then) }
  /** What is there after a talk was settled or opened: the button that does the opposite. */
  const goesOn = () => line.current?.querySelector<HTMLElement>('.room-settled-line, .room-again button') ?? line.current

  if (said.settled === null) {
    return (
      <li ref={line} data-key={key} className="room-talk-of" tabIndex={-1}>
        <OpenTalk said={said} answers={answers} sending={sending} returnTo={goesOn} onSettleTalk={(then) => { settle(true, then) }} {...props} />
        <Refused what="Couldn’t resolve the conversation.">{sending?.refused}</Refused>
      </li>
    )
  }
  const { who, many } = settledSaid(said.settled[0], answers.length)
  return (
    <li ref={line} data-key={key} className="room-settled" tabIndex={-1}>
      <div className="room-settled-head">
        <MayBeOff className="room-settled-line" aria-expanded={isOpen} {...(isOpen && { 'aria-controls': id })} again onPress={() => { setOpen(!isOpen) }}>
          <Icon name="chevron" size={13} color="mut" />
          <Icon name="check" size={17} color="done" />
          <span className="room-settled-who"><strong><Words>{who}</Words></strong>, {many}</span>
          {!isOpen && <span className="room-settled-about"><Title lines={1}>{`“${beginning(said.text)}”`}</Title></span>}
        </MayBeOff>
        {isOpen && <OpenAgain sending={sending} off={off} returnTo={goesOn} onOpen={(then) => { settle(false, then) }} />}
      </div>
      <Refused what="Couldn’t reopen the conversation.">{sending?.refused}</Refused>
      {isOpen && <div id={id} className="room-settled-all"><Messages said={said} answers={answers} returnTo={goesOn} {...props} /></div>}
    </li>
  )
}

/** Nothing is on its way. */
const still: Sending = { isSaving: false, refused: undefined }

function OpenTalk({
  said,
  answers,
  sending = still,
  returnTo,
  onSettleTalk,
  ...props
}: TalkOfProps & { sending: Sending | undefined; returnTo: () => HTMLElement | null; onSettleTalk: (then: () => void) => void }) {
  const { isBusy, isOwn: isTheirs, send } = useSentOnce(sending)
  const box = useGoesAway<HTMLDivElement>(returnTo, isTheirs)
  const settle: SettleAction = { isBusy, onSettle: () => { if (!isBusy) send(onSettleTalk) } }
  return (
    <div ref={box}>
      <Messages said={said} answers={answers} settle={settle} returnTo={returnTo} {...props} />
      {said.opened_again && <Again key={said.opened_again.at} said={said} opened={said.opened_again} isBusy={isBusy} off={props.off} onSettle={settle.onSettle} />}
    </div>
  )
}

interface SettlesProps {
  sending: Sending | undefined
  off: string | undefined
  returnTo: () => HTMLElement | null
}

function OpenAgain({ sending = still, off, returnTo, onOpen }: SettlesProps & { onOpen: (then: () => void) => void }) {
  const { isBusy, isOwn: isTheirs, send } = useSentOnce(sending)
  const box = useGoesAway<HTMLSpanElement>(returnTo, isTheirs)
  return (
    <span ref={box} className="room-settled-act">
      <Button look="text" isPending={isBusy} off={off} onPress={() => { send(onOpen) }}>Reopen</Button>
    </span>
  )
}

function Again({ said, opened, isBusy, off, onSettle }: { said: SaidView; opened: NonNullable<SaidView['opened_again']>; isBusy: boolean; off: string | undefined; onSettle: () => void }) {
  const now = useNow()
  const had = opened.settled_by === 'owner' ? 'You' : opened.settled_by
  const by = opened.by === 'owner' ? 'you' : opened.by
  return (
    <div className={isOwn(said) ? 'room-again room-again-own' : 'room-again'}>
      <Note icon="undo" color="acc" right={<Button look="text" isPending={isBusy} off={off} onPress={onSettle}>Resolve</Button>}>
        <Words>{`${had} resolved this. It reopened when ${by} ${opened.by_answer ? 'answered' : 'opened it'} ${atTime(opened.at, now)}.`}</Words>
      </Note>
    </div>
  )
}

/** Something about a message, below it. */
function Note({ icon, mark, color = 'mut', right, children }: { icon?: IconName; mark?: ReactNode; color?: 'mut' | 'done' | 'acc'; right?: ReactNode; children: ReactNode }) {
  return (
    <p className="room-note">
      {icon ? <Icon name={icon} size={15} color={color} /> : mark}
      <span className="room-note-says"><span>{children}</span>{right}</span>
    </p>
  )
}

function Messages({ said, answers, settle, returnTo, ...props }: TalkOfProps & { settle?: SettleAction; returnTo?: () => HTMLElement | null }) {
  return (
    <>
      {props.divider === saidKey(said.id) && <div className="room-day room-unread"><span>Unread</span></div>}
      {said.answers && <Note icon="undo">{`Reply to ${saidKey(said.answers)}`}</Note>}
      <Message said={said} settle={settle} returnTo={returnTo} {...props} />
      {answers.length > 0 && (
        <ol className={isOwn(said) ? 'room-answers room-answers-own' : 'room-answers'}>
          {answers.map((one) => (
            <li key={saidKey(one.id)} data-key={saidKey(one.id)}>
              {props.divider === saidKey(one.id) && <div className="room-day room-unread"><span>Unread</span></div>}
              <Message said={one} isAnswer returnTo={returnTo} {...props} />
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
  if (isOwn(said)) return null
  const says = agentsReach(said, answers, (crew) => [...here.agents, ...others].find(({ id }) => id === crew)?.name, issueOf({ here }), now)
  if (says === null) return null
  return (
    <div className="room-below">
      {'answered' in says ? <Note icon="check" color="done"><Words>{says.answered}</Words></Note> : <OneReach reach={says} onCopyLine={onCopyLine} />}
    </div>
  )
}

function Message({ said, isAnswer = false, settle, returnTo, ...props }: OneProps & { said: SaidView; isAnswer?: boolean; settle?: SettleAction | undefined; returnTo?: (() => HTMLElement | null) | undefined }) {
  const { here, others, issue, fileHref, madeHref } = props
  const { by, at, text, outside, files, became } = said
  const all = [...here.agents, ...others]
  const nameOf = (one: NamedView) => all.find(({ id }) => id === one.to)?.name
  // What the core says about who is named. The words in the text can be anything.
  const names = said.names.map((one) => ('object' === typeof one.who ? nameOf(one) : nameSaid(one.who, undefined, issueOf({ here })))).filter((name) => name !== undefined)
  const own = isOwn(said)
  const parsed = own ? parseCodeQuotes(text) : { quotes: [], rest: text }
  const bodyText = parsed.rest
  const hasWords = bodyText !== '' || (parsed.quotes.length === 0 && files.length === 0)
  const words = hasWords ? <PageLinks source={said.id} text={bodyText}><Markdown text={bodyText} outside={outside} names={names} /></PageLinks> : null
  const attached = files.length > 0 && (
    <div className="room-files">
      {files.map((file) => <OneFile key={`${String(file.id)} ${String(file.version)}`} file={file} note="Open it here" href={fileHref(file)} />)}
    </div>
  )
  const made = became.map((one) => madeHref
    ? <Made key={JSON.stringify(one)} made={one} isOwn={own} issue={issue} href={madeHref(one)} />
    : 'decision' in one && <Note key={one.decision} icon="seal">
      Saved as a decision in Shared brain.{' '}
      {props.onOpenDecision && <Button look="text" label="Open decision" onPress={() => { props.onOpenDecision?.(one.decision) }}>Open</Button>}
    </Note>)
  const marks = 'comment' in said.id && props.underComment?.(said.id.comment)
  const more = <More said={said} settle={settle} returnTo={returnTo} {...props} />
  if (own) {
    const hasBubble = words !== null || parsed.quotes.length > 0
    return (
      <div className="room-own" data-actions data-message data-post={saidKey(said.id)} data-match={props.jump?.key === saidKey(said.id) || undefined}>
        <p className="room-own-when">You, <When at={at} form="time" /></p>
        <div className="room-own-line">
          {more}
          {hasBubble ? (
            <div className="room-own-ground">
              <MessageQuoteTags quotes={parsed.quotes} onOpen={props.onOpenQuote} />
              {words}
            </div>
          ) : attached}
        </div>
        {hasBubble && attached}
        {marks}
        {made}
        {said.readBy && here.agents.length > 0 && <Readers agents={here.agents} read={said.readBy} />}
        <HowFar names={said.names} crew={all} issue={issueOf({ here })} onCopyLine={props.onCopyLine} />
      </div>
    )
  }
  const agent = writerOf(said, all)
  return (
    <div className="room-said" data-actions data-message data-post={saidKey(said.id)} data-match={props.jump?.key === saidKey(said.id) || undefined}>
      <Portrait name={by} face={agent?.portrait} size={isAnswer ? 28 : 36} silent />
      <div className="room-said-all">
        <SaidHead name={by} family={agent?.family} at={at} outside={outside} />
        {words}
        {attached}
        {marks}
        {made}
        {agent && props.underAgent?.(said, agent.id)}
      </div>
      {more}
    </div>
  )
}

function Readers({ agents, read }: { agents: readonly AgentNow[]; read: Map<number, number> }) {
  const count = agents.filter(({ id }) => read.has(id)).length
  const label = `Read by ${String(count)} of ${String(agents.length)}`
  return (
    <Popup label={label} button={<Button look="quiet" size="small" icon="check" again>{label}</Button>}>
      <div className="room-readers">
        <strong>{label}</strong>
        <ul>
          {agents.map(({ id, name, portrait }) => {
            const at = read.get(id)
            return <li key={id}>
              <Portrait name={name} face={portrait} size={24} silent />
              <strong><Words>{name}</Words></strong>
              <Icon name={at === undefined ? 'away' : 'check'} size={16} color={at === undefined ? 'mut' : 'done'} />
              {at === undefined ? 'Unread' : <When at={at} form="near" />}
            </li>
          })}
        </ul>
      </div>
    </Popup>
  )
}

/** What there is to do with a message. */
function More({ here, said, settle, returnTo, toBox, toField, off, writing, remove, onTrash, onMake, onDecide, onCopyLink, onSettle }: OneProps & { said: SaidView; settle?: SettleAction | undefined; returnTo?: (() => HTMLElement | null) | undefined }) {
  const anchor = useRef<HTMLButtonElement>(null)
  const ask = useAskOpinions()
  const isWritten = writing.drafts[becomeDraft(said)] !== undefined
  const whose = isOwn(said) ? 'your message' : `${said.by}’s message`
  const back = () => returnTo?.() ?? toBox()
  const reply = () => {
    writing.write('room reply', saidKey(said.id))
    toField()?.focus()
  }
  return (
    <span className="room-more">
      <IconButton icon="undo" label={`Reply to ${whose}`} size={28} onPress={reply} />
      <Menu label="This message" width={316} returnTo={back} button={<IconButton data-action-button ref={anchor} icon="more" label={`More about ${whose}`} size={28} />}>
        <MenuItem icon="undo" onAction={reply}>Reply</MenuItem>
        {ask && <MenuItem icon="comment" off={off} onAction={() => {
          const { room } = here
          ask({ idea: said.text, project: typeof room === 'object' && 'project' in room ? room.project : null, source: { room: { room, post: said.id } } })
        }}>Ask for opinions…</MenuItem>}
        {onDecide && <MenuItem icon="seal" note={isWritten ? 'Resume draft' : undefined} off={off} onAction={() => { onDecide(said) }}>Save as a decision…</MenuItem>}
        {onMake && <MenuSection title="Create from message">
          <MenuItem icon={<StatusMark kind="todo" size={17} silent />} note="Something to do" off={off} onAction={() => { onMake('issue', said) }}>Create issue…</MenuItem>
          <MenuItem icon={<Icon name="seal" size={17} color="check" />} note={isWritten ? 'Resume draft' : 'Applies to everyone from now on'} off={off} onAction={() => { onMake('decision', said) }}>Make a decision…</MenuItem>
          <MenuItem icon={<Icon name="brain" size={17} color="mut" />} note={isWritten ? 'Resume draft' : 'Save in Shared brain'} off={off} onAction={() => { onMake('fact', said) }}>Save as fact…</MenuItem>
        </MenuSection>}
        {onMake && <MenuRule />}
        {settle && onSettle && <MenuItem icon="check" off={off} isDisabled={settle.isBusy} onAction={() => { if (!settle.isBusy) settle.onSettle() }}>Resolve</MenuItem>}
        {onCopyLink && <MenuItem icon="link" onAction={() => { onCopyLink(said.id) }}>Copy message link</MenuItem>}
        {onTrash && <MenuRule />}
        {onTrash && <MenuItem icon="trash" off={off} onAction={() => { remove({ said, anchor }) }}>Move to Trash…</MenuItem>}
      </Menu>
    </span>
  )
}

/** What a message became. */
function Made({ made, isOwn: isTheirs, issue, href }: { made: MadeOf; isOwn: boolean; issue: TalkProps['issue']; href: string }) {
  if ('issue' in made) {
    const one = issue(made.issue)
    return (
      <Note mark={<StatusMark kind={one?.status ?? 'todo'} size={15} silent />}>
        Became an issue: <TextLink look="words" href={one?.href ?? href}><Words>{one ? `${made.issue}, ${one.title}` : made.issue}</Words></TextLink>
      </Note>
    )
  }
  if ('fact' in made) return <Note icon="brain">Saved as a fact. <TextLink look="words" href={href}>Open</TextLink></Note>
  return <Note icon="seal">{isTheirs ? 'You made this a decision.' : 'This is a decision now.'} <TextLink look="words" href={href}>Open</TextLink></Note>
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
    <ul className="room-reach" aria-label="Delivery status">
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
  return <Button look="text" label={`Copy command for ${name}`} onPress={() => { onCopyLine(crew) }}>Copy command</Button>
}

// ---------- Back and forth ----------

/** Two agents went back and forth, and aren't told of each other any more. */
function Circle({ circle, toField, off, leaving, onLeave }: { circle: CircleView; toField: () => HTMLElement | null; off: string | undefined; leaving: Sending; onLeave: NonNullable<TalkProps['onLeaveCircle']> }) {
  // It goes with a word of the owner's, or with "Leave it".
  const { isBusy, isOwn: isTheirs, send } = useSentOnce(leaving)
  const box = useGoesAway<HTMLLIElement>(toField, isTheirs)
  return (
    <li ref={box} className="room-circle">
      <h2><Icon name="rooms" color="acc" /> <Words>{circleSaid(circle)}</Words></h2>
      <p><Words>{circleWhy(circle)}</Words></p>
      <div className="room-circle-acts">
        <Button look="primary" icon="comment" onPress={() => { toField()?.focus() }}>Write a message</Button>
        <Button isPending={isBusy} off={off} onPress={() => { send((then) => { onLeave(circle, then) }) }}>Dismiss</Button>
      </div>
      <Refused what="Couldn’t dismiss the notice.">{leaving.refused}</Refused>
    </li>
  )
}
