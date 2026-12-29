import { useId, useImperativeHandle, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside } from '../../icons/marks.tsx'
import type { Does, Where } from '../../keys.ts'
import { Lasting, useClock, When, when } from '../../parts/ago.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { PAUSE, useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { Basics } from '../../wire/Basics.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { FoundIssue } from '../issue/props.ts'
import { PaneLines, Panes, Quiet, Screen, usePaneLines, useStaysOpen, type PaneGroup, type PaneItem, type PaneListRef } from '../panes/panes.tsx'
import { useSending } from '../panes/sending.tsx'
import type { FromStore } from '../panes/store.ts'
import type { InTriage, SentAnswer, Settle, TriageAnswer, TriageSettings, TriageVerdict } from './made-of.ts'
import { Filed, filedBy } from './filed.tsx'
import { Shown } from './shown.tsx'
import { awaySays, comesBack, countTriage, isGone, nextOf, QUESTION, sortTriage, WHY } from './sort.ts'
// The lines of the list look as those of "Waiting on you" do.
import '../waiting/waiting.css'
import './triage.css'

export interface TriageProps extends Pick<FromStore, 'useDrafts' | 'useAllDrafts' | 'write'> {
  team: TeamView
  settings: TriageSettings
  /** Whether to ask if what agents find should wait here: it doesn't, and nobody has said yet
      that it may stay so. */
  isAsking: boolean
  /** Everything of this team that waits, with what is put away. Draw the screen once that is
      there: until then it would say that nothing waits. */
  waiting: readonly InTriage[]
  /** What was answered here and the server doesn't have yet, by the ID of the issue. An answer
      stays in it until `waiting` shows what became of it, or until the next answer if the
      server said no. It is kept outside, so it is still known after a look at something else. */
  sent: Readonly<Record<string, SentAnswer>>
  known: Pick<Basics, 'projects' | 'labels' | 'crew'>
  /** The types that an issue of this team can have. */
  types: readonly string[]
  /** Another issue as it is now: one that something was found at, or that is similar. */
  row: (issue: string) => IssueRow | undefined
  hrefOf: (issue: string) => string
  /** Like "2026-12-26". */
  today: string
  /** The ID of the one that is open. `null`: the first one. */
  open: string | null
  onOpen: (issue: string | null) => void
  /** Each of these gives a promise, as `call` of the store does. It is kept once the server has
      it, and breaks with the server's sentence if that says no. */
  onJudge: (issues: readonly string[], verdict: TriageVerdict) => Promise<unknown>
  onPutAway: (issue: string, until: string | null) => Promise<unknown>
  /** A comment with the question. Until somebody writes, the issue is put away without a day. */
  onAskBack: (issue: string, question: string) => Promise<unknown>
  /** Takes a suggestion, or turns it down. It says what the owner saw in that field. */
  onSettle: (settle: Settle) => Promise<unknown>
  /** Links the issue to one that has to do with it. */
  onRelate: (issue: string, other: string) => Promise<unknown>
  /** Whether what agents find waits here from now on. */
  onWait: (waits: boolean) => Promise<unknown>
  /** For what is picked. The store shows it at once, and the window says so if it is refused.
      What was missing for "Take it" comes here too, right before `onJudge`: send them in that
      order. */
  onEdit:(edits: Edit[]) => void
  /** Issues that one can be a duplicate of. `null` while they are looked for. With nothing
      typed those that are most like it would be good ones. */
  found: readonly FoundIssue[] | null
  onSearch: (typed: string) => void
  /** `useScreenKeys` of the window. */
  useKeys: (where: () => Exclude<Where, 'dialog'>, act: (does: Does) => boolean) => void
  /** Where the rules of the team are. Without it there is no button for them. */
  rulesHref?: string
  /** Why nothing can be changed now. What is being written can still be written. */
  off?: string | undefined
}

/** "Triage": what agents found and what came from outside waits here for the owner's yes.

    An answer goes out at the press, and the next issue is open at once. If the server says no,
    the issue is back in its place, a message says why, and nothing that was written is lost. */
