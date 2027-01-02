import { Actions } from '../../parts/actions/actions.tsx'
import { NoticeActions } from '../../parts/actions/lines.tsx'
import { useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Icon } from '../../icons/icon.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { Lasting, useClock, When, when } from '../../parts/ago.tsx'
import { AgentPortrait } from '../../parts/agent-portrait.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Title } from '../../parts/title.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { answerOnItsWay, checkOnItsWay, type UnsavedOp } from '../../parts/on-its-way.ts'
import { textOf } from '../../parts/drafts.ts'
import { answerDraft, askKey, Question, questionOf } from '../../parts/question.tsx'
import { Refused } from '../../parts/refused.tsx'
import { checkKey, OnlyYou, Verdict } from '../../parts/verdict.tsx'
import { whoName } from '../issues/words.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { Op } from '../../wire/Op.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { WaitingOnYou } from '../../wire/WaitingOnYou.ts'
import { NoFile } from '../files/no-file.tsx'
import { fileIcon } from '../files/said.tsx'
import { Opened, PaneList, Panes, Quiet, Quote, Screen, useStaysOpen, type PaneGroup, type PaneListRef } from '../panes/panes.tsx'
import { Problem } from '../panes/sending.tsx'
import type { FromStore } from '../panes/store.ts'
import { asOneLine, folderOnItsWay, lastOf } from '../said/folders.ts'
import { ASKED, FolderAsk, isAboutFolder, WhichFolder } from './folder.tsx'
import { Lost } from './lost.tsx'
import { CLOSED, countWaiting, finished, nextWaiting, noticeOf, onHold, proofKey, saidNothing, sortWaiting, waitingOrder as order, waitingSince, whoWrote, type WaitingKind, type WaitingThing } from './sort.ts'
import './waiting.css'

/** What the page has to know about an issue that it only has the ID of. */
export interface AboutIssue {
  title: string
  /** Nothing: there is no page of an issue yet. */
  href?: string | undefined
  /** Whether it is in a project. An answer is kept with the decisions of that, or else with
      those of its team. */
  hasProject: boolean
}

export interface WaitingProps extends Pick<FromStore, 'useSend' | 'useUnsaved' | 'useDrafts' | 'useAllDrafts' | 'write'> {
  /** The same count the agents get, even while the list is still coming in. */
  summary: WaitingOnYou | undefined
  /** The owner's choice of how much may wait before new work stops. */
  limit?: ReactNode
  /** Every question and notice that is open, that an agent answered for the owner, or that was
      over lately. The page sorts them itself. */
  asks: readonly AskView[]
  /** The issues that need the owner's check. */
  checks: readonly IssueView[]
  problem?: string | undefined
  /** Whether `asks` and `checks` have everything there is, of all teams. Until then nothing says
      of a question or a check that it is over: it may only not be here yet. */
  knowsAll: boolean
  /** What to show, also used for picture previews. Empty until the first whole list arrives. */
  sorted?: ReturnType<typeof sortWaiting>
  filter?: ReactNode
  filtered?: boolean
  isSnoozed?: (issue: string) => boolean
  crew: readonly CrewView[]
  teams: readonly TeamView[]
  about: (issue: string) => AboutIssue | undefined
  /** The key of what is open, such as `ask-12` or `check-TST-6`. `null`: the first one. */
  open: string | null
  onOpen: (key: string) => void
  /** What can be done about a notice, as `Button`s, and when it goes away. */
  helpWith?: (notice: AskView) => { actions?: ReactNode; note?: string } | undefined
  /** Nothing: there is no page of a file yet. */
  fileHref: (file: AttachmentView) => string | undefined
  /** The address of a file that can be shown as a picture. Nothing for any other. */
  picture?: (file: AttachmentView) => string | undefined
  player?: (file: AttachmentView, issue: IssueView) => ReactNode
  /** Behind the issue of a check: "with pull request 27, which is merged". */
  pull?: (issue: string) => string | undefined
  /** Where "Folders that name an agent" is. Without it nothing leads there. */
  foldersHref?: string | undefined
  /** Where "Go to the board" leads while nothing waits. Without it there is no such button. */
  boardHref?: string | undefined
  /** Why nothing can be changed now. What is being written can still be written. */
  off?: string | undefined
}

/** "Waiting on you": what needs an answer or a check from the owner.

    A question and a check are the same boxes as on the page of an issue, each with a sending
    of its own. What somebody writes is a draft of the issue that it is about, so it is the
    same text on both pages. Words whose question or check is over stand at the top, under
    "You were writing". */
