import { useMemo, useState, type ReactNode } from 'react'
import { useAnswer, useBasics, useNotNow, usePref } from '../../store/hooks.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { useToday } from '../brain/today.ts'
import { scaleOf } from '../estimates/scale.ts'
import { EstimatePick, TooBig } from '../estimates/size.tsx'
import type { PlanningOfIssue } from '../issue/props.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { endOf, suggested, Votes, votersOf, type AsksVotes } from './asking.ts'
import { VoteOver } from './over.tsx'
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
  writing: Pick<Drafting, 'drafts' | 'write' | 'putAway'>
  onAddSubIssue: (() => void) | undefined
  /** Opens the description to write in it. */
  onDescription: () => void
}

/** How big this issue is, and the votes on it, for the places that its page has for that. */
export function useSizeOfIssue({ issue, writing, onAddSubIssue, onDescription }: SizeOfIssueProps): Omit<PlanningOfIssue, 'facts'> & { estimate?: ReactNode } {
  const { id } = issue
  const basics = useBasics()
  const estimates = scaleOf(basics, issue.team)
  const off = useNotNow()
  const undoing = useUndoing()
  const say = useSaidHere(true)
  const asking = useAsksVotes()
  const crew = useMemo(() => votersOf(asking.crew, issue.team), [asking.crew, issue.team])
  const { answer } = useAnswer(estimates && { votes: { id } }, { issues: [id], parts: ['teams', 'crew'] })
  const [kept, setKept] = usePref<number>(`estimate.kept.${id}`, NONE_KEPT, isNumber)
  const [asks, setAsks] = useState(false)
  /** The description as it was when somebody went to change it, and the round that was about. */
  const [changes, setChanges] = useState<{ round: number; from: string }>()
  const running = answer?.[0]?.running ?? null
  const last = answer?.[0]?.ended[0]
  const over = running === null && last?.settled === false ? last : undefined
  if (changes && changes.from !== issue.description) {
    setChanges(undefined)
    if (over?.id === changes.round) setAsks(true)
  }
  if (!estimates) return {}

  const value = issue.estimate ?? null
  const estimate = async (to: number | null, from: number | null) => {
    const sent = say({ edit: [{ what: { issue: id }, changes: [{ field: 'estimate', from, to }] }] }, (events) => {
      if (events) undoing.noted(events, [id])
    })
    undoing.sent(sent)
    return sent
  }
  const settle = (vote: number) => {
    const sent = say({ owner: { settle_vote: { vote } } }, (events) => {
      if (events) undoing.noted(events, [id])
    })
    undoing.sent(sent)
    return sent
  }
  return {
    vote: running?.id ?? null,
    estimate: (
      <EstimatePick
        {...{ value, estimates, off, crew, asks }}
        isVotedOn={running !== null}
        suggested={suggested(crew)}
        today={asking.today}
        onAsked={() => { setAsks(false) }}
        onAsk={(vote) => asking.onAsk([id], vote)}
        onEstimate={estimate}
      />
    ),
    beside: running && (
      <VoteRuns
        {...{ estimates, crew: basics.crew, writing, off }}
        vote={running}
        onVote={(_, size, why) => say({ vote: { id, size, why } })}
        onEnd={(vote) => say({ owner: { end_vote: { vote } } })}
      />
    ),
    top: over ? (
      <VoteOver
        key={over.id}
        {...{ estimates, crew: basics.crew, off }}
        result={over.result}
        skipped={over.skipped}
        // The same number is no change, and still the vote is settled by it.
        onTake={(size) => (size === value ? settle(over.id) : estimate(size, value))}
        onLeave={() => settle(over.id)}
        onAskAgain={() => {
          if (!('apart' in over.result)) {
            setAsks(true)
            return
          }
          setChanges({ round: over.id, from: issue.description })
          onDescription()
        }}
      />
    ) : value !== null && running === null && estimates.split_above !== null && value > estimates.split_above && value !== kept && onAddSubIssue ? (
      <TooBig {...{ value, estimates, off, onAddSubIssue }} onLeave={() => { setKept(value) }} />
    ) : null,
  }
}
