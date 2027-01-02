import { useLayoutEffect, useRef, useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, Lasting, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { restKeys, useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { StartPlace } from '../../wire/StartPlace.ts'
import type { StatusView } from '../../wire/StatusView.ts'
import { doingFor } from '../crew/words.ts'
import { FolderPath } from '../said/folder-name.tsx'
import { EndClaimQuestion } from './end-claim.tsx'
import { called } from './happened.ts'
import { Face, useOwnDoing, type People } from './pieces.tsx'
import { isOnItsWay, type CrewNow, type Writing } from './props.ts'
import { SavingNote } from './saving.tsx'

interface HolderProps {
  issue: IssueView
  people: People
  /** Those of its team, for their names. */
  statuses: readonly StatusView[]
  writing: Writing
  /** When the issue returns to the owner’s lists. */
  findsAgain?: string | undefined
  onEndClaim: (whose: string) => void
  /** An issue that waits for one agent is free for any again. */
  onLetAnybody?: (() => void) | undefined
  onGive: (to: string, from: string | null) => void
  start?: StartPlace | null | undefined
}

/** The agents that can take work in `team`, with what each is doing now. */
export function crewNowOf(crew: readonly CrewView[], members: readonly CrewMember[] | undefined, team: string): CrewNow[] {
  return crew
    .filter(({ teams, teams_in_trash }) => teams.includes(team) || teams.length + teams_in_trash.length === 0)
    .map(({ id: number, name, portrait, on_shift }): CrewNow => {
      const its = members?.find((one) => one.crew.id === number)
      const onShift = its?.crew.on_shift ?? on_shift
      const doing = its && doingFor(its)
      const now = doing ? (doing.word === 'On shift' ? 'Free' : doing.words) : onShift ? 'On shift' : 'Not on shift'
      return { name, portrait, onShift, now }
    })
}

/** Retired, renamed or in other teams since the question was asked. */
const isGone = (to: string | null, crew: readonly CrewNow[]) => to !== null && !crew.some(({ name }) => name === to)

/** Neither whoever has the issue, nor whoever it waits for already. That one can get it once it is on shift. */
const canGet = (claim: IssueRow['claim'], next: IssueRow['next_for']) => ({ name, onShift }: CrewNow) =>
  name !== claim?.crew && (onShift || name !== next?.crew)

export type GiveTo = (issue: string, to: string, from: { crew: string; since: number } | null) => unknown

export function GiveIssue({ row, crew, statuses, onGive, off, label, proposed }: {
  row: IssueRow
  crew: readonly CrewNow[]
  statuses: readonly StatusView[]
  onGive: GiveTo
  label?: string
  proposed?: string
  off: string | undefined
}) {
  const { id, claim, status, status_kind: statusKind } = row
  const [asks, setAsks] = useState<{ crew: string; since: number; to: string } | null>(null)
  const [closed, setClosed] = useState(0)
  const [isPending, setPending] = useState(false)
  const anchor = useRef<HTMLSpanElement>(null)
  if (asks && (asks.crew !== claim?.crew || asks.since !== claim.since || isGone(asks.to, crew))) {
    setAsks(null)
    setClosed(closed + 1)
  }
  useLayoutEffect(() => {
    if (closed > 0) restKeys()
  }, [closed])
  const others = crew.filter(canGet(claim, row.next_for))
  if (others.length === 0) return label ? <Button off="No other agent can work on this team.">{label}</Button> : null
  const returnTo = () => label ? anchor.current?.querySelector('button') ?? null
    : anchor.current?.closest('.opened-acts')?.querySelector<HTMLElement>('a') ?? null
  const give = (to: string, from: { crew: string; since: number } | null) => {
    const answer = onGive(id, to, from)
    if (!(answer instanceof Promise)) return
    setPending(true)
    const done = () => {
      setPending(false)
    }
    answer.then(done, done)
  }
  const statusName = statuses.find((one) => one.id === status)?.name ?? 'its status'
  return (
    <span ref={anchor}>
      {proposed && claim ? (
        <Button look="primary" off={off} isPending={isPending} onPress={() => { setAsks({ crew: claim.crew, since: claim.since, to: proposed }) }}>{label}</Button>
      ) : <GiveMenu
        issue={id}
        others={others}
        returnTo={returnTo}
        button={
          label ? <Button look="text" off={off} isPending={isPending} label={`${label} ${id}`}>{label}</Button> : <Button icon="crew" off={off} isPending={isPending}>
            {claim === null ? 'Assign…' : 'Reassign…'}
          </Button>
        }
        onPick={(to) => {
          if (claim) setAsks({ crew: claim.crew, since: claim.since, to })
          else give(to, null)
        }}
      />}
      {claim && (
        <EndClaimQuestion
          ending={{ crew: claim.crew, kind: claim.kind, status: statusName, statusKind }}
          statuses={statuses}
          to={asks?.to ?? null}
          about={`${id}, ${row.title}`}
          anchor={anchor}
          isOpen={asks !== null}
          onClose={() => { setAsks(null) }}
          returnTo={returnTo}
          isPending={isPending}
          off={off}
          onYes={() => {
            if (asks) give(asks.to, { crew: asks.crew, since: asks.since })
          }}
        />
      )}
    </span>
  )
}

export interface GiveMenuProps {
  issue: string
  /** The agents that can be picked from (excluding whoever holds the issue). */
  others: readonly CrewNow[]
  onPick: (to: string) => void
  returnTo?: ReturnTo
  button: ReactElement
}

/** Menu to give an issue to an agent, on shift or not. Shared by the issue page and the Inbox. */
export function GiveMenu({ issue, others, onPick, returnTo, button }: GiveMenuProps) {
  return (
    <Menu
      label={`Assign claim on ${issue} to`}
      side="bottom start"
      width={330}
      {...(returnTo && { returnTo })}
      button={button}
      foot={`The agent keeps its current claims. If it’s on shift, it also takes ${issue}. Otherwise, ${issue} is reserved until the agent signs on.`}
    >
      <MenuSection title={`Assign claim on ${issue} to`}>
        {others.map((one) => (
          <MenuItem
            key={one.name}
            text={one.name}
            icon={<Portrait name={one.name} face={one.portrait} size={24} silent />}
            right={one.now}
            onAction={() => {
              onPick(one.name)
            }}
          >
            {one.name}
          </MenuItem>
        ))}
      </MenuSection>
    </Menu>
  )
}

/** The last one who said that it is finished. */
export function finishedBy({ comments }: IssueView) {
  return comments.findLast(({ kind }) => kind === 'resolution')
}

/** Who has it, and what you can do about that. */
export function Holder({ issue, people, statuses, writing, findsAgain, onEndClaim, onLetAnybody, onGive, start }: HolderProps) {
  const { claim, next_for: next, id, status_kind: kind } = issue
  /** The question that is open: about whose claim, and who is to get the issue instead. */
  const [asks, setAsks] = useState<{ crew: string; since: number; to: string | null } | null>(null)
  const [closed, setClosed] = useState(0)
  const [preview, setPreview] = useState<{ to: string; place: StartPlace }>()
  if (preview && (claim !== null || start?.branch !== preview.place.branch || start.folder !== preview.place.folder || start.private !== preview.place.private
    || !people.crew.some(({ name, onShift }) => name === preview.to && onShift) || ['done', 'canceled', 'duplicate', 'needs_check', 'triage'].includes(kind))) {
    setPreview(undefined)
    setClosed(closed + 1)
  }
  // It was asked about one claim. If somebody else has the issue by now, or nobody, the
  // question goes, and it never comes again by itself: a press would end another one's claim.
  // So it does if whoever was to get the issue isn't there any more: nobody would have it then.
  if (asks && (asks.crew !== claim?.crew || asks.since !== claim.since || isGone(asks.to, people.crew))) {
    setAsks(null)
    setClosed(closed + 1)
  }
  useLayoutEffect(() => {
    // Somebody may be pressing a key for what was asked.
    if (closed > 0) restKeys()
  }, [closed])
  const box = useRef<HTMLDivElement>(null)
  /** The whole box. It stays whoever has the issue, and gets the focus when its buttons go. */
  const holder = useRef<HTMLElement>(null)
  /** Whether it was ended or given from here. Then nobody is surprised that the buttons change. */
  const { did, isMine } = useOwnDoing(writing)
  const which = claim ? `${claim.crew} ${String(claim.since)}` : next ? `next ${next.crew} ${String(next.since)}` : ''
  /** The end of the claim is on its way, or whoever gets the issue. Until the server has
      answered, there is no second one. */
  const isGoing = isOnItsWay(writing, 'claim')
  const close = () => {
    setAsks(null)
  }
  const isOver = ['done', 'canceled', 'duplicate'].includes(kind)
  const others = people.crew.filter(canGet(claim, next))
  /** Only the review is left, and an agent may do it. */
  const isReview = kind === 'needs_check' && !issue.owner_accepts
  const give = !isOver && (kind !== 'needs_check' || isReview) && others.length > 0 && (
    <GiveMenu
      issue={id}
      others={others}
      returnTo={() => holder.current}
      button={<Button size="snug" isPending={isGoing || (!claim && !isReview && start === undefined)}>{claim ? 'Reassign…' : isReview ? 'Assign review…' : 'Assign…'}</Button>}
      onPick={(name) => {
        // Whoever has it would lose it. So that is asked first.
        if (claim) setAsks({ crew: claim.crew, since: claim.since, to: name })
        else if (start && !start.started && !isReview && others.some((one) => one.name === name && one.onShift)) setPreview({ to: name, place: start })
        else {
          did('claim', which)
          onGive(name, null)
        }
      }}
    />
  )
  const nobody = claim ? 'No other agent can take this claim.' : 'No agents can take this claim yet.'
  const why = !isOver && (kind !== 'needs_check' || isReview) && others.length === 0 ? nobody : undefined
  const card = (face: ReactNode, who: string, how: ReactNode, foot: string, acts?: ReactNode, note?: string) => (
    <section ref={holder} tabIndex={-1} className="issue-holder" aria-label={who}>
      <div className="issue-holder-who">
        {face}
        <div>
          <h2>{who}</h2>
          <span className="issue-note">{how}</span>
        </div>
      </div>
      {acts && (
        <Acts key={which} at={box} returnTo={() => holder.current} isOwn={() => isMine(which)}>
          {acts}
        </Acts>
      )}
      {note && <p className="issue-note">{note}</p>}
      <p className="issue-note">{foot}</p>
      <SavingNote place="claim" writing={writing} />
    </section>
  )

  // The same box whoever has it, so that it can keep the focus: a question stands beside it
  // only while somebody has the issue.
  const alone = (...of: Parameters<typeof card>) => <>{card(...of)}</>

  if (claim) {
    const { crew, since, last_heard: heard } = claim
    return (
      <>
        {card(
          <Face of={crew} people={people} size={44} />,
          claim.kind === 'check' ? `${crew} is checking this` : `Claimed by ${crew}`,
          <>
            For <Lasting since={since} />,<br />
            heard from <Ago at={heard} short />
          </>,
          `If ${crew} is inactive, the claim ends automatically after 30 minutes with activity updates or 2 hours without them. The agent’s notes stay here.`,
          <>
            <Button
              size="snug"
              isPending={isGoing}
              onPress={() => {
                setAsks({ crew, since, to: null })
              }}
            >
              End claim
            </Button>
            {give}
          </>,
          why,
        )}
        <EndClaimQuestion
          ending={{ crew, kind: claim.kind, status: issue.status, statusKind: kind }}
          statuses={statuses}
          to={asks?.to ?? null}
          about={id}
          anchor={box}
          isOpen={asks !== null}
          onClose={close}
          returnTo={() => holder.current}
          side="bottom end"
          isPending={isGoing}
          onYes={() => {
            did('claim', which)
            const to = asks?.to ?? null
            if (to === null) onEndClaim(crew)
            else onGive(to, crew)
          }}
        />
      </>
    )
  }

  /** What it starts with, before it is assigned: on an issue that is reserved too. */
  const before = preview && (
    <Dialog
      isOpen title={`Assign ${id} to ${preview.to}?`} onClose={() => { setPreview(undefined) }} returnTo={() => holder.current}
      actions={<>
        <Button onPress={() => { setPreview(undefined) }}>Cancel</Button>
        <Button look="primary" isPending={isGoing} onPress={() => {
          setPreview(undefined)
          did('claim', which)
          onGive(preview.to, null)
        }}>{`Assign to ${preview.to}`}</Button>
      </>}
    >
      <div className="git-start">
        <p>Only {preview.to} can work on this claim. When the agent runs <code>non start {id}</code>, it can use this branch and worktree.</p>
        <strong>Branch</strong>
        <FolderPath>{preview.place.branch}</FolderPath>
        <strong>Worktree</strong>
        <FolderPath>{preview.place.folder}</FolderPath>
        {!preview.place.private && <p>This repository is public. Anyone can read the branch name when it’s pushed to GitHub.</p>}
      </div>
    </Dialog>
  )
  // In Triage, and where only you can review it, no agent gets it.
  if (next && kind !== 'triage' && (kind !== 'needs_check' || isReview)) {
    return (
      <>
        {card(
          <Face of={next.crew} people={people} size={44} />,
          `Reserved for ${next.crew}`,
          <>Waiting since <When at={next.since} form="near" /></>,
          `${next.crew} gets this issue when it signs on, or sees it first when it asks for work. No other agent can claim it.`,
          <>
            {onLetAnybody && (
              <Button size="snug" isPending={isGoing} onPress={() => {
                did('claim', which)
                onLetAnybody()
              }}>Allow any agent to claim</Button>
            )}
            {give}
          </>,
        )}
        {before}
      </>
    )
  }
  const last = finishedBy(issue)
  if (kind === 'needs_check' && issue.owner_accepts && last) {
    return alone(
      <Face of={last.author} people={people} size={44} plain={last.outside || last.author_is_person} />,
      `${called(last.author)} did this`,
      <>
        Needs your review
        <br />
        since <When at={last.at} form="on" />
      </>,
      'This issue is unclaimed. Send it back to move it to “To do” with your feedback for the next agent.',
    )
  }
  const empty = (
    <span className="issue-nobody">
      <Icon name="nobody" size={26} />
    </span>
  )
  if (kind === 'triage') return alone(empty, 'Unclaimed', 'In Triage', 'Review this issue in Triage before assigning it.')
  if (isOver) return alone(empty, 'Unclaimed', 'Closed', 'Change the status to resume work.')
  if (kind === 'needs_check') {
    if (issue.owner_accepts) return alone(empty, 'Unclaimed', 'Needs your review', 'You can accept it or send it back.')
    return alone(empty, 'Unclaimed', 'Needs a check', 'An agent who didn’t work on this issue will see it when asking for work.', give || undefined, why)
  }
  return (
    <>
      {card(empty, 'Unclaimed', 'An agent can claim it', findsAgain ?? 'Agents see this issue when they ask for work. Only one can claim it.', give || undefined, why)}
      {before}
    </>
  )
}

/** The buttons of whoever has it now. When that changes they go, and the box around them gets
    the focus, so that the next key isn't for a button that means something else. */
function Acts({ at, returnTo, isOwn, children }: { at: RefObject<HTMLDivElement | null>; returnTo: ReturnTo; isOwn: () => boolean; children: ReactNode }) {
  const goes = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  return (
    <div ref={goes} className="issue-goes">
      <div ref={at} className="issue-holder-acts">
        {children}
      </div>
    </div>
  )
}