export function Waiting(props: WaitingProps) {
  const { asks, checks, summary, problem, crew, open, onOpen, useUnsaved } = props
  const sorted = props.sorted ?? sortWaiting(asks, checks)
  const all = order.flatMap((kind) => sorted[kind])
  // What was open and isn't there any more doesn't make room for another one by itself.
  // What is closed opens only if somebody chooses it. An answer stays in sight where it was given; a
  // notice has nothing more to say.
  const isOpen = useStaysOpen(open, all.find(({ kind }) => kind !== 'over')?.key, (key) =>
    sorted.over.some((one) => one.key === key && one.kind === 'over' && (one.ask.issue !== null || isAboutFolder(one.ask))))
  const shown = all.find(({ key }) => key === isOpen)
  // The list and the count can arrive on opposite sides of a change.
  const agrees = props.knowsAll && summary?.waiting === countWaiting(asks, checks)
  const since = agrees ? waitingSince(asks, checks) : undefined
  /** The answered question that is open for another answer, by its `askKey`. */
  const [again, setAgain] = useState<string | null>(null)
  const unsaved = useUnsaved()
  // Another answer to it is on its way, so it isn't as it was: it is open again by itself, and
  // stays so if the server says no. An answer that it has already is only still on the list.
  if (shown?.kind === 'over' && askKey(shown.ask) !== again && isAnsweredAnew(shown.ask, unsaved)) setAgain(askKey(shown.ask))
  const isAgain = shown?.kind === 'over' && askKey(shown.ask) === again
  const lost = <div className="pane-lost"><Lost {...props} again={isAgain ? shown.ask.id : null} /></div>
  const list = useRef<PaneListRef>(null)
  /** What the owner has just dealt with here, and where the focus went from it. The server's yes and
      the change of the list come in either order. */
  const over = useRef<{ key: string; words: string; isTaken?: boolean; next?: string | null }>(undefined)
  /** What VoiceOver hears. */
  const [said, setSaid] = useState({ text: '', at: 0 })
  /** Goes on to the next one, once both are there. If the owner is somewhere else by then, nothing
      opens under their hands. */
  const openNext = () => {
    const { isTaken, next, words } = over.current ?? {}
    if (isTaken !== true || next === undefined) return
    over.current = undefined
    const has = document.activeElement
    const isHere = has instanceof HTMLElement && (has.dataset['key'] === next || has === document.body || has.tagName === 'MAIN')
    const thing = isHere ? now.current.find(({ key }) => key === next) : undefined
    const then = thing ? ` Next: ${lineOf(thing, crew).said}` : next === null && !props.filtered ? ' No other items need your attention.' : ''
    setSaid(({ at }) => ({ text: `${words ?? ''}${then}`, at: at + 1 }))
    if (thing) onOpen(thing.key)
  }
  /** For whoever sends something: call it once the server has it. */
  const onTaken = (key: string, words: string) => {
    over.current = { ...(over.current?.key === key && over.current), key, words, isTaken: true }
    openNext()
  }
  /** Where the focus goes when what is open goes away with the focus in it: to the next one
      that waits. If the owner has sent something, that one is opened too. If it went by itself, what
      is open says why. The last way out is the page. */
  const goOn: ReturnTo = () => {
    if (!shown) return null
    const next = nextWaiting(all, shown.key)
    over.current = { words: '', ...(over.current?.key === shown.key && over.current), key: shown.key, next: next ?? null }
    // After the focus is there.
    queueMicrotask(openNext)
    if (next === undefined) return null
    list.current?.focusOn(next)
    // The line has it by now, unless it is far down and isn't drawn yet. Then the page has
    // the focus for a moment, and the list hands it on.
    const has = document.activeElement
    return has instanceof HTMLElement && has.dataset['key'] === next ? has : null
  }

  /** Or to the line of what is open itself, if that waits again. */
  const stay: ReturnTo = () => {
    if (!shown) return null
    list.current?.focusOn(shown.key)
    const has = document.activeElement
    return has instanceof HTMLElement && has.dataset['key'] === shown.key ? has : null
  }
  /** What waits at the moment when somebody asks, which is after this was drawn. */
  const now = useRef(all)
  useLayoutEffect(() => {
    now.current = all
  })
  /** For a check: finished anew it still waits, and else the next one comes. */
  const stayOrGoOn: ReturnTo = () => (now.current.some(({ key }) => key === shown?.key) ? stay() : goOn())

  const empty = all.length === 0 && agrees
  const nothing = (
    <Empty icon="check" color="done" title="Nothing needs your attention" actions={props.boardHref !== undefined && <Button href={props.boardHref}>Go to the board</Button>}>
      Questions from agents and requests for your review appear here. Your Mac also notifies you if you’ve enabled these alerts.
    </Empty>
  )
  const pending = sorted.notice.length + sorted.question.length + sorted.check.length
  const sub = summary && props.filtered && agrees && summary.waiting > 0 && !onHold(summary)
    ? `${String(pending)} of ${String(summary.waiting)} pending`
    : summary && (onHold(summary) || summary.waiting > 0 || (agrees && !empty))
      ? <HowMany summary={summary} since={since} />
      : undefined

  const groups = order.flatMap((kind): PaneGroup[] => {
    const things = sorted[kind]
    if (things.length === 0) return []
    const waits = kind !== 'said' && kind !== 'over'
    return [{ key: kind, title: titles[kind], ...(waits && { note: things.length }), items: things.map((one) => lineOf(one, crew)) }]
  })
  return (
    <Screen title="Waiting on you" sub={sub} right={<>{props.filter}{props.limit}</>}>
      {lost}
      <p className="unseen" role="status"><span key={said.at}>{said.text}</span></p>
      <Problem>{problem}</Problem>
      {all.length === 0 && !empty && !problem && !props.off && <div aria-busy="true" />}
      {empty && props.filtered && (
        <Quiet><Empty title="No matching items">Choose All items to see the full list.</Empty></Quiet>
      )}
      {empty && !props.filtered && (
        <Quiet>{nothing}</Quiet>
      )}
      {all.length > 0 && (
        <Panes>
          <PaneList ref={list} label="Items waiting for you" groups={groups} open={shown?.key ?? null} onOpen={(key) => {
            setAgain(null)
            onOpen(key)
          }} />
          {shown ? <Shown {...props} key={shown.key} thing={shown} returnTo={goOn} onTaken={onTaken} ownLine={stay} stayOrGoOn={stayOrGoOn} isAgain={isAgain} setAgain={setAgain} />
            : props.filtered ? <Quiet><Empty title="Choose an item from the list" /></Quiet>
              : open === null && sorted.over.length === all.length ? <Quiet>{nothing}</Quiet> : <Gone />}
        </Panes>
      )}
    </Screen>
  )
}

