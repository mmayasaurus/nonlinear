import { use, useState } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { Agent, Counts, NotCounting, Span, Tokens as Counted } from '../usage-and-files.ts'
import { DayChart } from './day-chart.tsx'
import { dayNames } from './days.ts'
import { Narrow } from './narrow.ts'
import { Numbers } from './numbers.tsx'
import { Faces } from './plans.tsx'
import { big, bigInWords, inBars, listed, many, sum, ticks } from './words.ts'

export const spans: readonly { id: Span; name: string }[] = [
  { id: '7', name: '7 days' },
  { id: '30', name: '30 days' },
  { id: '90', name: '90 days' },
  { id: 'all', name: 'All' },
]

export interface TokensProps {
  /** What was counted, or that nothing is. Nothing at all while it comes. */
  tokens: Counted | NotCounting | null
  span: Span
  onSpan: (span: Span) => void
  /** The owner turns counting on. */
  onCount: () => void
  /** It is being turned on. */
  isTurningOn?: boolean
  /** Leads to an issue. */
  issueHref: (id: string) => string
  off?: string | undefined
}

/** What the agents read and wrote. */
export function Tokens({ tokens, span, onSpan, onCount, isTurningOn = false, issueHref, off }: TokensProps) {
  if (!tokens) {
    return (
      <section aria-label="Tokens">
        <div className="usage-head"><h2>Tokens</h2></div>
        <p className="muted">Counting…</p>
      </section>
    )
  }
  if ('folders' in tokens) return <NotCounted {...tokens} onCount={onCount} isTurningOn={isTurningOn} off={off} />
  const all = sum(tokens.days.map((day) => day.tokens))
  const long = span === 'all' ? 'since the first day that was counted' : `in ${span} days`
  return (
    <section aria-label="Tokens">
      <div className="usage-head">
        <h2>Tokens</h2>
        <p className="usage-sub">
          Pieces of words that your agents on {listed(tokens.counted_programs)} read and wrote
          {all !== null && `: ${bigInWords(all)} ${long}`}
        </p>
        <Segments label="How far back" choices={spans} value={span} onChange={onSpan} />
      </div>
      {tokens.is_reading && <p className="muted" role="status">Older files are still being read, so these numbers will grow.</p>}
      <div className="tokens">
        <ByDay days={tokens.days} />
        <ByWhat tokens={tokens} issueHref={issueHref} />
      </div>
      <p className="usage-foot">
        Read again is text kept from a moment before. The days leave it out.
        {tokens.would_have_cost !== null && <> At the prices for paid keys this would have been {dollars(tokens.would_have_cost)}. {paid(tokens.paid_programs)}</>}
      </p>
    </section>
  )
}

function dollars(much: number): string {
  if (much > 0 && much < 1) return 'less than $1'
  return `$${Math.round(much).toLocaleString('en-US')}`
}

function paid(programs: readonly string[]): string {
  if (programs.length === 0) return 'You didn’t pay that: it is in your plans.'
  return `Only ${listed(programs)} ${programs.length === 1 ? 'is' : 'are'} paid for that way now. The rest is in your plans.`
}

const EACH_DAY = 'Read and written, each day'

function ByDay({ days }: { days: Counted['days'] }) {
  const [asTable, setAsTable] = useState(false)
  const groups = inBars(days)
  const bars = groups.map((group) => ({
    from: group[0]?.day ?? '',
    to: group.at(-1)?.day ?? '',
    up: sum(group.map(({ tokens }) => tokens)),
  }))
  const label = groups.length === days.length ? EACH_DAY : 'Read and written, each week'
  const values = bars.map(({ up }) => up ?? 0)
  const most = Math.max(0, ...values)
  const { at, top } = ticks(most)
  const last = bars.length - 1
  const isNarrow = use(Narrow)
  const isKnown = bars.some(({ up }) => up !== null)
  return (
    <figure className="by-day" aria-label={label}>
      <figcaption>
        <strong>{label}</strong>
        {isKnown && <Button look="text" onPress={() => { setAsTable(!asTable) }}>{asTable ? 'Show as a chart' : 'Show as a table'}</Button>}
      </figcaption>
      {!isKnown ? <p className="muted">Nothing was counted on these days.</p> : asTable ? (
        <DayTable label={label} bars={bars} />
      ) : (
        <DayChart label={label} bars={bars} height={isNarrow ? 124 : 206} top={top} lines={at} say={big} up="tokens" named={most > 0 ? [...new Set([values.indexOf(most), last])] : []} />
      )}
    </figure>
  )
}

function DayTable({ label, bars }: { label: string; bars: { from: string; to: string; up: number | null }[] }) {
  const names = useClock((now) => dayNames(bars, now).join('\n')).split('\n')
  return (
    <Scroller label={label} className="by-day-table">
      <Numbers label={label} heads={[{ name: bars.length > 0 && bars[0]?.from !== bars[0]?.to ? 'Week' : 'Day' }, { name: 'Read and written', width: 130, isNumber: true }]}>
        {bars.map(({ to, up }, i) => (
          <tr key={to}>
            <th scope="row">{names[i]}</th>
            <td data-number>{up === null ? <span className="muted">Not known</span> : big(up)}</td>
          </tr>
        )).reverse()}
      </Numbers>
    </Scroller>
  )
}

const ways = [
  { id: 'agent', name: 'By agent' },
  { id: 'program', name: 'By program' },
  { id: 'model', name: 'By model' },
  { id: 'issue', name: 'By issue' },
] as const
type Way = (typeof ways)[number]['id']

