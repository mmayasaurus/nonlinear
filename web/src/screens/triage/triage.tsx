import { activeMain } from '../../parts/panes/active.ts'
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
import type { Change } from '../../wire/Change.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { FoundIssue } from '../issue/props.ts'
import { PaneLines, Panes, Quiet, Screen, usePaneLines, useStaysOpen, type PaneGroup, type PaneItem, type PaneListRef } from '../panes/panes.tsx'
import { useSendingTold } from '../panes/sending.tsx'
import type { FromStore } from '../panes/store.ts'
import type { InTriage, SentAnswer, Settle, TriageAnswer, TriageTeam, TriageVerdict } from './made-of.ts'
import { Filed, filedBy } from './filed.tsx'
import { Shown } from './shown.tsx'
import { TAKE, takingIn, takingSaid } from './taking.ts'
import { awaySays, comesBack, countTriage, draftPlaces, isGone, isOf, isTriageDraft, nextOf, sortTriage } from './sort.ts'
// The lines of the list look as those of "Waiting on you" do.
import '../waiting/waiting.css'
// The head of a team is that of a group there.
import '../issues/issues.css'
import './triage.css'

export interface TriageProps extends OfTeams {
  /** Those that have Triage, in their order. With several the page has a part for each. */
  teams: readonly TriageTeam[]
  settingsHref?: string | undefined
  show?: typeof Shown
}

/** What the page has whatever team an issue is of. */
export interface OfTeams extends Pick<FromStore, 'useDrafts' | 'useAllDrafts' | 'write'> {
  /** Everything of these teams that waits, with what is put away. Draw the screen once that is
      there: until then it would say that nothing waits. */
  waiting: readonly InTriage[]
  /** What was answered here and the server doesn't have yet, by the ID of the issue. An answer
      stays in it until `waiting` shows what became of it, or until the next answer if the
      server said no. It is kept outside, so it is still known after a look at something else. */
  sent: Readonly<Record<string, SentAnswer>>
  /** Puts an answer into `sent`, and with `null` takes it out. The other calls do that by
      themselves. This is for "Take it" with something that was missing: that goes first, and until
      it is taken the answer only waits. */
  onSent: (issue: string, answer: SentAnswer | null) => void
  known: Pick<Basics, 'projects' | 'labels' | 'crew'>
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
  /** `from`: how it was put away when the owner chose the day, and nothing if it wasn't. If that is
      something else by then, the server says no: somebody else has put it away meanwhile. */
  onPutAway: (issue: string, until: NonNullable<InTriage['away']>, from: InTriage['away']) => Promise<unknown>
  /** A comment with the question. Until the next update, the issue is put away without a day.
      `from`: as with `onPutAway`. */
  onAskBack: (issue: string, question: string, from: InTriage['away']) => Promise<unknown>
  /** Takes a suggestion, or turns it down. It says what the owner saw in that field. */
  onSettle?: (settle: Settle) => Promise<unknown>
  /** Links the issue to one that has to do with it. */
  onRelate?: (issue: string, other: string) => Promise<unknown>
  /** Whether what the agents of a team find waits here from now on. `team`: its prefix. */
  onWait?: (team: string, waits: boolean) => Promise<unknown>
  /** `edit` of the store, for what is picked. The store shows it at once, and the window says so
      if it is refused. What was missing for "Take it" comes here too, and `onJudge` is only
      called after the yes to it. */
  onEdit: (edits: Edit[]) => Promise<unknown>
  /** Issues that one can be a duplicate of. `null` while they are looked for. With nothing
      typed those that are most like it would be good ones. */
  found?: readonly FoundIssue[] | null
  onSearch?: (typed: string) => void
  /** `useScreenKeys` of the window. */
  useKeys: (where: () => Exclude<Where, 'dialog'>, act: (does: Does) => boolean) => void
  /** Why nothing can be changed now. What is being written can still be written. */
  off?: string | undefined
}

/** "Triage": what agents found and what came from outside waits here for the owner's yes.

    An answer goes out at the press, and the next issue is open at once. If the server says no,
    the issue is back in its place, a message says why, and nothing that was written is lost. */