/** Whether another answer is on its way to a question that is over. One about a folder can come
    from the page with all folders too. */
function isAnsweredAnew(ask: AskView, unsaved: readonly UnsavedOp[]): boolean {
  if (isAboutFolder(ask)) {
    const going = folderOnItsWay(unsaved, ask.folder)
    return going !== undefined && going !== ask.folder.counts
  }
  const answer = answerOnItsWay(unsaved, ask.id)?.answer ?? null
  return ask.issue !== null && answer !== null && answer !== ask.answer
}

const titles: Record<WaitingKind, string> = {
  notice: 'From Nonlinear',
  question: 'To answer',
  check: 'To check',
  said: 'Answers relayed by agents',
  over: 'Closed',
}

function HowMany({ summary, since }: { summary: WaitingOnYou; since: number | undefined }) {
  const { waiting: count, held_agents: agents, waits_for_me: limit } = summary
  const day = useClock((now) => (since === undefined ? '' : when(since, now, 'on')))
  if (onHold(summary)) {
    const held = agents === 0
      ? 'No agent is working.'
      : agents === 1 ? '1 agent is on hold.' : `${String(agents)} agents are on hold.`
    const waits = count === 1 ? '1 item waits' : `${String(count)} items wait`
    const why = limit === 0
      ? `${count === 0 ? '' : `${waits} for you. `}New work is paused.`
      : limit !== null && count < limit
        ? 'New work is paused. Snoozed items count toward the limit.'
        : `No new work while ${waits} for you.`
    return `${why} Work in progress continues. ${held}`
  }
  if (count === 0) return 'No pending items'
  if (since === undefined) return count === 1 ? '1 item' : `${String(count)} items`
  return count === 1 ? `1 item, since ${day}` : `${String(count)} items, the oldest since ${day}`
}

/** It was open, and the server doesn't have it here any more. */
function Gone() {
  return (
    <Quiet>
      <Empty title="This item no longer needs your attention.">Select another item in the sidebar.</Empty>
    </Quiet>
  )
}

// ---------- The list at the left ----------

const faceOf = (crew: readonly CrewView[], name: string | null) => crew.find((one) => one.name === name)?.portrait