export function Triage(props: TriageProps) {
  const { waiting, sent, known: { crew }, today, open, onOpen } = props
  const here = waiting.filter(({ id }) => !isGone(sent[id]))
  const { found, outside, away } = sortTriage(here)
  const now = [...found, ...outside]
  const isOpen = useStaysOpen(open, now[0]?.id)
  const shown = here.find(({ id }) => id === isOpen)
  const [isUnfolded, setUnfolded] = useState(() => away.some(({ id }) => id === open))
  const [said, setSaid] = useState('')
  const lists = useRef<PaneListRef>(null)
  /** The last one that was answered here, and which one is next. */
  const answered = useRef<{ id: string; next: string | null; isNew: boolean } | null>(null)
  /** The same one, for what is drawn, and the one that was open before. */
  const [own, setOwn] = useState<string | null>(null)
  const [was, setWas] = useState(shown)
  if (was !== shown) {
    setWas(shown)
    // Nobody here did that, so whoever can't see it is told.
    if (was !== undefined && shown === undefined && was.id !== own) setSaid(`${was.id} isn’t in Triage any more.`)
    // What becomes of it from now on is no longer the answer that was given here.
    if (shown !== undefined && shown.id === own) setOwn(null)
    if (was?.id === shown?.id && was?.away === null && shown?.away) {
      // It stays open. So its line has to be in sight, and the focus goes there with it.
      setUnfolded(true)
      setSaid(`${shown.id} was put away${forHowLong(shown.away.until, today)}`)
    }
  }
  /** What waits now, for an answer that comes later. */
  const latest = useRef(waiting)
  useLayoutEffect(() => {
    latest.current = waiting
  })

  const isAway = (id: string) => away.some((one) => one.id === id)
  /** Those that stand in the same list as this one, and what comes after it there. One that is
      folded away is never next: nobody would see it, and the focus would have no line. */
  const nextAfter = (id: string) => {
    const list = isUnfolded && isAway(id) ? away : now
    return nextOf(list.map((one) => one.id), id) ?? now.find((one) => one.id !== id)?.id ?? null
  }
  const focusOn = (id: string | null) => {
    if (id === null) document.querySelector('main')?.focus()
    else lists.current?.focusOn(id)
  }
  // Once the next one is open, its line has the focus, wherever the answer was given.
  useLayoutEffect(() => {
    if (!answered.current?.isNew) return
    answered.current.isNew = false
    focusOn(answered.current.next)
  })

  /** Right after an answer nobody can have seen the next issue yet, so a second press of the same
      key isn't for it. It counts from the answer, and not from each key: whoever presses at a
      steady pace gets on. */
  const resting = useRef<ReturnType<typeof setTimeout>>(undefined)
  const rests = () => resting.current !== undefined

  const send = (issue: InTriage, answer: TriageAnswer, call: () => Promise<unknown>, then?: () => void) => {
    const next = nextAfter(issue.id)
    clearTimeout(resting.current)
    resting.current = setTimeout(() => {
      resting.current = undefined
    }, PAUSE)
    answered.current = { id: issue.id, next, isNew: true }
    setOwn(issue.id)
    call().then(then, (why: unknown) => {
      // It is there again. What becomes of it now isn't our doing.
      if (answered.current?.id === issue.id) answered.current = null
      setOwn((now) => (now === issue.id ? null : now))
      // It stays until somebody closes it: whoever answers one after another may not look there.
      toast({ text: whatNow(latest.current.find(({ id }) => id === issue.id), issue.id), note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
    })
    onOpen(next)
    const now = whatHappened(issue.id, answer, today)
    setSaid(next === null ? `${now} Nothing else waits.` : `${now} ${next} is open now.`)
  }

  const lost = <Lost {...props} />
  const status = <p className="unseen" role="status">{said}</p>
  const count = countTriage(waiting, sent)
  const head = {
    title: 'Triage',
    ...(count > 0 && { sub: count === 1 ? '1 waits for your yes. No agent begins on it before that.' : `${String(count)} wait for your yes. No agent begins on them before that.` }),
    ...(props.rulesHref !== undefined && { right: <Button icon="filter" href={props.rulesHref}>Rules</Button> }),
  }
  if (here.length === 0) {
    return (
      <Screen {...head}>
        {status}
        {lost}
        <Quiet><Nothing {...props} /></Quiet>
      </Screen>
    )
  }

  const lineOf = (issue: InTriage): PaneItem => ({ key: issue.id, said: lineSaid(issue, today), content: <Line issue={issue} crew={crew} today={today} /> })
  const group = (key: string, title: string, some: readonly InTriage[]): PaneGroup[] =>
    some.length === 0 ? [] : [{ key, title, note: some.length, items: some.map(lineOf) }]
  /** Where the focus goes when what is open goes away with the focus in it: to the line that
      comes after it. If somebody else took it away, that one isn't opened by it. */
  const goOn: ReturnTo = () => {
    if (!shown) return null
    const next = answered.current?.id === shown.id ? answered.current.next : nextAfter(shown.id)
    focusOn(next)
    const has = document.activeElement
    return has instanceof HTMLElement && has.dataset['key'] === next ? has : null
  }
  return (
    <Screen {...head}>
      {status}
      {lost}
      <Panes>
        <Lists
          ref={lists}
          groups={[...group('found', 'Found by your agents', found), ...group('outside', 'Sent from outside', outside)]}
          away={away.map(lineOf)}
          awaySays={awaySays(away, today)}
          isUnfolded={isUnfolded}
          onUnfold={setUnfolded}
          open={shown?.id ?? null}
          onOpen={onOpen}
          isOwn={(id) => isGone(sent[id])}
        />
        {shown ? (
          <Goes key={shown.id} returnTo={goOn} isOwn={() => answered.current?.id === shown.id}>
            <Shown
              {...props}
              issue={shown}
              refused={sent[shown.id]?.refused}
              returnTo={goOn}
              rests={rests}
              onAnswer={(answer, then) => {
                const { id } = shown
                if ('put_away' in answer) send(shown, answer, () => props.onPutAway(id, answer.put_away.until), then)
                else if ('ask_back' in answer) send(shown, answer, () => props.onAskBack(id, answer.ask_back.question), then)
                else send(shown, answer, () => props.onJudge([id], answer), then)
              }}
            />
          </Goes>
        ) : (
          <Quiet>{count === 0 ? <Nothing {...props} /> : <Empty title="This isn’t here any more.">Choose something else at the left.</Empty>}</Quiet>
        )}
      </Panes>
    </Screen>
  )
}

interface ListsProps extends Pick<TriageProps, 'onOpen'> {
  ref: Ref<PaneListRef>
  /** What waits. */
  groups: readonly PaneGroup[]
  /** What is put away, and how that is said beside its name. */
  away: readonly PaneItem[]
  awaySays: string
  isUnfolded: boolean
  onUnfold: (isUnfolded: boolean) => void
  open: string | null
  /** Whether whoever sits here took this line away. */
  isOwn: (id: string) => boolean
}

/** What waits, and below it what is put away. An issue goes from one to the other and keeps the
    focus, so both have one keeper for it. */
function Lists({ ref, groups, away, awaySays, isUnfolded, onUnfold, open, onOpen, isOwn }: ListsProps) {
  // Both can go at once, with the focus in one of them.
  const around = useGoesAway<HTMLDivElement>()
  const below = isUnfolded && away.length > 0 ? [{ key: 'away', items: away }] : []
  const { focusOn } = usePaneLines(around, [groups, below], isOwn)
  useImperativeHandle(ref, () => ({ focusOn }))
  const awayId = useId()
  return (
    <div ref={around} className="triage-lists">
      {groups.length > 0 && <PaneLines label="What waits for your yes" groups={groups} open={open} onOpen={onOpen} />}
      {away.length > 0 && (
        <>
          <MayBeOff
            again
            className="triage-away"
            aria-expanded={isUnfolded}
            aria-controls={awayId}
            onPress={() => {
              onUnfold(!isUnfolded)
            }}
          >
            <span className="triage-away-caret"><Icon name="chevron" size={13} color="mut" /></span>
            <strong>Put away</strong>
            <span className="triage-away-note">{awaySays}</span>
          </MayBeOff>
          <div id={awayId} className="triage-away-lines" hidden={!isUnfolded}>
            {below.length > 0 && <PaneLines label="Put away" groups={below} open={open} onOpen={onOpen} />}
          </div>
        </>
      )}
    </div>
  )
}

/** What VoiceOver hears about an answer. */
function whatHappened(id: string, answer: TriageAnswer, today: string): string {
  if ('take' in answer) return `${id} goes to ${answer.take.to}.`
  if ('decline' in answer) return `${id} is declined.`
  if ('duplicate' in answer) return `${id} is a duplicate of ${answer.duplicate.of}.`
  if ('ask_back' in answer) return `You asked about ${id}. It is put away${forHowLong(null, today)}`
  return `${id} is put away${forHowLong(answer.put_away.until, today)}`
}

/** The end of a sentence that says that one is put away. */
const forHowLong = (until: string | null, today: string) => (until === null ? ` ${comesBack(until, today)}.` : `. It ${comesBack(until, today)}.`)

/** After a no, what became of the issue. Mostly somebody else has answered it meanwhile. */
function whatNow(now: InTriage | undefined, id: string): string {
  if (!now) return `Your answer to ${id} didn’t count. It isn’t in Triage any more.`
  return now.away ? `Your answer to ${id} didn’t count. It is put away.` : `${id} waits for your answer again.`
}

/** Around what is open: it goes with its issue, also while the focus is in it. */
function Goes({ returnTo, isOwn, children }: { returnTo: ReturnTo; isOwn: () => boolean; children: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  return <div ref={box} className="triage-shown">{children}</div>
}

/** What somebody began to write to an issue that isn't in Triage any more. */
function Lost({ waiting, sent, team, useAllDrafts, write }: TriageProps) {
  const all = useAllDrafts()
  const places: Record<string, string> = { [WHY]: 'why you decline', [QUESTION]: 'a question about' }
  const mine = all.filter(({ about, name }) => Object.hasOwn(places, name) && about.startsWith(`${team.prefix}-`))
  const drafts = Object.fromEntries(mine.map(({ about, name, from, text }) => [JSON.stringify([about, name]), { from, text }]))
  const of = (key: string) => JSON.parse(key) as [string, string]
  return (
    <div className="pane-lost">
      <YouWereWriting
        drafts={drafts}
        gone={(key) => {
          const [about, name] = of(key)
          if (isGone(sent[about]) || waiting.some(({ id }) => id === about)) return null
          return `${places[name] ?? ''} ${about}, which isn’t in Triage any more`
        }}
        write={(key, text) => {
          write(...of(key), text)
        }}
        throwAway={(key) => {
          write(...of(key), null)
        }}
      />
    </div>
  )
}

/** Nothing waits. At first it asks whether what agents find should wait here. */
function Nothing({ team, isAsking, settings, onWait, off }: TriageProps) {
  const todo = team.statuses.find(({ kind }) => kind === 'todo')?.name ?? 'To do'
  if (isAsking) return <FirstQuestion todo={todo} onWait={onWait} off={off} />
  return (
    <Empty icon="triage" title="Nothing waits for your yes" note="You can change this at any time in the settings of the team.">
      {settings.agents_wait
        ? 'What your agents find while they work waits here, and no agent begins on it before your yes.'
        : <Words>{`What your agents find while they work goes straight to ${todo}. What somebody sends from outside waits here.`}</Words>}
    </Empty>
  )
}

function FirstQuestion({ todo, onWait, off }: { todo: string } & Pick<TriageProps, 'onWait' | 'off'>) {
  const { send, stateOf } = useSending()
  const [asked, setAsked] = useState<boolean | null>(null)
  const { isSending, problem } = stateOf('waits')
  const box = useGoesAway<HTMLDivElement>(undefined, () => asked !== null)
  const say = (waits: boolean) => {
    setAsked(waits)
    send('waits', async () => {
      await onWait(waits)
    })
  }
  return (
    <div ref={box}>
      <Empty
        icon="triage"
        title="Nothing waits for your yes"
        actions={
          <>
            <Button look="primary" size="large" off={off} isPending={isSending && asked === true} isDisabled={isSending && asked === false} onPress={() => { say(true) }}>
              Yes, let it wait here first
            </Button>
            <Button look="quiet" size="large" off={off} isPending={isSending && asked === false} isDisabled={isSending && asked === true} onPress={() => { say(false) }}>
              Leave it as it is
            </Button>
          </>
        }
        note={
          <div className="triage-first-note">
            <Refused what="Not changed.">{problem}</Refused>
            The agent that found it is never held up: it goes on with its own work. You can change this at any time in the settings of the team.
          </div>
        }
      >
        <Words>
          {`While they work, your agents often find something else that needs doing. Right now that goes straight to ${todo}, and the next agent may begin on it. Do you want to say yes to each one first?`}
        </Words>
      </Empty>
    </div>
  )
}

// ---------- The lists at the left ----------

function lineSaid(issue: InTriage, today: string) {
  const more = issue.away ? comesBack(issue.away.until, today) : issue.outside ? 'from outside' : issue.found_at === null ? '' : `found while at ${issue.found_at}`
  return [filedBy(issue), issue.id, issue.title, more].filter(Boolean).join(', ')
}

const upper = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

function Line({ issue, crew, today }: { issue: InTriage; crew: readonly CrewView[]; today: string }) {
  return (
    <>
      <span className="waits-face"><Filed issue={issue} crew={crew} size={32} /></span>
      <span className="waits-words">
        <span className="waits-who">
          <span><Words>{filedBy(issue)}</Words><span className="triage-wide">, {issue.id}</span></span>
          <span className="waits-when"><Since at={issue.created_at} /></span>
        </span>
        <span className="waits-what"><Title>{issue.title}</Title></span>
        {issue.away ? (
          <span className="waits-ended">{upper(comesBack(issue.away.until, today))}</span>
        ) : issue.outside ? (
          <span className="triage-outside triage-wide"><FromOutside /></span>
        ) : (
          issue.found_at !== null && <span className="waits-ended triage-wide"><Words>{`Found while at ${issue.found_at}`}</Words></span>
        )}
      </span>
    </>
  )
}

/** For how long it has been waiting: "8 min". From yesterday on it is the day. */
function Since({ at }: { at: number }) {
  const isToday = useClock((now) => when(at, now, 'on') === 'today')
  return isToday ? <Lasting since={at} /> : <When at={at} />
}
