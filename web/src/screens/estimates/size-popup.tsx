import { use, useState } from 'react'
import { Popup, type Hung } from '../../parts/popup.tsx'
import type { Estimates } from '../../wire/Estimates.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { AskVote } from '../votes/ask.tsx'
import { suggested, Votes, votersOf } from '../votes/asking.ts'
import { SizeChoices } from './size.tsx'

type SizePopupProps = Hung & {
  label: string
  issues: readonly IssueRow[]
  estimates: Estimates
  /** What all of them have. `null` if they have none, or differ. */
  value: number | null
  onPick: (to: number | null) => void
}

/** The estimate of one issue or of several, from a row, a card or the bar for several. */
export function SizePopup({ issues, label, ...its }: SizePopupProps) {
  // Another issue begins with its sizes again.
  return <Inside key={issues.map(({ id }) => id).join(' ')} {...{ issues, label }} {...its} />
}

function Inside({ issues, estimates, value, onPick, label, ...hung }: SizePopupProps) {
  const votes = use(Votes)
  const [isAsking, setAsking] = useState(false)
  const crew = votes ? votersOf(votes.crew, issues[0]?.team) : []
  return (
    <Popup side="bottom start" width={isAsking ? 340 : 300} label={isAsking ? 'Ask agents to vote' : label} {...hung}>
      {(close) => isAsking && votes ? (
        <AskVote crew={crew} suggested={suggested(crew)} today={votes.today} issues={issues.length} onAsk={(vote) => votes.onAsk(issues.map(({ id }) => id), vote)} onDone={close} />
      ) : (
        <SizeChoices inMenu value={value} estimates={estimates} onAsk={crew.length > 0 ? () => { setAsking(true) } : undefined} onPick={(to) => {
          onPick(to)
          close()
        }} />
      )}
    </Popup>
  )
}