const counted = [
  { name: 'Read', width: 62, isNumber: true },
  { name: 'Written', width: 68, isNumber: true },
  { name: 'Read again', width: 88, isNumber: true },
  { name: 'Sessions', width: 72, isNumber: true },
]

function ByWhat({ tokens, issueHref }: { tokens: Counted; issueHref: (id: string) => string }) {
  const [by, setBy] = useState<Way>('agent')
  const rows = { agent: tokens.agents, program: tokens.programs, model: tokens.models, issue: [] }[by]
  const isLeftOut = by !== 'issue' && rows.some(({ counts }) => counts === null)
  const name = ways.find(({ id }) => id === by)?.name ?? ''
  return (
    <div className="by-what">
      <div className="by-what-ways">
        <Segments label="Put together" choices={ways} value={by} onChange={setBy} />
      </div>
      {by === 'issue' ? <ByIssue tokens={tokens} issueHref={issueHref} /> : (
        <Numbers label={`Tokens, ${name.toLowerCase()}`} heads={[{ name: name.replace('By a', 'A').replace('By p', 'P').replace('By m', 'M') }, ...(by === 'agent' ? [{ name: 'Model', width: 88 }] : []), ...counted]}>
          {by === 'agent'
            ? tokens.agents.map((agent) => (
              <tr key={agent.name}>
                <th scope="row"><Person {...agent} /></th>
                {agent.counts && <td>{agent.model ?? <span className="muted">Not known</span>}</td>}
                <CountCells counts={agent.counts} wide={5} />
              </tr>
            ))
            : rows.map(({ name: row, counts }) => (
              <tr key={row}>
                <th scope="row"><strong>{row}</strong></th>
                <CountCells counts={counts} wide={4} />
              </tr>
            ))}
        </Numbers>
      )}
      <p className="usage-foot">
        {isLeftOut ? 'Not counted: only' : 'Only'} the files of {listed(tokens.counted_programs)} are read.
        {isLeftOut && ' The other plans are shown above.'}
      </p>
    </div>
  )
}

export function Person({ name, portrait }: Agent) {
  return (
    <span className="person">
      <Portrait name={name} face={portrait} size={20} silent />
      <strong><Words>{name}</Words></strong>
    </span>
  )
}

function CountCells({ counts, wide }: { counts: Counts | null; wide: number }) {
  if (!counts) return <td colSpan={wide} className="muted">Not counted</td>
  return (
    <>
      <td data-number>{big(counts.read)}</td>
      <td data-number>{big(counts.written)}</td>
      <td data-number>{big(counts.read_again)}</td>
      <td data-number>{counts.sessions.toLocaleString('en-US')}</td>
    </>
  )
}

function ByIssue({ tokens, issueHref }: { tokens: Counted; issueHref: (id: string) => string }) {
  const { issues, other_issues, no_issue } = tokens
  const most = Math.max(1, ...issues.map((issue) => issue.tokens))
  const rest = [
    ...(other_issues ? [{ name: many(other_issues.issues, 'other issue'), ...other_issues }] : []),
    ...(no_issue ? [{ name: 'Not on an issue', ...no_issue }] : []),
  ]
  return (
    <Numbers label="Tokens, by issue" heads={[{ name: 'Issue' }, { name: 'Who', width: 52 }, { name: 'Read and written', width: 124 }, { name: 'Sessions', width: 72, isNumber: true }]}>
      {issues.map(({ id, title, status_kind, agents, tokens: much, sessions }) => (
        <tr key={id}>
          <th scope="row">
            <Leads href={issueHref(id)} className="token-issue">
              <StatusMark kind={status_kind} size={16} />
              <span className="muted">{id}</span>
              <strong><Words>{title}</Words></strong>
            </Leads>
          </th>
          <td>{agents.length > 2 ? <span title={listed(agents.map(({ name }) => name))}>{agents.length}</span> : <Faces agents={agents} size={20} />}</td>
          <td>
            <span className="token-much">
              <svg aria-hidden="true"><rect x="-4" width={`${String((much / most) * 100)}%`} height="8" rx="4" /></svg>
              <span>{big(much)}</span>
            </span>
          </td>
          <td data-number>{sessions.toLocaleString('en-US')}</td>
        </tr>
      ))}
      {rest.map(({ name, tokens: much, sessions }) => (
        <tr key={name}>
          <th scope="row" colSpan={2}><span className="muted">{name}</span></th>
          <td data-number>{big(much)}</td>
          <td data-number>{sessions.toLocaleString('en-US')}</td>
        </tr>
      ))}
    </Numbers>
  )
}

/** Nothing is read before the owner says so, and this says what would be. */
function NotCounted({ folders, onCount, isTurningOn, off }: NotCounting & Pick<TokensProps, 'onCount' | 'isTurningOn' | 'off'>) {
  const programs = listed(folders.map(({ program }) => program))
  return (
    <section aria-label="Tokens">
      <div className="usage-head">
        <h2>Tokens</h2>
        <p className="usage-sub">Pieces of words that your agents read and wrote</p>
      </div>
      <div className="not-counted">
        <div>
          <h3>Nothing is counted yet</h3>
          <p>
            {programs} {folders.length === 1 ? 'writes' : 'write'} down every session in files on this Mac. Nonlinear can count
            from them how much each agent read and wrote, and for which issue. It keeps only the numbers, never what was said,
            and nothing leaves this Mac.
          </p>
          <Button look="primary" off={off} isPending={isTurningOn} onPress={onCount}>Turn on counting tokens</Button>
        </div>
        <div>
          <h4>These folders are read, and nothing in them is changed</h4>
          <dl>
            {folders.map(({ program, folder }) => (
              <div key={folder}><dt>{program}</dt><dd><code>{folder}</code></dd></div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  )
}
