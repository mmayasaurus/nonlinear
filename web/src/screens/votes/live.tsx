import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useAnswer, useBasics, useLast, useNotNow, usePref } from '../../store/hooks.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { Change } from '../../wire/Change.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { useToday } from '../brain/today.ts'
import { scaleOf } from '../estimates/scale.ts'
import { EstimatePick, TooBig } from '../estimates/size.tsx'
import type { PlanningOfIssue, Writing } from '../issue/props.ts'
import { SavingNote } from '../issue/saving.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { endOf, suggested, Votes, votersOf, type AsksVotes } from './asking.ts'
import { EarlierVotes, VoteOver } from './over.tsx'
import { VoteRuns } from './running.tsx'

/** Asks for votes from wherever issues are changed. */
function useAsksVotes(): AsksVotes {
  const say = useSaidHere(true)
  const { crew } = useBasics()
  const today = useToday()
  return useMemo(() => ({
    crew, today,
    onAsk: (ids, { who, until }) => say({ owner: { ask_for_vote: { ids: [...ids], who, until: endOf(until, Date.now()) } } }),
  }), [say, crew, today])
}

export function LiveVotes({ children }: { children: ReactNode }) {
  return <Votes value={useAsksVotes()}>{children}</Votes>
}

const isNumber = (value: JsonValue): value is number => typeof value === 'number'
/** No estimate is below zero. */
const NONE_KEPT = -1

interface SizeOfIssueProps {
  issue: IssueView
  writing: Writing
  /** Sends it as the page sends every field, so the page says beside it if it is refused. */
  onEstimate: (change: Change) => Promise<unknown>
  onAddSubIssue: (() => void) | undefined
  /** Opens the description to write in it. */
  onDescription: () => void
}

/** How big this issue is, and the votes on it, for the places that its page has for that. */
export function useSizeOfIssue({ issue, writing, onEstimate, onAddSubIssue, onDescription }: SizeOfIssueProps): Omit<PlanningOfIssue, 'facts'> & {
  estimate?: ReactNode
  estimateSaid?: ReactNode
  described: (then: () => void) => () => void
} {
  const { id } = issue
  const basics = useBasics()
  const estimates = scaleOf(basics, issue.team)
  const off = useNotNow()
  const undoing = useUndoing()
  const say = useSaidHere(true)
  const asking = useAsksVotes()
  const crew = useMemo(() => votersOf(asking.crew, issue.team), [asking.crew, issue.team])
  /** So many earlier rounds are wanted. The server gives ten without being asked. */
  const [earlier, setEarlier] = useState(0)
  const read = useAnswer(estimates && { votes: { id, rounds: earlier < 10 ? null : earlier + 1 } }, { issues: [id], parts: ['teams', 'crew'] })
  const votes = useLast(read.answer, id)?.issues[0]
  const [kept, setKept] = usePref<number>(`estimate.kept.${id}`, NONE_KEPT, isNumber)
  /** The round after which the agents are asked anew. `changes`: while its description is being changed for that. */
  const [asks, setAsks] = useState<number | null>(null)
  const changes = useRef<number | null>(null)
  const running = votes?.running ?? null
  const last = votes?.ended[0]
  const over = running === null && last?.settled === false ? last : undefined
  if (asks !== null && (off !== undefined || asks !== over?.id)) setAsks(null)
  const description = {
    onDescriptionClosed: () => { changes.current = null },
    /** For the `then` of a change that the owner made to the description: now the agents can be asked again. */
    described: (then: () => void) => {
      const round = changes.current
      changes.current = null
      return () => {
        then()
        if (round !== null) setAsks(round)
      }
    },
  }
  if (!estimates) return { ...description, vote: null }

  const value = issue.estimate ?? null
  const change = (to: number | null, from: number | null): Change => ({ field: 'estimate', from, to })
  const noted = (events: readonly number[] | undefined) => { if (events) undoing.noted(events, [id]) }
  const settle = (vote: number) => {
    const sent = say({ owner: { settle_vote: { vote } } }, noted)
    undoing.sent(sent)
    return sent
  }
  const take = (size: number) => {
    // The same number is no change, and still the vote is settled by it.
    const sent = size === value && over ? settle(over.id) : say({ edit: [{ what: { issue: id }, changes: [change(size, value)] }] }, noted)
    undoing.sent(sent)
    return sent
  }
  const above = over ? 1 : 0
  const earlierRounds = (
    <EarlierVotes
      {...{ estimates, crew: basics.crew }}
      folds={!over}
      rounds={votes?.ended.slice(above) ?? []}
      all={(votes?.rounds ?? above) - above}
      onWant={setEarlier}
      isLoading={!read.answer && !read.problem}
      problem={read.problem}
    />
  )
  return {
    ...description,
    vote: votes === undefined ? undefined : running?.id ?? null,
    estimate: (
      <EstimatePick
        {...{ value, estimates, off, crew }}
        asks={asks !== null}
        isVotedOn={running !== null}
        suggested={suggested(crew)}
        today={asking.today}
        onAsked={() => { setAsks(null) }}
        onAsk={(vote) => asking.onAsk([id], vote)}
        onEstimate={(to, from) => onEstimate(change(to, from))}
      />
    ),
    estimateSaid: (
      <>
        <SavingNote place="estimate" writing={writing} />
        {votes === undefined && read.problem !== undefined && <Refused what="Couldn’t load the votes.">{read.problem}</Refused>}
      </>
    ),
    beside: (
      <>
        {running && (
          <VoteRuns
            {...{ estimates, crew: basics.crew, writing, off }}
            vote={running}
            onVote={(_, size, why) => say({ vote: { id, size, why } })}
            onEnd={(vote) => say({ owner: { end_vote: { vote } } })}
          />
        )}
        {!over && earlierRounds}
      </>
    ),
    top: over ? (
      <VoteOver
        key={over.id}
        {...{ estimates, crew: basics.crew, off }}
        result={over.result}
        skipped={over.skipped}
        onTake={take}
        onLeave={() => settle(over.id)}
        onAskAgain={crew.length === 0 ? undefined : () => {
          if ('apart' in over.result) {
            changes.current = over.id
            onDescription()
          } else setAsks(over.id)
        }}
        earlier={earlierRounds}
      />
    ) : value !== null && running === null && estimates.split_above !== null && value > estimates.split_above && value !== kept && onAddSubIssue ? (
      <TooBig {...{ value, estimates, off, onAddSubIssue }} onLeave={() => { setKept(value) }} />
    ) : null,
  }
}