function lineOf(thing: WaitingThing, crew: readonly CrewView[]) {
  const isOver = thing.kind === 'over'
  const [who, issue, what] =
    thing.kind === 'check'
      ? [finished(thing.issue).by, thing.issue.id, thing.issue.title]
      // Of a question its first paragraph: the rest is text, and stands where it is open.
      : [thing.ask.crew, thing.ask.issue, isAboutFolder(thing.ask) ? ASKED : thing.ask.issue === null ? noticeOf(thing.ask.question).what : questionOf(thing.ask.question).asked]
  const from = who ?? (issue === null ? 'Nonlinear' : 'Somebody')
  const folder = thing.kind !== 'check' && isAboutFolder(thing.ask) ? thing.ask.folder : null
  // Of an answer that was passed on without its words, the line says just that.
  const isUnsaid = thing.kind === 'said' && saidNothing(thing.ask)
  const said = isUnsaid ? 'Answer missing' : isOver || thing.kind === 'said' ? thing.ask.answer : null
  // How a notice ended was not the owner's answer, so it doesn't look like one. Neither was it if a
  // question about a folder closed because they are asked about none any more.
  const isTheirs = folder ? folder.counts !== null : issue !== null && !isUnsaid && (thing.kind === 'check' || thing.ask.withdrawn_by === undefined)
  const ended = said === null ? null : !isTheirs ? said : isOver ? `You: “${said}”` : `“${said}”`
  return {
    key: thing.key,
    actions: <Actions inside name={what} href={`/waiting?open=${encodeURIComponent(thing.key)}`}>
      {issue && <NoticeActions issue={`/issue/${issue}`} />}
    </Actions>,
    said: [from, what, ...(folder ? [asOneLine(folder.name), asOneLine(lastOf(folder.folder))] : [])].join(', '),
    content: (
      <>
        <span className={isOver ? 'waits-face waits-face-over' : 'waits-face'}>
          {issue === null ? <OurPortrait size={32} silent /> : <Portrait name={from} face={faceOf(crew, who)} size={32} silent />}
        </span>
        <span className="waits-words">
          <span className="waits-who">
            <span><Words>{issue === null ? from : `${from}, ${issue}`}</Words></span>
            <span className="waits-when"><Since thing={thing} /></span>
          </span>
          <span className={isOver ? 'waits-what waits-what-over' : 'waits-what'}><Title>{what}</Title></span>
          {folder && <WhichFolder folder={folder} />}
          {ended !== null && <span className="waits-ended"><Words>{ended}</Words></span>}
        </span>
      </>
    ),
  }
}

/** For how long it has been waiting: "8 min". From yesterday on it is the day. */
function Since({ thing }: { thing: WaitingThing }) {
  const at = thing.kind === 'check' ? finished(thing.issue).at : (thing.ask.answered_at ?? thing.ask.asked_at)
  const isToday = useClock((now) => when(at, now, 'on') === 'today')
  return isToday && thing.kind !== 'over' ? <Lasting since={at} /> : <When at={at} />
}

// ---------- What is open at the right ----------

/** Where the focus goes when what had it goes away: to the next thing that waits, or to the
    line of this one, if it waits again. */
interface Ways {
  returnTo: ReturnTo
  /** The server has what the owner sent about this one. `words` say what that was. */
  onTaken: (key: string, words: string) => void
  ownLine: ReturnTo
  /** The line of this one if it still waits, and else the next one. */
  stayOrGoOn: ReturnTo
  /** It is over, and open for another answer. */
  isAgain: boolean
  setAgain: Dispatch<SetStateAction<string | null>>
}

function Shown(props: WaitingProps & { thing: WaitingThing } & Ways) {
  const { thing } = props
  // The same one whether it is open or over: it says whether the answer came from another window.
  if (thing.kind !== 'check' && isAboutFolder(thing.ask)) return <FolderAsk {...props} ask={thing.ask} face={<OurFace />} off={props.off} />
  switch (thing.kind) {
    case 'notice': return <Notice {...props} key={askKey(thing.ask)} ask={thing.ask} />
    case 'question': return <Opened><Asking {...props} key={askKey(thing.ask)} ask={thing.ask} /></Opened>
    case 'check': return <Check {...props} issue={thing.issue} />
    case 'said': return <Said {...props} key={askKey(thing.ask)} ask={thing.ask} />
    case 'over': return <Over {...props} key={askKey(thing.ask)} ask={thing.ask} />
  }
}

function Face({ crew, name, plain }: { crew: readonly CrewView[]; name: string; plain: boolean }) {
  return (
    <span className="opened-face">
      <AgentPortrait name={name} face={faceOf(crew, name)} size={52} plain={plain} />
    </span>
  )
}

