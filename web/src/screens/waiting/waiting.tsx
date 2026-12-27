import { useEffect, useRef, useState, type ReactNode } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Icon } from '../../icons/icon.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { Lasting, useClock, When, when } from '../../parts/ago.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { restKeys } from '../../parts/hanging.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { Opened, PaneList, Panes, Quiet, Quote, Screen, useStaysOpen, type PaneGroup, type PaneListRef } from '../panes/panes.tsx'
import { Problem, useSending, type Drafts } from '../panes/sending.tsx'
import {
  choiceOf, countWaiting, finished, isPick, noticeOf, sortWaiting, waitingSince, type WaitingKind, type WaitingThing,
} from './sort.ts'
import './waiting.css'

/** What the page has to know about an issue that it only has the ID of. */
export interface AboutIssue {
  title: string
  href: string
  /** Whether it is in a project. An answer is kept with the decisions of that, or else with
      those of its team. */
  hasProject: boolean
}

export interface WaitingProps extends Drafts {
  /** Every question and notice that is open, that an agent answered for the owner, or that was
      over lately. The page sorts them itself. */
  asks: readonly AskView[]
  /** The issues that need the owner's check. */
  checks: readonly IssueView[]
  crew: readonly CrewView[]
  teams: readonly TeamView[]
  about: (issue: string) => AboutIssue | undefined
  /** The key of what is open, such as `ask-12` or `check-TST-6`. `null`: the first one. */
  open: string | null
  onOpen: (key: string) => void
  /** Each of these is done when the server has taken it. If it fails, its message is shown and
      nothing that was written is lost. */
  onAnswer: (ask: number, answer: string) => Promise<void>
  /** "That's not what I said." */
  onReject: (ask: number) => Promise<void>
  onCheck: (issue: string, pass: boolean, text: string) => Promise<void>
  onCloseNotice: (ask: number) => Promise<void>
  /** What can be done about a notice, as `Button`s, and when it goes away. */
  helpWith?: (notice: AskView) => { actions?: ReactNode; note?: string } | undefined
  fileHref: (file: AttachmentView) => string
  /** The address of a file that can be shown as a picture. Nothing for any other. */
  picture?: (file: AttachmentView) => string | undefined
  /** Behind the issue of a check: "with pull request 27, which is merged". */
  pull?: (issue: string) => string | undefined
  /** Where "Go to the board" leads while nothing waits. */
  boardHref: string
  /** Why nothing can be changed now. What is being written can still be written. */
  off?: string | undefined
}

/** "Waiting on you": what needs an answer or a check from the owner. */
export function Waiting(props: WaitingProps) {
  const { asks, checks, crew, open, onOpen } = props
  const list = useRef<PaneListRef>(null)
  // Here and not in what is open: something can be on its way while another thing is looked at.
  const sending = useSending()
  const sorted = sortWaiting(asks, checks)
  const all = order.flatMap((kind) => sorted[kind])
  // What was open and isn't there any more doesn't make room for another one by itself.
  const isOpen = useStaysOpen(open, all[0]?.key)
  const shown = all.find(({ key }) => key === isOpen)
  const count = countWaiting(asks, checks)
  const since = waitingSince(asks, checks)

  // An answer takes the field away in which it was written. The list has the focus then, and
  // the arrow keys lead on to the next one.
  const what = shown && `${shown.kind} ${shown.key}`
  const before = useRef(what)
  useEffect(() => {
    const isAnother = before.current !== what
    before.current = what
    if (!isAnother || document.activeElement !== document.body) return
    restKeys()
    list.current?.focus()
  }, [what])

  if (all.length === 0) {
    return (
      <Screen title="Waiting on you">
        <Quiet>
          <Empty
            icon="check"
            title="Nothing waits for you"
            actions={<Button href={props.boardHref}>Go to the board</Button>}
          >
            When an agent has a question, or something needs your check, it stands here, and your Mac tells you.
          </Empty>
        </Quiet>
      </Screen>
    )
  }

  const groups = order.flatMap((kind): PaneGroup[] => {
    const things = sorted[kind]
    if (things.length === 0) return []
    const waits = kind !== 'said' && kind !== 'over'
    return [{ key: kind, title: titles[kind], ...(waits && { note: things.length }), items: things.map((one) => lineOf(one, crew)) }]
  })
  return (
    <Screen title="Waiting on you" sub={<HowMany count={count} since={since} />}>
      <Panes>
        <PaneList ref={list} label="What waits for you" groups={groups} open={shown?.key ?? null} onOpen={onOpen} />
        {shown ? <Shown {...props} {...sending} key={shown.key} thing={shown} /> : <Gone />}
      </Panes>
    </Screen>
  )
}