export function Triage(props: TriageProps) {
  const { teams, waiting, sent, known: { crew }, today, open, onOpen, show: Show = Shown } = props
  const here = waiting.filter(({ id }) => !isGone(sent[id]))
  const parts = teams.map((its) => ({ its, ...sortTriage(here.filter(({ id }) => isOf(id, its.team))) }))
  const { away } = sortTriage(here)
  const now = parts.flatMap(({ found, outside }) => [...found, ...outside])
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
    if (was !== undefined && shown === undefined && was.id !== own) setSaid(`${was.id} is no longer in Triage.`)
    // What becomes of it from now on is no longer the answer that was given here.
    if (shown !== undefined && shown.id === own) setOwn(null)
    if (was?.id === shown?.id && was?.away === null && shown?.away) {
      // It stays open. So its line has to be in sight, and the focus goes there with it.
      setUnfolded(true)
      setSaid(`${shown.id} was snoozed${forHowLong(shown.away.until_ms ?? shown.away.until, today)}`)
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
    if (id === null) activeMain()?.focus()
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
    setSaid(next === null ? `${now} Nothing else is waiting.` : `${now} Opened ${next}.`)
  }

  /** What was missing goes first. Without a yes to it there is no answer. */
  const takeWith = async (id: string, answer: TriageVerdict, changes: Change[]) => {
    props.onSent(id, { answer })
    try {
      await props.onEdit([{ what: { issue: id }, changes }])
    } catch (why) {
      props.onSent(id, { answer, refused: why instanceof Error ? why.message : String(why) })
      throw why
    }
    await props.onJudge([id], answer)
  }

  const lost = <Lost {...props} />
  const status = <p className="unseen" role="status">{said}</p>
  const count = countTriage(waiting, sent)
  const several = teams.length > 1
  /** The team of the one that is open, or of the first one. */
  const its = teams.find(({ team }) => shown && isOf(shown.id, team)) ?? teams[0]
  const head = {
    title: 'Triage',
    ...(count > 0 && { sub: count === 1 ? '1 issue needs your approval before an agent can start.' : `${String(count)} issues need your approval before agents can start.` }),
    ...(its?.rulesHref !== undefined && { right: <Button icon="filter" href={its.rulesHref}>{its.rulesHref.endsWith('/automations')
      ? several ? `Automations for ${its.team.name}` : 'Automations'
      : several ? `Triage rules for ${its.team.name}` : 'Rules'}</Button> }),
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
  const groups = parts.flatMap(({ its: { team }, found, outside }) => {
    const all = [...group(`${team.prefix} found`, 'Found by your agents', found), ...group(`${team.prefix} outside`, 'Sent from outside', outside)]
    if (!several) return all
    const [first = { key: `${team.prefix} none`, title: 'Nothing waiting', items: [] }, ...others] = all
    return [{ ...first, part: <TeamHead team={team} count={found.length + outside.length} /> }, ...others]
  })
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
          groups={groups}
          away={away.map(lineOf)}
          awaySays={awaySays(away, today)}
          isUnfolded={isUnfolded}
          onUnfold={setUnfolded}
          open={shown?.id ?? null}
          onOpen={onOpen}
          isOwn={(id) => isGone(sent[id])}
        />
        {shown && its ? (
          <Goes key={shown.id} returnTo={goOn} isOwn={() => answered.current?.id === shown.id}>
            <Show
              {...props}
              {...its}
              issue={shown}
              refused={sent[shown.id]?.refused}
              returnTo={goOn}
              rests={rests}
              onAnswer={(answer, then, first = [], away = null) => {
                const { id } = shown
                if ('put_away' in answer) send(shown, answer, () => props.onPutAway(id, answer.put_away, away), then)
                else if ('ask_back' in answer) send(shown, answer, () => props.onAskBack(id, answer.ask_back.question, away), then)
                else if (first.length > 0) send(shown, answer, () => takeWith(id, answer, first), then)
                else send(shown, answer, () => props.onJudge([id], answer), then)
              }}
            />
          </Goes>
        ) : (
          <Quiet>{count === 0 ? <Nothing {...props} /> : <Empty title="This item is no longer available.">Select another item in the sidebar.</Empty>}</Quiet>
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
      {groups.length > 0 && <PaneLines label="Awaiting approval" groups={groups} open={open} onOpen={onOpen} />}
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
            <strong>Snoozed</strong>
            <span className="triage-away-note">{awaySays}</span>
          </MayBeOff>
          <div id={awayId} className="triage-away-lines" hidden={!isUnfolded}>
            {below.length > 0 && <PaneLines label="Snoozed" groups={below} open={open} onOpen={onOpen} />}
          </div>
        </>
      )}
    </div>
  )
}