function OurFace() {
  return <span className="opened-face"><OurPortrait size={52} silent /></span>
}

function IssueLink({ id, about, more }: { id: string | null; about: WaitingProps['about']; more?: string | undefined }) {
  if (id === null) return null
  const issue = about(id)
  const words = [id, more ?? issue?.title].filter(Boolean).join(', ')
  return issue?.href !== undefined ? <TextLink href={issue.href}><Words>{words}</Words></TextLink> : <span className="opened-note"><Words>{words}</Words></span>
}

interface AskingProps extends Pick<WaitingProps, 'crew' | 'about' | 'off' | 'useSend' | 'useUnsaved' | 'useDrafts'> {
  ask: AskView
  /** The answer that it has, if it is answered again. */
  was?: string | null
  hideWho?: boolean
  returnTo?: ReturnTo
  onTaken?: Ways['onTaken']
  /** It is over already, and open for another answer. Then this is called in place of `onTaken`. */
  onChanged?: () => void
}

const ANSWERED = 'Answer sent.'

/** On the page of an issue: its answers can be changed for as long as the issue is there. */
export function ChangeAnswer({ isAgain, setAgain, ...props }: AskingProps & { isAgain: boolean; setAgain: (on: boolean) => void }) {
  const { ask, off, useUnsaved, useDrafts } = props
  const isGoing = answerOnItsWay(useUnsaved(), ask.id) !== undefined
  const begun = textOf(useDrafts(ask.issue ?? `ask-${String(ask.id)}`), answerDraft(ask.id)) !== ''
  const close = () => { setAgain(false) }
  return (
    <>
      <div className="opened-acts">
        <Button look="quiet" size="small" isDisabled={isAgain && isGoing} off={off} onPress={() => { setAgain(!isAgain) }}>
          {isAgain ? 'Cancel' : begun ? 'Resume draft' : ask.withdrawn_by === undefined ? 'Change answer' : 'Answer anyway'}
        </Button>
      </div>
      {isAgain && <Asking {...props} hideWho was={ask.withdrawn_by === undefined ? ask.answer : null} onChanged={close} />}
    </>
  )
}

/** One question with its own sending, so that the server's no to it never stands at another
    one. Where it is used it has `key={askKey(ask)}`. */
export function Asking({ ask, was = null, hideWho = false, returnTo, onTaken, onChanged, crew, about, off, useSend, useUnsaved, useDrafts }: AskingProps) {
  const sending = useSend()
  const onItsWay = answerOnItsWay(useUnsaved(), ask.id)
  // One of Nonlinear's own notices is about no issue: its drafts go under the question itself.
  const writing = useDrafts(ask.issue ?? `ask-${String(ask.id)}`)
  const who = ask.crew ?? 'An agent'
  return (
    <Question
      ask={ask}
      was={was}
      hideWho={hideWho}
      writing={writing}
      sending={sending}
      onItsWay={onItsWay}
      off={off}
      face={<AgentPortrait name={who} face={faceOf(crew, who)} size={40} plain={ask.crew === null} />}
      about={<IssueLink id={ask.issue} about={about} />}
      kept={ask.issue !== null && about(ask.issue)?.hasProject === false ? 'team' : 'project'}
      {...(returnTo && { returnTo })}
      onNotNeeded={ask.issue === null || ask.crew === null || ask.answered_at !== null ? undefined : (then) =>
        sending.send({ ask_not_needed: { ask: ask.id } }, () => {
          then()
          onTaken?.(`ask-${String(ask.id)}`, 'The question is closed.')
        })}
      onAnswer={(answer, then) =>
        sending.send({ owner: { answer: { ask: ask.id, answer } } }, () => {
          then()
          if (onChanged) onChanged()
          else onTaken?.(`ask-${String(ask.id)}`, ANSWERED)
        })
      }
    />
  )
}

