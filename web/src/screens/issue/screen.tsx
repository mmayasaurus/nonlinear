import { activeScreen } from '../../parts/panes/active.ts'
import { Notifications } from '../yours/bell.tsx'
import { lazy, Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { lasting, useClock } from '../../parts/ago.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { clockNow } from '../../parts/clock.ts'
import { restAfter, textOf } from '../../parts/drafts.ts'
import { ChangeAnswer, Said } from '../waiting/waiting.tsx'
import { answerDraft, askKey } from '../../parts/question.tsx'
import { toast } from '../../parts/toast.tsx'
import { PagesAround } from '../../parts/markdown.tsx'
import { checkPlace, factKeys, isOnItsWay, placeOf, type Choices, type CrewNow, type FoundIssue, type OpenFact, type TieKind, type To, type Writing } from './props.ts'
import { PlanFacts } from './plan-facts.tsx'
import { writeDescription } from './in-place.tsx'
import { estimateButton, runningVote } from '../estimates/size.tsx'
import { useSizeOfIssue } from '../votes/live.tsx'
import { useOpinions } from '../opinions/issue.tsx'
import { cycleChoices } from '../issues/choices.tsx'
import { useAnswer, useBasics, useCalledNow, useDrafts, useIssue, useLast, useNotNow, useRow, useRows, useSameIssue, useSend, useStore, useUnsaved, useWhichData } from '../../store/hooks.tsx'
import { hadOf, statusNumber, statusSeen } from '../../store/ops.ts'
import { askAgain } from '../crew/live-asks.ts'
import type { NamedIn } from '../../wire/NamedIn.ts'
import type { Answered, Store } from '../../store/store.ts'
import type { Change } from '../../wire/Change.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { Link } from '../../wire/Link.ts'
import type { Op } from '../../wire/Op.ts'
import type { OwnerOp } from '../../wire/OwnerOp.ts'
import { IssueCanvases } from '../canvas/live.tsx'
import { roomHref } from '../rooms/live.tsx'
import { saidKey } from '../rooms/words.ts'
import { typesOf } from '../said/said.ts'
import { roomExtras } from '../rooms/write.tsx'
import { copyLater } from '../copying.ts'
import { toIssue, useIssueFiles } from '../files/live.ts'
import { fileKind } from '../files/kinds.ts'
import { onTheirWay } from '../files/on-their-way.ts'
import { fitPictures, usePictureUrls } from '../files/pictures.ts'
import { playerFor } from '../files/player.tsx'
import { useIssuePages } from '../docs/page-links.tsx'
import { useHistoryUndo } from '../history/history.tsx'
import { useTakingBack } from '../history/live.tsx'
import { useKeptHistory } from '../history/reader.ts'
import { HistoryTexts, useHistoryTexts } from '../history/texts.tsx'
import { Ask } from '../plan/panel.tsx'
import { useNewIssues } from '../new/live.tsx'
import { useIsBuilt, useKept, useScreenKeys } from '../shell/around.ts'
import { useMarkResult } from '../find/passage.ts'
import { entryNow, useChoice, useGo, useWords } from '../shell/router.tsx'
import { teamSettingsHref } from '../settings/table.ts'
import { addressOf, type ScreenProps } from '../shell/screen.ts'
import { allEmoji, marksOn } from '../yours/reactions.tsx'
import type { ReactsTo } from '../yours/made-of.ts'
import { useFields } from '../yours/live-fields.tsx'
import type { FilledIn } from '../yours/made-of.ts'
import { ownEdit } from '../table/own.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useSnoozed } from '../yours/live-snooze.ts'
import { crewOf } from '../new/draft.ts'
import { useSaveTemplate } from '../templates/live.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { MovingTeam } from '../team/moving.tsx'
import { asRow } from './as-row.ts'
import { crewNowOf } from './holder.tsx'
import { CommitReviews } from './commit-reviews.tsx'
import { useGitOnIssue } from './git.tsx'
import { checkedSince, IssuePage } from './issue-page.tsx'
import { reviewHref } from './pulls.tsx'
import { changeMeans } from './means-changes.ts'
import { WebLinks } from './web-links.tsx'
import { useSendsFrom } from './sent.ts'
import { isOfTeam } from '../issues/of-team.ts'

// The page of an issue, with what the store has.

const Code = lazy(() => import('../code/screen.tsx'))
const Review = lazy(() => import('../code/review.tsx'))

function IssueTabs({ issue: { id, pulls }, view, pull }: { issue: IssueView; view: 'issue' | 'code' | 'review'; pull?: number | undefined }) {
  const review = pull ?? pulls.find((p) => p.work && (p.state === 'open' || p.state === 'draft'))?.work?.id ?? pulls.find((p) => p.work)?.work?.id
  const href = addressOf('/issue/:issue', { issue: id })
  const tabs = useGoesAway<HTMLElement>(() => activeScreen().querySelector<HTMLElement>('.issue-tabs [aria-current="page"]'))
  return (
    <nav ref={tabs} className="issue-tabs" aria-label="Pages of the issue">
      <Leads className="page-tab" href={href} current={view === 'issue'}>Issue</Leads>
      <Leads className="page-tab" href={`${href}?view=code`} current={view === 'code'}>Code</Leads>
      {review !== undefined && <Leads className="page-tab" href={reviewHref(id, review)} current={view === 'review'}>Review</Leads>}
    </nav>
  )
}

export function IssueScreen({ issue: id = '' }: ScreenProps) {
  const name = useSameIssue(id)
  return <OneIssue key={name} id={id} name={name} />
}

function OneIssue({ id, name }: { id: string; name: string }) {
  const { issue, problem } = useIssue(id)
  const [view] = useChoice('view', 'issue', ['issue', 'code', 'review'])
  const [which] = useWords('pull')
  const data = useWhichData()
  const { copy } = useBasics()
  // Its drafts go by what the window calls it, so the page shows it under that ID and no other.
  const now = useLast(issue?.id === useCalledNow(id) ? issue : undefined)
  // The window has shown by now whether there is such an issue. What comes here only waits.
  if (!now) return problem === undefined ? null : <p className="issue-quiet">{problem}</p>
  if (typeof copy === 'string' && view !== 'issue') {
    const pull = now.pulls.find((one) => one.work && String(one.work.id) === which)
    return (
      <div className="issue-screen">
        <div className="issue">
          <header className="issue-head">
            <span className="issue-id">{now.id}</span>
            <h1 className="issue-head-title"><Words>{now.title}</Words></h1>
            <IssueTabs issue={now} view={view} pull={pull?.work?.id} />
            <Notifications what={{ issue: now.id }} name={now.id} inProject={now.project !== null} />
          </header>
          <Suspense fallback={<p className="issue-quiet">Loading files…</p>}>
            {view === 'code' ? <Code id={now.id} /> : pull?.work
              ? <Review key={JSON.stringify([data, pull.work.id])} issue={now} pull={pull} work={pull.work} />
              : <p className="issue-quiet">This pull request isn’t linked to this issue.</p>}
          </Suspense>
        </div>
      </div>
    )
  }
  return <Page issue={now} name={name} />
}

const inGroup = ({ group, name }: LabelView) => (group === null ? name : `${group} › ${name}`)
const unique = (all: readonly (string | null)[]) => [...new Set(all)].filter((one) => one !== null)

export function useChoices({ team: prefix }: Pick<IssueView, 'team'>): Choices {
  const { teams, labels, projects } = useBasics()
  const rows = useRows({ team: prefix })
  return useMemo(() => {
    const team = teams.find((one) => one.prefix === prefix)
    return {
      statuses: team?.statuses ?? [],
      labels: labels.filter((one) => one.team === null || one.team === prefix),
      projects: projects.filter((one) => isOfTeam(one, prefix)),
      types: typesOf(team ? [team] : [], rows),
      areas: unique(rows.map(({ area }) => area)).sort(),
    }
  }, [teams, labels, projects, rows, prefix])
}

/** The crew, and what each of them does. Until that is known it is only who is on shift. */
function useCrewNow({ id, team }: IssueView): readonly CrewNow[] {
  const { crew } = useBasics()
  const { answer: members } = useAnswer({ window: 'crew' }, { parts: ['crew'], issues: [id] })
  return useMemo(() => crewNowOf(crew, members, team), [crew, members, team])
}

/** How long somebody worked on it so far. It goes on while somebody does. */
function useSpent(id: string): string | null {
  const answer = useLast(useAnswer({ window: { time_spent: { id } } }, { issues: [id] }).answer)
  // From when on it counts further: from the answer, and not from each draw.
  const [since, setSince] = useState<{ of: typeof answer; at: number }>()
  if (since?.of !== answer) setSince({ of: answer, at: clockNow() })
  const words = useClock((now) => {
    if (!answer || (answer.ms === 0 && !answer.counting)) return ''
    const more = answer.counting && since ? Math.max(0, now - since.at) : 0
    return lasting(now - answer.ms - more, now)
  })
  return words === '' ? null : words
}

/** The first page of the history, and so many more with each "Show older ones". */
const PAGE = 50
/** The server gives no more at once. The whole history has a screen of its own. */
const MOST_LINES = 1_000

/** Issues to tie this one to. `null` while they are looked for. */
export function useFound(typed: string, initial?: readonly FoundIssue[] | null): readonly FoundIssue[] | null {
  const store = useStore()
  const words = typed.trim()
  const [found, setFound] = useState<{ for: string; all: readonly FoundIssue[] }>()
  useEffect(() => {
    if (words === '') return
    let isOver = false
    // Not with each letter of a word.
    const timer = window.setTimeout(() => {
      find(store, words).then(
        (all) => {
          if (!isOver) setFound({ for: words, all })
        },
        () => {
          // The window says that the server is away, and nothing was found then.
          if (!isOver) setFound({ for: words, all: [] })
        },
      )
    }, 150)
    return () => {
      isOver = true
      window.clearTimeout(timer)
    }
  }, [store, words])
  const rows = useRows()
  if (words === '' && initial !== undefined) return initial
  if (words === '') return rows.filter(({ finished_at }) => finished_at === null).toSorted((one, other) => other.updated_at - one.updated_at).slice(0, 20)
  return found?.for === words ? found.all : null
}

async function find(store: Store, words: string): Promise<readonly FoundIssue[]> {
  const hits = await store.call({ search: { words, limit: 30 } })
  const ids = unique(hits.map(({ kind, id }) => (kind === 'issue' ? id : null)))
  if (ids.length === 0) return []
  const { rows } = await store.call({ window: { rows: { these: ids } } })
  return ids.flatMap((id) => rows.find((row) => row.id === id) ?? [])
}

/** The call that ties two issues, or takes that away. The other way round is the same tie, seen
    from the other issue. */
function tie(id: string, kind: TieKind | 'duplicated_by', other: string, does: 'relate' | 'unrelate') {
  const [from, name, to] =
    kind === 'blocked_by' ? [other, 'blocks', id]
    : kind === 'duplicated_by' ? [other, 'duplicate', id]
    : kind === 'duplicate_of' ? [id, 'duplicate', other]
    : [id, kind, other]
  return does === 'relate' ? { relate: { from, kind: name, to } } : { unrelate: { from, kind: name, to } }
}

/** The words of a change, exactly as they were sent. */
const wordsOf = ({ field, to }: Change) => (field === 'touches' ? (to as string[]).join('\n') : field === 'title' || field === 'description' ? (to as string) : null)

function Page({ issue, name }: { issue: IssueView; name: string }) {
  const { id } = issue
  const [comment] = useWords('comment')
  const [place] = useWords('found')
  const [line] = useWords('line')
  const criterion = place === 'done_means' && issue.done_means.find(({ id }) => String(id) === line)
  useMarkResult(/^\d+$/.test(comment) ? `.issue-said[data-key="comment ${comment}"]`
    : place === 'description' ? '.issue-page .issue-text'
    : criterion ? `.issue-page .issue-line[data-line-id="${String(criterion.id)}"]`
    : place === 'done_means' ? '.issue-page .issue-lines:has([data-line-id])'
    : place === 'title' || place === 'id' ? '.issue-page .issue-title-place' : undefined)
  const store = useStore()
  const { owner_name: owner, crew: everybody, teams, copy } = useBasics()
  const off = useNotNow()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const undoing = useUndoing()
  const saveTemplate = useSaveTemplate()
  const newIssues = useNewIssues()
  const flags = useLast(useRow(id))?.flags ?? noFlags
  const choices = useChoices(issue)
  const cycleTeam = teams.find((team) => team.prefix === issue.team)
  const git = useGitOnIssue(issue, !!cycleTeam?.repos.length)
  const crew = useCrewNow(issue)
  const [askNumber] = useWords('ask')
  const [allNames, setAllNames] = useState(false)
  const names = useMemo(() => ({ window: { named_in: { id } } }), [id])
  const expanded = allNames && issue.named_in_total > issue.named_in.length
  useEffect(() => {
    return expanded ? store.watch(names, { issues: [id], parts: ['teams'] }) : undefined
  }, [store, expanded, names, id])
  const more = useSyncExternalStore(store.subscribe, () =>
    expanded ? store.answered(names) as Answered<NamedIn[]> : undefined,
  )
  const [statusTimesOpen, setStatusTimesOpen] = useState(false)
  const statusTimesCall = useMemo(() => ({ window: { in_statuses: { id } } }), [id])
  useEffect(() => {
    if (!statusTimesOpen) return
    const existing = store.answered(statusTimesCall)
    const had = existing.answer !== undefined || existing.problem !== undefined
    const stop = store.watch(statusTimesCall, { issues: [id], parts: ['teams'] })
    // `store.watch` reuses a cached answer if no issue edit arrived; ask fresh on reopen so
    // elapsed time in the current status isn't frozen.
    if (had) askAgain(store, statusTimesCall)
    return stop
  }, [store, statusTimesOpen, statusTimesCall, id])
  const statusTimesAnswer = useSyncExternalStore(store.subscribe, () =>
    statusTimesOpen ? (store.answered(statusTimesCall) as Answered<[number, number][]>) : undefined,
  )
  const [statusTimesAt, setStatusTimesAt] = useState<{ of: typeof statusTimesAnswer; at: number }>()
  if (statusTimesAnswer?.answer !== undefined && statusTimesAt?.of !== statusTimesAnswer) {
    setStatusTimesAt({ of: statusTimesAnswer, at: clockNow() })
  }
  const allStatuses = useMemo(() => teams.flatMap(({ statuses }) => statuses), [teams])
  const [lines, setLines] = useKept('history', PAGE)
  // While more of them come, those that are there stay.
  const data = useWhichData()
  const read = useAnswer({ window: { history: { issue: id, before: null, limit: lines, by: 'everyone' } } }, { issues: [id] })
  const pageOf = useIssuePages(id)
  const linksCall = { links: { id } }
  const webLinks = useAnswer(linksCall, { issues: [id], parts: ['trash'] })
  const links = useLast(webLinks.answer, `${name} ${String(data)}`)
  const { page } = useKeptHistory(read, lines, data)
  const past = page?.lines ?? noLines
  const texts = useHistoryTexts(past, data)
  const takingBack = useTakingBack(past, page?.at, data, false)
  const { undo, question } = useHistoryUndo({ lines: past, data, off, onUndo: takingBack.onUndo })
  const spent = useSpent(id)
  const [typed, setTyped] = useState('')
  const found = useFound(typed)
  const [isMoving, setMoving] = useState(false)
  const [openFact, setOpenFact] = useState<OpenFact | null>(null)
  useScreenKeys(
    () => 'issue',
    (does) => {
      if (does === 'estimate') {
        // While a vote runs, the estimate is chosen there.
        const button = estimateButton()
        if (button) button.click()
        else runningVote()?.focus()
        return true
      }
      const fact = factKeys.find(([key]) => key === does)?.[1]
      if (fact === undefined) return false
      if (off === undefined) setOpenFact(fact)
      return true
    },
  )
  const uploads = useIssueFiles(id, issue.attachments)

  const { fields } = useFields(issue.team)
  const snoozed = useSnoozed()
  const { saving, send, onAgain, onLeave } = useSendsFrom(id, issue.comments)
  const drafts = useDrafts(id)
  const unsaved = useUnsaved()
  const writing: Writing = {
    ...drafts,
    saving,
    unsaved,
    onAgain,
    onLeave,
    writeOver: (name, text, shown) => {
      store.write(id, name, text, shown)
    },
    takeOut: (name, sent) => {
      // As it is now, and not as it was when it was sent.
      store.write(id, name, restAfter(store.drafts(id).drafts[name], sent)?.text ?? null)
    },
  }

  const addSubIssue = isBuilt('/new') ? () => {
    newIssues.opens(id, { team: issue.team, project: issue.project })
    go.to(`/new?parent=${id}`)
  } : undefined

  const pending = useRef(new Set<string>())
  const once = (place: string, start: () => Promise<unknown>) => {
    if (pending.current.has(place) || isOnItsWay(writing, place)) return
    pending.current.add(place)
    const done = () => { pending.current.delete(place) }
    void start().then(done, done)
  }
  const reaction = (to: ReactsTo) => `reaction ${String('comment' in to ? to.comment : null)} `
  const react = (to: ReactsTo, mark: string, add: boolean, then: () => void) => {
    const place = reaction(to) + mark
    const comment = 'comment' in to ? to.comment : null
    once(place, () => send(place, null, { react: { id, emoji: mark, comment, add } }, then).answer)
  }
  /** The page says itself what was saved. This is for ⌘Z, and lets the draft go. */
  const saved = (then: () => void) => (events: readonly number[] | undefined) => {
    if (events) undoing.noted(events, [id])
    then()
  }
  const edit = (change: Change, then: () => void) => {
    undoing.sent(send(change.field, wordsOf(change), { edit: [{ what: { issue: id }, changes: [withSeen(change, issue, choices)] }] }, saved(then)).answer)
  }
  const opinions = useOpinions(issue)
  const { estimate: size, estimateSaid, described, ...sized } = useSizeOfIssue({
    issue, writing, onAddSubIssue: addSubIssue, onDescription: writeDescription,
    onEstimate: (change) => {
      const { answer } = send('estimate', null, { edit: [{ what: { issue: id }, changes: [change] }] }, saved(nothing))
      undoing.sent(answer)
      return answer
    },
  })
  const had = hadOf(issue.claim)
  /** Whose claim it was when the owner was asked. Of somebody else the server hears a time that
      never was, and says no. */
  const hadBy = (whose: string | null) => (whose === null ? null : had?.crew === whose ? had : { crew: whose, since: 0 })
  const endClaim = (whose: string | null, to: string | null) => {
    const next = everybody.find(({ name }) => name === to)?.id ?? null
    // Without a number the claim would end, and nobody would get the issue.
    if (to !== null && next === null) return
    send('claim', null, { owner: { end_claim: { id, move_to: next, had: hadBy(whose) } } })
  }
  const check = (pass: boolean, text: string, then: () => void) => {
    send(checkPlace(checkedSince(issue)), text, { check: { id, had, pass, text } }, then)
  }
  /** It shows on this page, whichever of the two issues it is a change of. */
  const changeTie = (op: Extract<Op, { edit: unknown } | { edit_issue: unknown } | { relate: unknown } | { unrelate: unknown }> | { owner: Extract<OwnerOp, { not_related: unknown }> }) => {
    undoing.sent(send('ties', null, op, saved(nothing)).answer)
  }
  const parentOf = (child: string, from: string | null, to: string | null) => {
    changeTie({ edit: [{ what: { issue: child }, changes: [{ field: 'parent', from, to }] }] })
  }
  const attach = async (file: File) => {
    const { id: number, version } = await onTheirWay(store).addOne(file, toIssue(id), issue.attachments)
    return { id: number, version }
  }

  const canShowFile = isBuilt('/issue/:issue/file/:file')
  const at = { issue: id }
  const to: To = {
    room: roomHref({ issue: id }),
    ...(isBuilt('/rooms') && {
      reply: (comment: number) => {
        const target = saidKey({ comment })
        const current = store.drafts(id).drafts
        // A room and its issue share a composer. Never turn a waiting message into a reply.
        if (current['room reply']?.text !== target) {
          if (current.comment?.text || Object.keys(roomExtras).some((key) => current[key]?.text)) {
            toast({ text: 'You have a draft in this room.', note: 'Finish it before you reply.' })
          } else writing.write('room reply', target)
        }
        go.to(roomHref({ issue: id }, { comment }))
      },
    }),
    issue: (other) => addressOf('/issue/:issue', { issue: other }),
    file: (file, version) => addressOf('/issue/:issue/file/:file', { issue: id, file }) + (version === null ? '' : `?version=${String(version)}`),
    project: issue.project === null ? null : addressOf('/project/:project/:page?', { project: issue.project }),
    history: isBuilt('/issue/:issue/history') ? addressOf('/issue/:issue/history', at) : null,
    labels: isBuilt('/team/:team/settings/:page?') ? teamSettingsHref(issue.team, 'issue-fields', { setting: 'team-labels' }) : null,
  }
  /** As long as a file has no screen, its link opens it on the Mac. */
  const openFile = (event: MouseEvent) => {
    if (canShowFile || !(event.target instanceof Element)) return
    const [, file, version] = /\/file\/(\d+)(?:\?version=(\d+))?$/.exec(event.target.closest('a')?.getAttribute('href') ?? '') ?? []
    if (file === undefined) return
    event.preventDefault()
    event.stopPropagation()
    store.call({ window: { open_file: { id: Number(file), version: version === undefined ? null : Number(version) } } }).catch((why: unknown) => {
      toast({ text: 'The file wasn’t opened.', note: why instanceof Error ? why.message : String(why), wrong: true })
    })
  }
  const { row } = asRow(issue, flags, choices, crew)
  const allRows = useRows()
  const subClaims = useMemo(() => {
    const map = new Map<string, string>()
    for (const link of issue.links) {
      if (link.kind !== 'child') continue
      const sub = allRows.find(({ id: rowId }) => rowId === link.issue)
      if (sub?.claim) map.set(link.issue, sub.claim.crew)
    }
    return map
  }, [issue.links, allRows])
  const proofItems = useMemo(() => {
    if (issue.status_kind !== 'needs_check') return []
    return fitPictures(issue.attachments.flatMap((file) => {
      const latest = file.versions[0]
      return latest ? [{ key: String(file.id), sha: latest.sha, name: file.name, size: latest.size }] : []
    }))
  }, [issue.status_kind, issue.attachments])
  /** What shows the result, for whoever wants to see it beside the design. */
  const built = useMemo(() => issue.done_means.flatMap(({ text, attachment }) => {
    const its = attachment && issue.attachments.find(({ id: file }) => file === attachment.id)?.versions.find(({ version }) => version === attachment.version)
    return its && fileKind(attachment.name) === 'picture' ? [{ sha: its.sha, name: attachment.name, line: text }] : []
  }), [issue.done_means, issue.attachments])
  const filePictureUrl = usePictureUrls(proofItems, off !== undefined)

  return (
    <div className="issue-screen" onClickCapture={openFile}>
      <PagesAround value={pageOf}>
      <IssuePage
        git={git}
        reviews={<CommitReviews key={id} id={id} />}
        ask={<Ask project={issue.project} issue={id} />}
        bell={<Notifications what={{ issue: id }} name={id} inProject={issue.project !== null} />}
        tabs={typeof copy === 'string' && <IssueTabs issue={issue} view="issue" />}
        {...{ name, flags, choices, crew, spent, to, writing, off, found, uploads, openFact, subClaims }}
        filePicture={(file) => filePictureUrl(String(file.id))}
        filePlayer={(file) => {
          const latest = file.versions[0]
          if (!latest) return undefined
          return playerFor({ id: file.id, version: latest.version, name: file.name, newest: latest.version, outside: file.outside }, issue)
        }}
        statusTimes={{
          entries: statusTimesAnswer?.answer,
          fetchedAt: statusTimesAt && statusTimesAt.of === statusTimesAnswer ? statusTimesAt.at : undefined,
          allStatuses,
          loading: statusTimesOpen && !statusTimesAnswer?.answer && statusTimesAnswer?.problem === undefined,
          problem: statusTimesAnswer?.problem,
          isOpen: statusTimesOpen,
          onOpenChange: setStatusTimesOpen,
          again: () => { askAgain(store, statusTimesCall) },
        }}
        issue={more?.answer ? { ...issue, named_in: more.answer } : issue}
        moreMentions={more && { problem: more.problem, loading: !more.answer && !more.problem, again: () => { askAgain(store, names) } }}
        onAllMentions={() => { setAllNames(true) }}
        onNotRelated={(from) => { changeTie({ owner: { not_related: { from, to: id } } }) }}
        onOpenFact={setOpenFact}
        question={askNumber}
        underReport={(ask) => {
          const here = () => activeScreen().querySelector<HTMLElement>(`[data-key="ask ${String(ask.id)}"]`)
          return <Said key={askKey(ask)} inline ask={ask} crew={everybody} ownLine={here} returnTo={here}
            about={() => ({ title: issue.title, hasProject: issue.project !== null })} {...{ off, useSend, useUnsaved, useDrafts }} />
        }}
        underAnswer={(ask, isAgain, setAgain) => <ChangeAnswer key={askKey(ask)} ask={ask} crew={everybody} {...{ isAgain, setAgain, off, useSend, useUnsaved, useDrafts }}
          returnTo={() => activeScreen().querySelector<HTMLElement>(`[data-key="ask ${String(ask.id)}"]`)}
          about={() => ({ title: issue.title, hasProject: issue.project !== null })} />}
        underComment={({ attachment }) => attachment && playerFor(attachment, issue)}
        canvases={<IssueCanvases issue={id} built={built} />}
        webLinks={<WebLinks answer={links} problem={webLinks.problem} writing={writing}
          again={() => { askAgain(store, linksCall) }}
          onAdd={(address, close, restore) => {
            const url = textOf(writing, 'web link')
            const title = textOf(writing, 'link title')
            const link = { id, url: url.trim(), title: title.trim() || address.hostname }
            if (restore) {
              once('web link', () => {
                onLeave('web link')
                const { answer } = send('web link', url, { owner: { restore_shown: [{ kind: 'link', id: restore.id, event: restore.event }] } }, (back) => {
                  undoing.changed('Restored the web link.', back?.events ?? [], [id])
                  const now = store.drafts(id)
                  if (textOf(now, 'web link') !== url || textOf(now, 'link title') !== title) return
                  if (!title || title.trim() === restore.title) {
                    writing.putAway('web link', url)
                    writing.putAway('link title', title)
                  }
                  close()
                })
                undoing.sent(answer)
                return answer
              })
              return
            }
            once('web link', () => send('web link', url, { window: { add_link: link } }, () => {
              // The two fields belong together, even if only one changed while saving.
              const now = store.drafts(id)
              if (textOf(now, 'web link') !== url || textOf(now, 'link title') !== title) return
              writing.putAway('web link', url)
              writing.putAway('link title', title)
              close()
            }).answer)
          }}
          onRemove={(link) => {
            const place = placeOf('link', link)
            if (saving[place]?.state === 'refused') {
              onAgain(place)
              return
            }
            once(place, () => {
              const { answer } = send(place, null, { owner: { trash: [{ kind: 'link', id: String(link) }] } }, saved(nothing))
              undoing.sent(answer)
              return answer
            })
          }}
        />}
        history={past}
        onShowTexts={texts.show}
        isMoreHistory={past.length >= lines}
        onOlder={lines < MOST_LINES ? () => { setLines(Math.min(MOST_LINES, lines * 4)) } : undefined}
        owner={owner ?? 'You'}
        yours={{
          fields: {
            all: fields, filled: (issue.fields ?? {}) as FilledIn,
            onFill: (field, from, to, then) => {
              const op = ownEdit(row, field, from as JsonValue, to as JsonValue)
              undoing.sent(send(`own ${String(field.id)}`, typeof to === 'string' ? to : null, { edit: [op] }, saved(then)).answer)
            },
            onPick: (field, { add, remove }) => {
              const op = ownEdit(row, field, null, { add: [...add], remove: [...remove] })
              undoing.sent(send(`own ${String(field.id)}`, null, { edit: [op] }, saved(nothing)).answer)
            },
          },
          reactions: {
            refused: (to) => {
              const status = Object.entries(saving).find(([place, one]) => place.startsWith(reaction(to)) && one?.state === 'refused')?.[1]
              return status?.state === 'refused' ? status.says : undefined
            },
            onIssue: true, all: allEmoji,
            of: (to) => marksOn(issue.reactions, 'comment' in to ? to.comment : null, (emoji) => isOnItsWay(writing, reaction(to) + emoji)),
            onReact: (to, mark, then) => { react(to, mark, true, then) },
            onTakeBack: (to, mark, then) => { react(to, mark, false, then) },
          },
          snooze: {
            snoozed: snoozed.get(id) ?? null,
            onSnooze: (op) => { undoing.sent(send('snooze', null, { owner: { snooze: { ids: [id], ...op, wake: false } } }, saved(nothing)).answer) },
            onWake: () => { undoing.sent(send('snooze', null, { owner: { snooze: { ids: [id], until: null, wake: true } } }, saved(nothing)).answer) },
          },
          starts: { on: issue.starts_on, onChange: (from, to) => { edit({ field: 'starts_on', from, to }, nothing) } } }}
        planning={{ ...sized, ...opinions, beside: <>{opinions.beside}{sized.beside}</>, facts: (size !== undefined || cycleTeam?.cycles) && <PlanFacts off={off} estimate={size} estimateSaid={estimateSaid} cycle={cycleTeam?.cycles && {
          value: issue.cycle ?? null, choices: cycleChoices(cycleTeam, issue.cycle),
          onChange: (to, from) => {
            const answer = store.edit([{ what: { issue: id }, changes: [{ field: 'cycle', from, to }] }], (events) => { undoing.noted(events, [id]) })
            undoing.sent(answer)
            return answer
          },
        }} /> }}
        onEdit={(change, then) => { edit(change, change.field === 'description' ? described(then) : then) }}
        onMeans={(change, then) => {
          changeMeans({ store, issue: id, shown: issue.done_means, attach, sent: undoing.sent }, change, saved(then))
        }}
        onRestoreFile={(fileId) => {
          undoing.sent(send(placeOf('file', fileId), null, { owner: { put_back: [{ kind: 'file', id: String(fileId) }] } }, (back) => {
            if (back) undoing.noted(back.events, [id], 'Restored file from Trash.')
          }).answer)
        }}
        onAnswer={(ask, answer, then) => {
          send(answerDraft(ask), answer, { owner: { answer: { ask, answer } } }, then)
        }}
        onNotNeeded={(ask, then) => {
          send(answerDraft(ask), null, { ask_not_needed: { ask } }, then)
        }}
        onLetAnybody={() => {
          endClaim(null, null)
        }}
        onNotStuck={() => {
          edit({ field: 'not_stuck', from: issue.stuck, to: null }, nothing)
        }}
        onAccept={(text, then) => {
          check(true, text, then)
        }}
        onSendBack={(text, then) => {
          check(false, text, then)
        }}
        onComment={(text, then) => {
          send('comment', text, { comment: { id, body: text } }, then)
        }}
        onEditComment={(comment, from, now, then) => {
          undoing.sent(send(placeOf('comment', comment), now, { edit: [{ what: { comment }, changes: [{ field: 'body', from, to: now }] }] }, saved(then)).answer)
        }}
        onTrashComment={(comment) => {
          undoing.sent(send(placeOf('comment', comment), null, { owner: { trash: [{ kind: 'comment', id: String(comment) }] } }, (events) => {
            if (events) undoing.changed('Moved comment to Trash.', events, [id])
          }).answer)
        }}
        onEndClaim={(whose) => {
          endClaim(whose, null)
        }}
        onGive={(next, from) => {
          endClaim(from, next)
        }}
        onAddSubIssue={addSubIssue}
        onSearch={setTyped}
        onTie={(kind, other) => {
          if (kind === 'parent') parentOf(id, issue.parent, other)
          else if (kind === 'child') parentOf(other, null, id)
          else changeTie(tie(id, kind, other, 'relate'))
        }}
        onDuplicate={(other, status) => {
          const linked = issue.links.some((link) => link.issue === other && link.kind === 'duplicate_of')
          changeTie({ edit_issue: { id, changes: [status], duplicate: linked ? [] : [other], blocked_by: [], not_blocked_by: [] } })
        }}
        onUntie={({ kind, issue: other }: Link) => {
          if (kind === 'parent') parentOf(id, other, null)
          else if (kind === 'child') parentOf(other, id, null)
          else changeTie(tie(id, kind as TieKind | 'duplicated_by', other, 'unrelate'))
        }}
        onMoveTeam={teams.length > 1 ? () => { setMoving(true) } : undefined}
        onSaveTemplate={issue.outside ? undefined : (name) => saveTemplate(null, {
          id: 0, team: issue.team, name, shape: {
            title: issue.title, description: issue.description, done_means: issue.done_means.map((line) => line.text),
            kind: issue.type, priority: issue.priority, project: issue.project, labels: issue.labels,
            owner: issue.owners.find((name) => name === 'owner' || crewOf(everybody, issue.team).some((one) => one.name === name)) ?? null, default_for: 'nobody',
          },
        })}
        onCopyMarkdown={() => {
          copyLater(id, store.call({ window: { as_text: { id } } }))
        }}
        onCopyBrief={() => {
          copyLater(`${id} brief`, store.call({ brief: { id, part: null } }))
        }}
        onCopyBranch={() => {
          copyLater('Branch name', Promise.resolve(issue.branch_name))
        }}
        onTrash={() => {
          const entry = entryNow()
          undoing.sent(send('trash', null, { owner: { trash: [{ kind: 'issue', id, held_by: had }] } }, (events) => {
            const now = store.calledNow(id)
            if (events) undoing.changed(`Moved ${now} to Trash.`, events, [now])
            // Its page would only say that there is no such issue. Whoever has gone on stays there.
            if (entryNow() === entry && window.location.pathname === addressOf('/issue/:issue', { issue: now })) go.to(addressOf('/team/:team/issues', { team: issue.team }), { instead: true })
          }).answer)
        }}
      />
      </PagesAround>
      <HistoryTexts texts={texts} onUndo={undo} isUndoing={!!texts.line && takingBack.undoing.includes(texts.line.event)} off={off} />
      {question}
      {isMoving && <MovingTeam rows={[row]} onClose={() => { setMoving(false) }} />}
    </div>
  )
}

const noFlags: never[] = []
const noLines: never[] = []
const nothing = () => undefined

/** A change with all that the owner saw, where the page leaves that out: who had the issue when
    its status was changed, and the owners and labels that it had. */
export function withSeen(change: Change, { claim, owners, labels }: Pick<IssueView, 'claim' | 'owners' | 'labels'>, choices: Pick<Choices, 'labels'>): Change {
  const { field, from } = change
  const seen = (all: JsonValue[]) => ({ ...change, from: from ?? { add: all, remove: [] } })
  switch (field) {
    case 'status': {
      const status = statusNumber(from)
      return typeof status === 'number' && status === from ? { ...change, from: statusSeen(status, claim) } : change
    }
    case 'owners':
      return seen(owners)
    case 'labels':
      return seen(choices.labels.filter((label) => labels.includes(inGroup(label))).map(({ id }) => id))
    default:
      return change
  }
}
