import type { FlagKind } from '../../icons/marks.tsx'
import { Ago, When } from '../../parts/ago.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useAnswer } from '../../store/hooks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { called } from '../issue/happened.ts'
import { quotedText } from '../issue/pieces.tsx'
import { flagWhy } from './words.tsx'

/** Loads real stuck quotes, open questions, and flag timestamps on demand while the "+N" popover
    is open, falling back to `flagWhy` until the server answers or for flags that need no fetch. */
export function LiveFlagWhy({ row, kind, today }: { row: IssueRow; kind: FlagKind; today: string }) {
  if (kind === 'stuck' || kind === 'waiting_on_you') return <IssueWhy row={row} kind={kind} today={today} />
  if (kind === 'flagged') return <FlaggedWhy row={row} today={today} />
  return flagWhy(kind, row, today)
}

function IssueWhy({ row, kind, today }: { row: IssueRow; kind: 'stuck' | 'waiting_on_you'; today: string }) {
  const { answer: issue } = useAnswer({ view: { id: row.id } }, { issues: [row.id] })
  if (!issue) return flagWhy(kind, row, today)
  if (kind === 'stuck') {
    const { stuck, stuck_at: at, stuck_by: by } = issue
    if (stuck === null && at === null && by === null) return flagWhy(kind, row, today)
    return (
      <>
        {by !== null && called(by)}
        {by !== null && at !== null && ', '}
        {at !== null && <Ago at={at} short />}
        {stuck !== null && (
          <>
            {(by !== null || at !== null) && ': '}
            <Words>{quotedText(stuck)}</Words>
          </>
        )}
      </>
    )
  }
  const open = issue.asks.filter(({ answer }) => answer === null)
  const ask = open.at(-1)
  if (!ask) return flagWhy(kind, row, today)
  return (
    <>
      {ask.crew !== null ? `${called(ask.crew)} asks: ` : 'Open question: '}
      <Words>{quotedText(ask.question)}</Words>
      {open.length > 1 && ` (+${String(open.length - 1)} more)`}
    </>
  )
}

function FlaggedWhy({ row, today }: { row: IssueRow; today: string }) {
  const { answer } = useAnswer({ window: { history: { issue: row.id, before: null, limit: 20, by: 'everyone' } } }, { issues: [row.id] })
  const since = answer?.find(({ what, after }) => what === 'issue.flag' && after !== null)?.at
  if (since === undefined) return flagWhy('flagged', row, today)
  return <>You flagged this issue <When at={since} form="on" />.</>
}