/** One check with its own sending. Where it is used it has `key={checkKey(issue.id, at)}`. */
function Checking({ issue, at, teams, off, returnTo, onTaken, useSend, useUnsaved, useDrafts }: WaitingProps & { issue: IssueView; at: number } & Pick<Ways, 'returnTo' | 'onTaken'>) {
  const sending = useSend()
  const onItsWay = checkOnItsWay(useUnsaved(), issue.id)
  const writing = useDrafts(issue.id)
  const nameOf = (kind: string) => teams.find(({ prefix }) => prefix === issue.team)?.statuses.find((one) => one.kind === kind && !one.hidden)?.name
  return (
    <Verdict
      issue={issue}
      finishedAt={at}
      writing={writing}
      sending={sending}
      onItsWay={onItsWay}
      off={off}
      names={{ todo: nameOf('todo'), done: nameOf('done') }}
      returnTo={returnTo}
      onAccept={(text, then) =>
        sending.send({ check: { id: issue.id, pass: true, text } }, () => {
          then()
          onTaken(`check-${issue.id}`, 'You accepted it.')
        })
      }
      onSendBack={(text, then) =>
        sending.send({ check: { id: issue.id, pass: false, text } }, () => {
          then()
          onTaken(`check-${issue.id}`, 'You sent it back.')
        })
      }
    />
  )
}

function Check(props: WaitingProps & { issue: IssueView } & Ways) {
  const { issue, crew, pull, fileHref, picture } = props
  const { by, said, finishedAt: at, outside } = finished(issue)
  const who = by ?? 'Somebody'
  const more = pull?.(issue.id)
  const wrote = whoWrote(issue)
  const files = new Map(issue.done_means.flatMap(({ attachment }) => (attachment ? [[proofKey(attachment), attachment] as const] : [])))
  return (
    <Opened
      face={<Face crew={crew} name={who} plain={by === null || outside} />}
      who={<Words>{`${who} finished this`}</Words>}
      about={<IssueLink id={issue.id} about={props.about} more={more ?? 'open the whole issue'} />}
      foot={<Checking {...props} key={checkKey(issue.id, at)} at={at} returnTo={props.stayOrGoOn} />}
    >
      <div className="opened-main">
        <h2><Words>{issue.title}</Words></h2>
        {issue.outside && <FromOutside />}
        <OnlyYou issue={issue} />
        {said && <Quote text={said} outside={outside} />}
      </div>
      {issue.done_means.length > 0 && (
        <section className="means">
          <h3>Done means</h3>
          {wrote.all !== undefined && (
            <p className="means-by"><Words>{`${wrote.all} wrote ${issue.done_means.length === 1 ? 'this line' : 'these lines'}.`}</Words></p>
          )}
          <ul>
            {issue.done_means.map((line) => <MeansLine key={line.id} line={line} writtenBy={wrote.of(line)} fileHref={fileHref} />)}
          </ul>
        </section>
      )}
      {files.size > 0 && (
        <ul className="proofs" aria-label="Proof files">
          {[...files].map(([key, file]) => (
            <li key={key}><Proof file={file} href={fileHref(file)} picture={picture?.(file)} player={props.player?.(file, issue)} /></li>
          ))}
        </ul>
      )}
    </Opened>
  )
}

function MeansLine({ line, writtenBy, fileHref }: { line: DoneMeans; writtenBy: string | undefined; fileHref: WaitingProps['fileHref'] }) {
  const { text, met_at: at, by, proof, attachment, gone_file: gone } = line
  return (
    <li>
      <StatusMark kind={at === null ? 'todo' : 'done'} name={at === null ? 'Not marked as met yet' : 'Marked as met'} size={20} />
      <div>
        <strong><Words>{text}</Words></strong>
        {writtenBy !== undefined && <p className="means-by"><Words>{`Written by ${writtenBy}`}</Words></p>}
        <div className="means-shown">
          {at === null ? 'Not marked as met yet' : (
            <>
              {proof || attachment || gone ? 'Demonstrated' : 'Marked as met without proof'}{by && <> by <Words>{by}</Words></>}, <When at={at} form="on" />
              {attachment && <>, with <Linked href={fileHref(attachment)}>{attachment.name}</Linked></>}
              {gone && <>, with <NoFile file={gone} /></>}
              {proof && <>: “<Words>{proof}</Words>”</>}
            </>
          )}
        </div>
      </div>
    </li>
  )
}

/** A link, or only the words if there is nothing to lead to. */
function Linked({ href, children }: { href: string | undefined; children: string }) {
  return href === undefined ? <Words>{children}</Words> : <TextLink href={href}><Words>{children}</Words></TextLink>
}

/** A file that shows that something works, with a small picture of it if it is one. */
function Proof({ file, href, picture, player }: { file: AttachmentView; href: string | undefined; picture: string | undefined; player: ReactNode }) {
  const [failed, setFailed] = useState<string>()
  const src = picture !== undefined && failed !== picture ? picture : undefined
  return (
    <div className="proof">
      <div className="proof-picture">
        {player ?? (src === undefined ? (
          <Icon name={fileIcon(file.name)} size={34} color="mut" />
        ) : (
          <img
            src={src}
            alt=""
            onError={() => {
              setFailed(picture)
            }}
          />
        ))}
      </div>
      <div className="proof-name">
        <Icon name={fileIcon(file.name)} size={18} color="acc" />
        <Linked href={href}>{file.name}</Linked>
      </div>
    </div>
  )
}