const order: readonly WaitingKind[] = ['notice', 'question', 'check', 'said', 'over']
const titles: Record<WaitingKind, string> = {
  notice: 'From Nonlinear',
  question: 'To answer',
  check: 'To check',
  said: 'Passed on for you',
  over: 'Over',
}

function HowMany({ count, since }: { count: number; since: number | undefined }) {
  const day = useClock((now) => (since === undefined ? '' : when(since, now, 'on')))
  if (count === 0) return 'Nothing needs you now'
  return count === 1 ? `1 thing, since ${day}` : `${String(count)} things, the oldest since ${day}`
}

/** It was open, and the server doesn't have it here any more. */
function Gone() {
  return (
    <Quiet>
      <Empty title="This doesn’t wait for you any more.">Choose something else at the left.</Empty>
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
      : [thing.ask.crew, thing.ask.issue, thing.ask.issue === null ? noticeOf(thing.ask.question).what : thing.ask.question]
  const from = who ?? (issue === null ? 'Nonlinear' : 'Somebody')
  const said = isOver || thing.kind === 'said' ? thing.ask.answer : null
  // How a notice ended was not the owner's answer, so it doesn't look like one.
  const ended = said === null ? null : issue === null ? said : isOver ? `You: “${said}”` : `“${said}”`
  return {
    key: thing.key,
    said: `${from}, ${what}`,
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
          <span className={isOver ? 'waits-what waits-what-over' : 'waits-what'}><Words>{what}</Words></span>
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

type Way = ReturnType<typeof useSending>

function Shown(props: WaitingProps & Way & { thing: WaitingThing }) {
  const { thing } = props
  switch (thing.kind) {
    case 'notice': return <Notice {...props} ask={thing.ask} />
    case 'question': return <Question {...props} ask={thing.ask} />
    case 'check': return <Check {...props} issue={thing.issue} />
    case 'said': return <Said {...props} ask={thing.ask} />
    case 'over': return <Over {...props} ask={thing.ask} />
  }
}

function Face({ crew, name }: { crew: readonly CrewView[]; name: string }) {
  return (
    <span className="opened-face">
      <Portrait name={name} face={faceOf(crew, name)} size={52} silent />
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
  return issue ? <TextLink href={issue.href}><Words>{words}</Words></TextLink> : <span className="opened-note"><Words>{words}</Words></span>
}

function Question({ ask, crew, about, drafts, onDraft, onAnswer, off, send, stateOf }: WaitingProps & Way & { ask: AskView }) {
  const who = ask.crew ?? 'An agent'
  const key = `ask-${String(ask.id)}`
  const draft = drafts[key] ?? ''
  const { isSending, problem } = stateOf(key)
  const mayAnswer = draft.trim() !== '' && !isSending
  const own = () => {
    if (!mayAnswer || off !== undefined) return
    send(key, () => onAnswer(ask.id, draft.trim()), () => {
      onDraft(key, null)
    })
  }
  const kept = ask.issue !== null && about(ask.issue)?.hasProject === false ? 'team' : 'project'
  return (
    <Opened
      face={<Face crew={crew} name={who} />}
      who={<Words>{`${who} is asking`}</Words>}
      about={<IssueLink id={ask.issue} about={about} />}
    >
      <div className="opened-main">
        <h2><Words>{ask.question}</Words></h2>
        {ask.reason && <Quote text={ask.reason} />}
      </div>
      <div className="ways">
        {ask.reopened_at !== null && (
          <p className="opened-note">You said that the answer which was passed on isn’t yours. So the question is open again.</p>
        )}
        {ask.choices.map((choice) => {
          const { answer, explained } = choiceOf(choice)
          const isBest = isPick(choice, ask.pick)
          return (
            <MayBeOff
              key={answer}
              className={isBest ? 'way way-best' : 'way'}
              off={off}
              isPending={isSending}
              onPress={() => {
                // What was written meanwhile isn't sent, and stays.
                send(key, () => onAnswer(ask.id, answer))
              }}
            >
              <span className="way-answer">
                <span><Words>{answer}</Words></span>
                {isBest && <span className="way-pick"><Words>{`${who}’s pick`}</Words></span>}
              </span>
              {explained && <span className="way-why"><Words>{explained}</Words></span>}
            </MayBeOff>
          )
        })}
        {ask.choices.length === 0 && ask.pick !== null && (
          <p className="opened-note"><Words>{`${who} would choose: ${ask.pick}`}</Words></p>
        )}
        <Field
          label={ask.choices.length > 0 ? 'Or say it your way' : 'Your answer'}
          hideLabel
          placeholder={ask.choices.length > 0 ? 'Or say it your way' : 'Your answer'}
          lines={1}
          value={draft}
          isReadOnly={isSending}
          onChange={(text) => {
            onDraft(key, text)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.metaKey) own()
            else event.continuePropagation()
          }}
          end={
            <Button icon="send" size="medium" isDisabled={draft.trim() === ''} isPending={isSending} off={off} onPress={own}>
              Answer
            </Button>
          }
        />
        <Problem kept={draft !== ''}>{problem}</Problem>
      </div>
      <div className="opened-note">
        <p>
          <Words>{`${who} hears it at its next step. Your answer is also kept with the decisions of this ${kept}, where every agent can find it. It can’t be undone, because ${who} goes on from there.`}</Words>
        </p>
        {ask.meanwhile && <p><Words>{`What happens meanwhile: “${ask.meanwhile}”`}</Words></p>}
      </div>
    </Opened>
  )
}

function Check(props: WaitingProps & Way & { issue: IssueView }) {
  const { issue, crew, pull, fileHref, picture } = props
  const { by, said, outside } = finished(issue)
  const who = by ?? 'Somebody'
  const more = pull?.(issue.id)
  const files = new Map(issue.done_means.flatMap(({ attachment }) => (attachment ? [[attachment.id, attachment] as const] : [])))
  return (
    <Opened
      face={<Face crew={crew} name={who} />}
      who={<Words>{`${who} finished this`}</Words>}
      about={<IssueLink id={issue.id} about={props.about} more={more ?? 'open the whole issue'} />}
      foot={<Verdict {...props} />}
    >
      <div className="opened-main">
        <h2><Words>{issue.title}</Words></h2>
        {issue.owner_accepts && (
          <p className="only-you">
            <Icon name="seal" size={17} />
            {issue.own_proof_level === 'owner' ? 'Only you can accept it: that was chosen for this issue' : 'Only you can accept it: the rules of its team say so'}
          </p>
        )}
        {said && <Quote text={said} outside={outside} />}
      </div>
      {issue.done_means.length > 0 && (
        <section className="means">
          <h3>Done means</h3>
          <ul>
            {issue.done_means.map((line) => <MeansLine key={line.id} line={line} fileHref={fileHref} />)}
          </ul>
        </section>
      )}
      {files.size > 0 && (
        <ul className="proofs" aria-label="Files that show it">
          {[...files.values()].map((file) => (
            <li key={file.id}><Proof file={file} href={fileHref(file)} picture={picture?.(file)} /></li>
          ))}
        </ul>
      )}
    </Opened>
  )
}

function MeansLine({ line, fileHref }: { line: DoneMeans; fileHref: WaitingProps['fileHref'] }) {
  const { text, met_at: at, by, proof, attachment } = line
  return (
    <li>
      <StatusMark kind={at === null ? 'todo' : 'done'} name={at === null ? 'Not shown yet' : 'Shown'} size={20} />
      <div>
        <strong><Words>{text}</Words></strong>
        <div className="means-shown">
          {at === null ? 'Nobody has shown this yet' : (
            <>
              Shown{by && <> by <Words>{by}</Words></>}, <When at={at} form="on" />
              {attachment && <>, with <TextLink href={fileHref(attachment)}><Words>{attachment.name}</Words></TextLink></>}
              {proof && <>: “<Words>{proof}</Words>”</>}
            </>
          )}
        </div>
      </div>
    </li>
  )
}

/** What kind of file it is, by its name. */
function iconOf(name: string) {
  if (/\.(?:mov|mp4|m4v|webm)$/i.test(name)) return 'film'
  return /\.(?:png|jpe?g|gif|webp|heic|avif)$/i.test(name) ? 'proof' : 'file'
}

/** A file that shows that something works, with a small picture of it if it is one. */
function Proof({ file, href, picture }: { file: AttachmentView; href: string; picture: string | undefined }) {
  return (
    <div className="proof">
      <div className="proof-picture">
        {picture === undefined ? <Icon name={iconOf(file.name)} size={34} color="mut" /> : <img src={picture} alt="" />}
      </div>
      <div className="proof-name">
        <Icon name={iconOf(file.name)} size={18} color="acc" />
        <TextLink href={href}><Words>{file.name}</Words></TextLink>
      </div>
    </div>
  )
}

/** Accept it, or send it back with what is missing. */
function Verdict({ issue, teams, drafts, onDraft, onCheck, off, send, stateOf }: WaitingProps & Way & { issue: IssueView }) {
  const [seenKey, backKey] = [`check-${issue.id}`, `back-${issue.id}`]
  const [seen, missing] = [drafts[seenKey] ?? '', drafts[backKey] ?? '']
  const [isBack, setBack] = useState(missing !== '')
  // Not when the page opens: then the list has the focus.
  const [pressed, setPressed] = useState<'back' | 'cancel' | null>(null)
  const { isSending, problem } = stateOf(seenKey)
  const nameOf = (kind: string, usual: string) =>
    teams.find(({ prefix }) => prefix === issue.team)?.statuses.find((one) => one.kind === kind && !one.hidden)?.name ?? usual

  const accept = () => {
    if (off !== undefined) return
    send(seenKey, () => onCheck(issue.id, true, seen.trim() || 'Accepted.'), () => {
      onDraft(seenKey, null)
    })
  }
  const sendBack = () => {
    if (off !== undefined || missing.trim() === '') return
    send(seenKey, () => onCheck(issue.id, false, missing.trim()), () => {
      onDraft(backKey, null)
    })
  }
  const cancel = () => {
    setPressed('cancel')
    setBack(false)
  }

  if (isBack) {
    return (
      <div className="verdict-back">
        <Field
          label="What is missing?"
          lines={2}
          autoFocus={pressed === 'back'}
          value={missing}
          isReadOnly={isSending}
          onChange={(text) => {
            onDraft(backKey, text)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && event.metaKey) sendBack()
            else if (event.key === 'Escape') cancel()
            else event.continuePropagation()
          }}
        />
        <Problem kept>{problem}</Problem>
        <div className="verdict-acts">
          <p className="opened-note">
            <Words>{`It goes back to ${nameOf('todo', 'To do')} with these words, for whoever takes it next.`}</Words>
          </p>
          <Button onPress={cancel}>Cancel</Button>
          <Button look="primary" isDisabled={missing.trim() === ''} isPending={isSending} off={off} onPress={sendBack}>
            Send it back
          </Button>
        </div>
      </div>
    )
  }
  const open = issue.done_means.filter(({ met_at }) => met_at === null).length
  return (
    <div className="verdict">
      <div className="verdict-acts">
        <Field
          label="What you saw"
          hideLabel
          placeholder="What you saw"
          look="medium"
          value={seen}
          isReadOnly={isSending}
          onChange={(text) => {
            onDraft(seenKey, text)
          }}
        />
        <Button
          icon="undo"
          size="tall"
          autoFocus={pressed === 'cancel'}
          isDisabled={isSending}
          onPress={() => {
            // What is written already may be just what is missing.
            if (missing === '' && seen !== '') {
              onDraft(backKey, seen)
              onDraft(seenKey, null)
            }
            setPressed('back')
            setBack(true)
          }}
        >
          Send back…
        </Button>
        <Button look="primary" size="tall" icon="check" isPending={isSending} off={off} onPress={accept}>
          Accept
        </Button>
      </div>
      <Problem kept={seen !== ''}>{problem}</Problem>
      <p className="opened-note">
        <Words>
          {`Accept puts it in ${nameOf('done', 'Done')}, with or without words from you.${open === 0 ? '' : open === 1 ? ' It also ticks the line that nobody has shown yet.' : ` It also ticks the ${String(open)} lines that nobody has shown yet.`}`}
        </Words>
      </p>
    </div>
  )
}

function Said({ ask, crew, about, drafts, onAnswer, onReject, off, send, stateOf }: WaitingProps & Way & { ask: AskView }) {
  const who = ask.reported_by ?? 'An agent'
  const key = `ask-${String(ask.id)}`
  const { isSending, problem } = stateOf(key)
  const draft = drafts[key] ?? ''
  return (
    <Opened
      face={<Face crew={crew} name={who} />}
      who={<Words>{`${who} passed on an answer of yours`}</Words>}
      about={<IssueLink id={ask.issue} about={about} />}
    >
      <div className="opened-main">
        <h2><Words>{ask.question}</Words></h2>
        {ask.reason && <Quote text={ask.reason} />}
      </div>
      <div className="passed-on">
        <p className="opened-note">
          <Words>{`What you answered in chat, as ${who} tells it`}</Words>
          {ask.answered_at !== null && <>, <When at={ask.answered_at} form="at" /></>}
        </p>
        <div className="passed-on-words"><Quote text={ask.answer ?? ''} /></div>
      </div>
      <div className="opened-acts">
        <Button
          icon="check"
          isPending={isSending}
          off={off}
          onPress={() => {
            // The same words, now from the owner.
            send(key, () => onAnswer(ask.id, ask.answer ?? ''))
          }}
        >
          Yes, I said that
        </Button>
        <Button
          icon="undo"
          isPending={isSending}
          off={off}
          onPress={() => {
            send(key, () => onReject(ask.id))
          }}
        >
          That’s not what I said
        </Button>
      </div>
      <Problem>{problem}</Problem>
      <p className="opened-note">
        <Words>{`You don’t have to do anything: ${who} goes on with this answer. If it isn’t what you said, the question is open again, and ${who} is told.`}</Words>
      </p>
      <NotSent text={draft}>If you say that it isn’t what you said, you can go on writing.</NotSent>
    </Opened>
  )
}

/** What somebody was writing when the question went away. It wasn't sent, and it isn't lost. */
function NotSent({ text, children }: { text: string; children?: ReactNode }) {
  if (text.trim() === '') return null
  return (
    <section className="not-sent" aria-label="Not sent">
      <p className="opened-note">You were writing this. It wasn’t sent. {children}</p>
      <Markdown text={text} />
    </section>
  )
}

function Notice({ ask, helpWith, onCloseNotice, off, send, stateOf }: WaitingProps & Way & { ask: AskView }) {
  const { what, advice } = noticeOf(ask.question)
  const help = helpWith?.(ask)
  const key = `ask-${String(ask.id)}`
  const { isSending, problem } = stateOf(key)
  return (
    <Opened face={<OurFace />} who="Nonlinear itself has trouble">
      <div className="opened-main">
        <h2><Words>{what}</Words></h2>
        {advice && <div className="advice"><Words>{advice}</Words></div>}
      </div>
      <div className="opened-acts">
        {help?.actions}
        <Button
          look="quiet"
          isPending={isSending}
          off={off}
          onPress={() => {
            send(key, () => onCloseNotice(ask.id))
          }}
        >
          Close it for now
        </Button>
      </div>
      <Problem>{problem}</Problem>
      {help?.note && <p className="opened-note"><Words>{help.note}</Words></p>}
    </Opened>
  )
}

/** It doesn't wait any more: how it ended. */
function Over({ ask, crew, about, drafts, onDraft }: WaitingProps & { ask: AskView }) {
  const isNotice = ask.issue === null
  const who = ask.crew ?? 'An agent'
  const key = `ask-${String(ask.id)}`
  const { what } = noticeOf(ask.question)
  const draft = drafts[key] ?? ''
  return (
    <Opened
      face={isNotice ? <OurFace /> : <Face crew={crew} name={who} />}
      who={isNotice ? 'Nonlinear had trouble' : <Words>{`${who} asked this`}</Words>}
      about={<IssueLink id={ask.issue} about={about} />}
    >
      <div className="opened-main">
        <h2><Words>{isNotice ? what : ask.question}</Words></h2>
        {isNotice && ask.answer && <div className="advice"><Words>{ask.answer}</Words></div>}
      </div>
      {!isNotice && (
        <div className="passed-on">
          <p className="opened-note">You answered{ask.answered_at !== null && <> <When at={ask.answered_at} form="at" /></>}</p>
          <div className="passed-on-words"><Quote text={ask.answer ?? ''} /></div>
        </div>
      )}
      <NotSent text={draft} />
      {draft.trim() !== '' && (
        <div className="opened-acts">
          <Button
            icon="trash"
            onPress={() => {
              onDraft(key, null)
            }}
          >
            Throw these words away
          </Button>
        </div>
      )}
    </Opened>
  )
}