/** What VoiceOver hears about an answer. */
function whatHappened(id: string, answer: TriageAnswer, today: string): string {
  if ('take' in answer) return `Moved ${id} to ${answer.take.to}.`
  if ('decline' in answer) return `Declined ${id}.`
  if ('duplicate' in answer) return `${id} is a duplicate of ${answer.duplicate.of}.`
  if ('ask_back' in answer) return `You asked about ${id}. It’s snoozed${forHowLong(null, today)}`
  return `Snoozed ${id}${forHowLong(answer.put_away.until_ms ?? answer.put_away.until, today)}`
}

/** The end of a sentence that says that one is put away. */
const forHowLong = (until: string | number | null, today: string) => (until === null ? ` ${comesBack(until, today)}.` : `. It ${comesBack(until, today)}.`)

/** After a no, what became of the issue. Mostly somebody else has answered it meanwhile. */
function whatNow(now: InTriage | undefined, id: string): string {
  if (!now) return `Couldn’t save your answer for ${id}. It is no longer in Triage.`
  return now.away ? `Couldn’t save your answer for ${id}. It’s snoozed.` : `${id} needs your answer again.`
}

/** Around what is open: it goes with its issue, also while the focus is in it. */
function Goes({ returnTo, isOwn, children }: { returnTo: ReturnTo; isOwn: () => boolean; children: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  return <div ref={box} className="triage-shown">{children}</div>
}

/** What somebody began to write to an issue that isn't in Triage any more. */
function Lost({ waiting, sent, known, useAllDrafts, write }: TriageProps) {
  const all = useAllDrafts()
  const inWords = (name: string, text: string) => (name === TAKE ? takingSaid(takingIn(text), known.projects) : text)
  // A team can leave the list with its last issue. Its unsent words still belong here.
  const mine = all.filter(isTriageDraft)
  const drafts = Object.fromEntries(mine.map(({ about, name, from, text }) => [JSON.stringify([about, name]), { from: name === TAKE ? text : from, text: inWords(name, text) }]))
  const of = (key: string) => JSON.parse(key) as [string, string]
  const thrown = useRef<Record<string, string>>({})
  return (
    <div className="pane-lost">
      <YouWereWriting
        drafts={drafts}
        gone={(key) => {
          const [about, name] = of(key)
          if (isGone(sent[about]) || waiting.some(({ id }) => id === about)) return null
          return `${draftPlaces[name] ?? ''} ${about}, which is no longer in Triage`
        }}
        write={(key, text) => {
          const [about, name] = of(key)
          // What was chosen is kept as it was written.
          write(about, name, name === TAKE ? (drafts[key]?.from ?? thrown.current[key] ?? null) : text)
        }}
        throwAway={(key) => {
          thrown.current[key] = drafts[key]?.from ?? ''
          write(...of(key), null)
        }}
      />
    </div>
  )
}

/** The head of a team's part, as that of a group in the list of issues. */
function TeamHead({ team, count }: { team: TeamView; count: number }) {
  return (
    <span className="triage-team">
      <Icon name="crew" size={18} />
      <span className="issue-group-title"><Words>{team.name}</Words></span>{' '}
      <span className="issue-group-count">{count}</span>
    </span>
  )
}

/** Nothing waits. At first it asks whether what agents find should wait here, one team after the
    other. */
function Nothing({ teams, onWait, off, settingsHref }: TriageProps) {
  if (!teams.length && settingsHref) return (
    <Empty icon="triage" title="Triage is off" actions={<Button href={settingsHref}>Open team settings</Button>}>
      Turn on Triage in team settings to review issues here.
    </Empty>
  )
  const asking = teams.find(({ isAsking }) => isAsking)
  const named = (words: string, { name }: TeamView) => (teams.length > 1 ? `${name}: ${words}` : words)
  if (asking && onWait) {
    const { team } = asking
    return (
      <FirstQuestion
        key={team.prefix}
        words={named(`Issues your agents find while working go straight to ${todoOf(team)}. Another agent can start right away. Do you want to approve each issue first?`, team)}
        onWait={(waits) => onWait(team.prefix, waits)}
        off={off}
      />
    )
  }
  return (
    <Empty icon="triage" title="Nothing needs approval" note="Move an issue to Triage to review it here. Change which issues arrive automatically in team settings.">
      {teams.map(({ team, settings }) => (
        <span key={team.prefix} className="triage-nothing">
          <Words>
            {named(settings.agents_wait
              ? 'Outside submissions and issues your agents find wait here for approval. Agents can add sub-issues to work they’ve claimed on this team without waiting.'
              : `Issues your agents find go straight to ${todoOf(team)}. Outside submissions wait here.`, team)}
          </Words>
        </span>
      ))}
    </Empty>
  )
}
const todoOf = (team: TeamView) => team.statuses.find(({ kind }) => kind === 'todo')?.name ?? 'To do'

function FirstQuestion({ words, onWait, off }: { words: string; onWait: (waits: boolean) => Promise<unknown> } & Pick<TriageProps, 'off'>) {
  const { send, stateOf } = useSendingTold()
  const [asked, setAsked] = useState<boolean | null>(null)
  const { isSending, problem } = stateOf('waits')
  const box = useGoesAway<HTMLDivElement>(undefined, () => asked !== null)
  const say = (waits: boolean) => {
    setAsked(waits)
    send('waits', { no: 'Your Triage settings haven’t changed.' }, () => onWait(waits))
  }
  return (
    <div ref={box}>
      <Empty
        icon="triage"
        title="Nothing needs approval"
        actions={
          <>
            <Button look="primary" size="large" off={off} isPending={isSending && asked === true} isDisabled={isSending && asked === false} onPress={() => { say(true) }}>
              Require approval
            </Button>
            <Button look="quiet" size="large" off={off} isPending={isSending && asked === false} isDisabled={isSending && asked === true} onPress={() => { say(false) }}>
              Keep current settings
            </Button>
          </>
        }
        note={
          <div className="triage-first-note">
            <Refused what="Not changed.">{problem}</Refused>
            The agent who found the issue never has to wait and continues its own work. You can change this anytime in team settings.
          </div>
        }
      >
        <Words>{words}</Words>
      </Empty>
    </div>
  )
}

// ---------- The lists at the left ----------

function lineSaid(issue: InTriage, today: string) {
  const sorter = issue.sorter === undefined ? '' : `for ${issue.sorter} to review`
  const more = issue.away ? comesBack(issue.away.until_ms ?? issue.away.until, today) : issue.outside ? 'from outside' : issue.found_at === null ? '' : `found while working on ${issue.found_at}`
  return [filedBy(issue), issue.id, issue.title, more, sorter].filter(Boolean).join(', ')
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
          <span className="waits-ended">{upper(comesBack(issue.away.until_ms ?? issue.away.until, today))}</span>
        ) : issue.outside ? (
          <span className="triage-outside triage-wide"><FromOutside /></span>
        ) : (
          issue.found_at !== null && <span className="waits-ended triage-wide"><Words>{`Found while working on ${issue.found_at}`}</Words></span>
        )}
        {!issue.away && issue.sorter !== undefined && <span className="waits-ended triage-wide"><Words>{`For ${issue.sorter} or you to review`}</Words></span>}
      </span>
    </>
  )
}

/** For how long it has been waiting: "8 min". From yesterday on it is the day. */
function Since({ at }: { at: number }) {
  const isToday = useClock((now) => when(at, now, 'on') === 'today')
  return isToday ? <Lasting since={at} /> : <When at={at} />
}