/** An agent says that the owner answered in chat. It needs no answer. */
export function Said(props: AskingProps & Pick<Ways, 'ownLine' | 'returnTo'> & { inline?: boolean }) {
  const { ask, crew, about, off, returnTo, onTaken, ownLine, useSend, useUnsaved } = props
  const sending = useSend()
  const onItsWay = answerOnItsWay(useUnsaved(), ask.id)
  const isGoing = sending.isSaving || onItsWay !== undefined
  // The server has it, and the page doesn't show so yet. Until then nothing is pressed twice.
  const [isTaken, setTaken] = useState(false)
  const isBusy = isGoing || isTaken
  /** The one of the two buttons that was pressed is at work, and the other one is off. */
  const isOther = (isNo: boolean) => onItsWay !== undefined && (onItsWay.answer === null) !== isNo
  const who = ask.reported_by ?? 'An agent'
  const { asked, more } = questionOf(ask.question)
  // Its buttons go when the server has the answer. With a yes it is over, and the next thing
  // that waits has the focus. With a no it waits again, and its own line has it.
  const sentIt = useSentIt(isGoing)
  const isNo = useRef(onItsWay?.answer === null)
  const acts = useGoesAway<HTMLDivElement>(() => (isNo.current ? ownLine() : returnTo()), sentIt.isOwn)
  const send = (op: Op, no: boolean) => {
    isNo.current = no
    sentIt.sent()
    sending.send(op, () => {
      sentIt.taken()
      setTaken(true)
      if (!no) onTaken?.(`ask-${String(ask.id)}`, ANSWERED)
    })
  }
  const reject = (words: string) => (
    <Button
      icon="undo"
      isDisabled={isOther(true)}
      isPending={isBusy && !isOther(true)}
      off={off}
      onPress={() => {
        send({ owner: { reject_report: { ask: ask.id } } }, true)
      }}
    >
      {words}
    </Button>
  )
  const actions = saidNothing(ask) ? <>
    <Asking {...props} ask={ask} hideWho />
    <div ref={acts} className="opened-acts">{reject('I didn’t answer this')}</div>
    <Refused>{sending.refused}</Refused>
  </> : <>
      <div ref={acts} className="opened-acts">
        <Button
          icon="check"
          isDisabled={isOther(false)}
          isPending={isBusy && !isOther(false)}
          off={off}
          onPress={() => {
            // The same words, now from the owner.
            send({ owner: { answer: { ask: ask.id, answer: ask.answer ?? '' } } }, false)
          }}
        >
          Yes, I said that
        </Button>
        {reject('That’s not what I said')}
      </div>
      <Refused>{sending.refused}</Refused>
  </>
  if (props.inline) return <><p className="issue-note">You haven’t confirmed this answer yet.</p>{actions}</>
  if (saidNothing(ask)) {
    // Only that there was an answer, and not what it was. The words that the server has for
    // that are its own, so there is nothing here to say yes to: the owner says it themselves.
    return (
      <Opened
        face={<Face crew={crew} name={who} plain={ask.reported_by === null} />}
        who={<Words>{`${who} says you answered in chat but didn’t include your answer.`}</Words>}
        about={<IssueLink id={ask.issue} about={about} />}
      >
        {actions}
        <p className="opened-note">
          <Words>{`Enter your chat reply to save it as your answer. If you didn’t answer, Nonlinear reopens the question and notifies ${who}.`}</Words>
        </p>
      </Opened>
    )
  }
  return (
    <Opened
      face={<Face crew={crew} name={who} plain={ask.reported_by === null} />}
      who={<Words>{`${who} passed on an answer of yours`}</Words>}
      about={<IssueLink id={ask.issue} about={about} />}
    >
      <div className="opened-main">
        <h2><Words>{asked}</Words></h2>
        {more && <Markdown text={more} />}
        {ask.reason && <Quote text={ask.reason} />}
      </div>
      <div className="passed-on">
        <p className="opened-note">
          <Words>{`Your chat reply, according to ${who}`}</Words>
          {ask.answered_at !== null && <>, <When at={ask.answered_at} form="at" /></>}
        </p>
        <div className="passed-on-words"><Quote text={ask.answer ?? ''} /></div>
      </div>
      {actions}
      <p className="opened-note">
        <Words>{`No action needed. ${who} will use this answer. If you dispute it, Nonlinear reopens the question and notifies ${who}.`}</Words>
      </p>
    </Opened>
  )
}

function Notice({ ask, helpWith, off, returnTo, onTaken, useSend, useUnsaved }: WaitingProps & { ask: AskView } & Ways) {
  const { what, advice } = noticeOf(ask.question)
  const help = helpWith?.(ask)
  const sending = useSend()
  const onItsWay = answerOnItsWay(useUnsaved(), ask.id)
  const isGoing = sending.isSaving || onItsWay !== undefined
  const [isTaken, setTaken] = useState(false)
  // Its buttons go when it is closed. The next thing that waits has the focus then.
  const sentIt = useSentIt(isGoing)
  const acts = useGoesAway<HTMLDivElement>(returnTo, sentIt.isOwn)
  return (
    <Opened face={<OurFace />} who="Problem with Nonlinear">
      <div className="opened-main">
        <h2><Words>{what}</Words></h2>
        {advice && <div className="advice"><Markdown text={advice} /></div>}
      </div>
      <div ref={acts} className="opened-acts">
        {help?.actions}
        <Button
          look="quiet"
          isPending={isGoing || isTaken}
          off={off}
          onPress={() => {
            sentIt.sent()
            // The owner's answer to a notice of Nonlinear's own closes it. The server keeps no
            // decision for it: a notice is about no issue.
            sending.send({ owner: { answer: { ask: ask.id, answer: CLOSED } } }, () => {
              sentIt.taken()
              setTaken(true)
              onTaken(`ask-${String(ask.id)}`, 'It is closed.')
            })
          }}
        >
          Close for now
        </Button>
      </div>
      <Refused>{sending.refused}</Refused>
      {help?.note && <p className="opened-note"><Words>{help.note}</Words></p>}
    </Opened>
  )
}

/** It doesn't wait any more: how it ended. An answer of the owner's own can be given again:
    the server takes another one at any time, and tells the agent anew. */
function Over(props: WaitingProps & { ask: AskView } & Ways) {
  const { ask, crew, about, isAgain, setAgain, useUnsaved } = props
  const isGoing = answerOnItsWay(useUnsaved(), ask.id) !== undefined
  const isNotice = ask.issue === null
  const who = ask.crew ?? 'An agent'
  const { what } = noticeOf(ask.question)
  const { asked, more } = questionOf(ask.question)
  return (
    <Opened
      {...(!isAgain && {
        face: isNotice ? <OurFace /> : <Face crew={crew} name={who} plain={ask.crew === null} />,
        who: isNotice ? 'Nonlinear had trouble' : <Words>{`${who} asked this`}</Words>,
        about: <IssueLink id={ask.issue} about={about} />,
      })}
    >
      {!isAgain && (
        <>
          <div className="opened-main">
            <h2><Words>{isNotice ? what : asked}</Words></h2>
            {!isNotice && more && <Markdown text={more} />}
            {isNotice && ask.answer && <div className="advice"><Words>{ask.answer}</Words></div>}
          </div>
          {!isNotice && (
            <div className="passed-on">
              <p className="opened-note">
                {ask.withdrawn_by === undefined ? 'You answered' : <Words>{`${whoName(ask.withdrawn_by)} closed the question because it was no longer needed`}</Words>}
                {ask.answered_at !== null && <> <When at={ask.answered_at} form="at" /></>}
              </p>
              {ask.withdrawn_by === undefined && <div className="passed-on-words"><Quote text={ask.answer ?? ''} /></div>}
            </div>
          )}
        </>
      )}
      {!isNotice && (
        <div className="opened-acts">
          {/* One button that changes its words: two that take each other's place would lose the
              focus. The box opens below it, so that Tab leads into it. */}
          <Button
            look="quiet"
            // It doesn't stay as it is while another answer is on its way.
            isDisabled={isAgain && isGoing}
            off={props.off}
            onPress={() => {
              setAgain(isAgain ? null : askKey(ask))
            }}
          >
            {isAgain ? 'Cancel' : ask.withdrawn_by === undefined ? 'Change answer' : 'Answer anyway'}
          </Button>
        </div>
      )}
      {/* Giving the same answer succeeds without changing the timestamp or remounting the question. */}
      {isAgain && <Asking {...props} returnTo={props.ownLine} was={ask.withdrawn_by === undefined ? ask.answer : null} onChanged={() => {
        setAgain((current) => current === askKey(ask) ? null : current)
      }} />}
    </Opened>
  )
}
