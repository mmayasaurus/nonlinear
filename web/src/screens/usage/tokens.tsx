import { use, useRef, type RefObject } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { Agent, Counts, NotCounting, Span, Tokens as Counted } from '../usage-and-files.ts'
import { Goes } from '../goes.tsx'
import { Refused } from '../said/refused.tsx'
import { few, listed } from '../../parts/listed.ts'
import { DayChart } from './day-chart.tsx'
import { dayNames } from './days.ts'
import { Explained } from './explained.tsx'
import { Narrow } from './narrow.ts'
import { NotYet, Numbers } from './numbers.tsx'
import { Faces } from './plans.tsx'
import { big, bigInWords, inBars, many, sum, ticks } from './words.ts'

export const spans: readonly { id: Span; name: string }[] = [
  { id: '7', name: '7 days' },
  { id: '30', name: '30 days' },
  { id: '90', name: '90 days' },
  { id: 'all', name: 'All' },
]

/** How the numbers are put together. */
export type Way = 'agent' | 'program' | 'account' | 'model' | 'issue'

export interface TokensProps {
  /** What was counted, or that nothing is. Nothing at all while it comes. */
  tokens: Counted | NotCounting | null
  tokenProblem?: string | undefined
  span: Span
  onSpan: (span: Span) => void
  by: Way
  onBy: (by: Way) => void
  /** The days as a table, or else as a chart. */
  asTable: boolean
  onAsTable: (asTable: boolean) => void
  /** The owner turns counting on. */
  onCount: () => void
  /** It is being turned on. */
  isTurningOn?: boolean
  /** The owner turns counting off again. What was counted stays. */
  onStopCounting: () => void
  /** It is being turned off. */
  isTurningOff?: boolean
  /** Why the server didn't turn it on or off. */
  refused?: string | undefined
  /** Leads to an issue. */
  issueHref: (id: string) => string
  /** The programs whose plans stand above with their limits. */
  shownAbove?: readonly string[]
  off?: string | undefined
}

/** What the agents read and wrote. */
export function Tokens({ tokens, tokenProblem, span, onSpan, by, onBy, asTable, onAsTable, onCount, isTurningOn = false, onStopCounting, isTurningOff = false, refused, issueHref, shownAbove = [], off }: TokensProps) {
  // The section stays whatever is in it, and has the focus when a button in it goes.
  const section = useRef<HTMLElement>(null)
  const notCounting = tokens !== null && 'folders' in tokens ? tokens : null
  // Numbers for another span than the one that is chosen would stand under the wrong name.
  const counted = tokens !== null && !('folders' in tokens) && tokens.span === span ? tokens : null
  return (
    <section aria-label="Tokens" className="tokens-all" ref={section} tabIndex={-1}>
      <div className="usage-head">
        <h2>Tokens</h2>
        <Explained what="How tokens are counted">
          <p>AI programs measure text in <strong>tokens</strong>, which can be parts of words.</p>
          <p><strong>Read again</strong> is text a program reused from its cache.</p>
          <p><strong>Nobody in the crew</strong> includes your own usage and anything Nonlinear can’t attribute to an agent.</p>
          <p><strong>Not counted</strong> means Nonlinear couldn’t match any usage to that agent.</p>
          <p>Claude Code also uses a small model for side jobs. That isn’t in these numbers.</p>
        </Explained>
        <p className="usage-sub">{counted ? inAll(counted) : notCounting && 'Read and written by your agents'}</p>
        {/* Quiet, beside what is read, and it costs no line. What was counted stays. */}
        {counted && <Goes to={section}><Button look="text" off={off} isPending={isTurningOff} onPress={() => { onStopCounting() }}>Stop counting</Button></Goes>}
        {!notCounting && <Segments label="How far back" choices={spans} value={span} onChange={onSpan} />}
      </div>
      {refused !== undefined && <Refused>{refused}</Refused>}
      {tokenProblem && <Refused what="Couldn’t load token counts.">{tokenProblem}</Refused>}
      {notCounting ? <NotCounted {...notCounting} onCount={onCount} isTurningOn={isTurningOn} off={off} section={section} /> : !counted ? !tokenProblem && <NotYet off={off} /> : (
        <>
          {counted.is_reading && (
            <p className="muted">
              {/* Only this is said aloud, and once. How far it is changes every two seconds. */}
              <span role="status">Older files are still being read, so these numbers will grow.</span>
              {counted.files && ` ${counted.files.read.toLocaleString('en-US')} of ${many(counted.files.of, 'file')} ${counted.files.of === 1 ? 'is' : 'are'} read.`}
            </p>
          )}
          <div className="tokens">
            <ByDay days={counted.days} asTable={asTable} onAsTable={onAsTable} />
            <ByWhat tokens={counted} by={by} onBy={onBy} issueHref={issueHref} shownAbove={shownAbove} />
          </div>
          <p className="usage-foot">
            Daily totals exclude tokens read again.
            {counted.would_have_cost !== null && <> At the prices for paid keys this would have been {dollars(counted.would_have_cost.dollars)}. {unpriced(counted.would_have_cost.without)}{paid(counted.paid_in_span)}</>}
          </p>
        </>
      )}
    </section>
  )
}

/** "Read and written by your agents on Claude and Codex: 16.6 million in 30 days". A day that
    wasn't counted is no day with nothing, so the sum says how many days it is of. */
function inAll({ days, counted_programs, span, no_agent }: Counted): string {
  // What the owner's own sessions took is in these numbers too.
  const who = `Read and written${no_agent ? '' : ' by your agents'}${counted_programs.length === 0 ? '' : ` on ${listed(counted_programs)}`}`
  const all = sum(days.map((day) => day.tokens))
  if (all === null) return who
  const known = days.filter((day) => day.tokens !== null).length
  const long = known < days.length ? `on the ${many(known, 'day')} that ${known === 1 ? 'was' : 'were'} counted, of ${days.length.toLocaleString('en-US')}`
    : span === 'all' ? 'since the first day that was counted' : `in ${span} days`
  return `${who}: ${bigInWords(all)} ${long}`
}

function dollars(much: number): string {
  if (much > 0 && much < 1) return 'less than $1'
  return `$${Math.round(much).toLocaleString('en-US')}`
}

/** What isn't in that sum. It can be only a part of what a model read and wrote. */
function unpriced(models: readonly string[]): string {
  return models.length === 0 ? '' : `Some usage for ${few(models)} is excluded because the price is unknown. `
}

/** Who was paid for at any time in the span. Who is paid for now says nothing about last week.
    If the server can't know, nothing is said. */
function paid(programs: readonly string[] | null): string {
  if (programs === null) return ''
  if (programs.length === 0) return 'Your plans covered this usage. You didn’t pay extra.'
  return `${listed(programs)} ran on a paid key in this time, so that part was paid. The rest is in your plans.`
}

const EACH_DAY = 'Tokens read and written per day'

interface DayRow {
  from: string
  to: string
  up: number | null
  /** On how many of its days it was counted, if not on all of them. */
  part?: string
}

function ByDay({ days, asTable, onAsTable }: { days: Counted['days']; asTable: boolean; onAsTable: (asTable: boolean) => void }) {
  const groups = inBars(days)
  const isWeeks = groups.length !== days.length
  const bars = groups.map((group): DayRow => {
    const known = group.filter(({ tokens }) => tokens !== null).length
    return {
      from: group[0]?.day ?? '',
      to: group.at(-1)?.day ?? '',
      up: sum(group.map(({ tokens }) => tokens)),
      // A week of which only some days were counted is the sum of those, and says so.
      ...(known > 0 && known < group.length && { part: `on ${String(known)} of ${String(group.length)} days` }),
    }
  })
  const label = isWeeks ? 'Tokens read and written per week' : EACH_DAY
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
        {isKnown && <Button look="text" onPress={() => { onAsTable(!asTable) }}>{asTable ? 'Show as a chart' : 'Show as a table'}</Button>}
      </figcaption>
      {!isKnown ? <p className="muted">Nothing was counted on these days.</p> : asTable ? (
        <DayTable label={label} bars={bars} isWeeks={isWeeks} />
      ) : (
        <DayChart label={label} bars={bars} height={isNarrow ? 124 : 206} top={top} lines={at} say={big} up="tokens" unknown={isWeeks ? 'not counted in this week' : 'not counted on this day'} named={most > 0 ? [...new Set([values.indexOf(most), last])] : []} />
      )}
    </figure>
  )
}

function DayTable({ label, bars, isWeeks }: { label: string; bars: DayRow[]; isWeeks: boolean }) {
  const names = useClock((now) => dayNames(bars, now).join('\n')).split('\n')
  return (
    <Scroller label={label} className="by-day-table" place="usage-days">
      <Numbers label={label} heads={[{ name: isWeeks ? 'Week' : 'Day' }, { name: 'Read and written', width: 190, isNumber: true }]}>
        {bars.map(({ to, up, part }, i) => (
          <tr key={to}>
            <th scope="row">{names[i]}</th>
            <td data-number>{up === null ? <span className="muted">Not counted</span> : <>{big(up)}{part !== undefined && <span className="muted">, {part}</span>}</>}</td>
          </tr>
        )).reverse()}
      </Numbers>
    </Scroller>
  )
}

export const ways: readonly { id: Way; name: string }[] = [
  { id: 'agent', name: 'By agent' },
  { id: 'program', name: 'By program' },
  { id: 'account', name: 'By account' },
  { id: 'model', name: 'By model' },
  { id: 'issue', name: 'By issue' },
]

const counted = [
  { name: 'Read', width: 62, isNumber: true },
  { name: 'Written', width: 68, isNumber: true },
  { name: 'Read again', width: 88, isNumber: true },
  { name: 'Sessions', width: 72, isNumber: true },
]

interface ByWhatProps extends Pick<TokensProps, 'issueHref'> {
  tokens: Counted
  by: Way
  onBy: (by: Way) => void
  shownAbove: readonly string[]
}

/** What the rows of a table add up to, to hold against the days. */
function sumOf(tokens: Counted, by: Way): number {
  if (by === 'issue') return tokens.issues.reduce((all, issue) => all + issue.tokens, 0) + (tokens.other_issues?.tokens ?? 0) + (tokens.no_issue?.tokens ?? 0)
  const rows: { counts: Counts | null }[] = { agent: [...tokens.agents, { counts: tokens.no_agent }], program: tokens.programs, account: tokens.accounts, model: tokens.models }[by]
  return rows.reduce((all, { counts }) => all + (counts ? counts.read + counts.written : 0), 0)
}

/** The sum of the days and the sum of a table can differ: a session that belongs to no agent,
    for example. Then the page says by how much, instead of showing two sums without a word. */
function apart(tokens: Counted, by: Way): string {
  const days = sum(tokens.days.map((day) => day.tokens))
  const table = sumOf(tokens, by)
  if (days === null || bigInWords(days) === bigInWords(table)) return ''
  return `The days add up to ${bigInWords(days)} and this table to ${bigInWords(table)}: ${bigInWords(Math.abs(days - table))} ${table < days ? 'less' : 'more'}.`
}

function ByWhat({ tokens, by, onBy, issueHref, shownAbove }: ByWhatProps) {
  const rows: { key?: string; name: string; counts: Counts | null }[] = { agent: tokens.agents, program: tokens.programs, account: tokens.accounts, model: tokens.models, issue: [] }[by]
  const isLeftOut = by !== 'issue' && rows.some(({ counts }) => counts === null)
  const name = ways.find(({ id }) => id === by)?.name ?? ''
  const head = { agent: 'Agent', program: 'Program', account: 'Account', model: 'Model', issue: 'Issue' }[by]
  // Only of a program whose limits really stand above. Of one that can't be asked nothing does.
  const above = tokens.programs.filter(({ name: program, counts }) => counts === null && shownAbove.includes(program)).map(({ name: program }) => program)
  const differs = apart(tokens, by)
  return (
    <div className="by-what">
      <div className="by-what-ways">
        <Segments label="Total" choices={ways} value={by} onChange={onBy} />
      </div>
      {by === 'issue' ? <ByIssue tokens={tokens} issueHref={issueHref} /> : (
        <Numbers label={`Tokens, ${name.toLowerCase()}`} heads={[{ name: head }, ...(by === 'agent' ? [{ name: 'Model', width: 88 }] : []), ...counted]}>
          {by === 'agent'
            ? (
              <>
                {tokens.agents.map((agent) => (
                  <tr key={agent.name}>
                    <th scope="row"><Person {...agent} /></th>
                    {agent.counts && <td>{agent.model === null ? <span className="muted">Unknown</span> : <Words>{agent.model}</Words>}</td>}
                    <CountCells counts={agent.counts} wide={5} />
                  </tr>
                ))}
                {tokens.no_agent && (
                  <tr>
                    <th scope="row" colSpan={2}><span className="muted">Nobody in the crew</span></th>
                    <CountCells counts={tokens.no_agent} wide={4} />
                  </tr>
                )}
              </>
            )
            : rows.map(({ key, name: row, counts }) => (
              <tr key={key ?? row}>
                <th scope="row"><strong><Words>{row}</Words></strong></th>
                {by === 'account' && counts?.sessions === 0
                  ? <td colSpan={4} className="muted">Nothing {tokens.span === 'all' ? 'until now' : `in these ${tokens.span} days`}</td>
                  : <CountCells counts={counts} wide={4} />}
              </tr>
            ))}
        </Numbers>
      )}
      <p className="usage-foot">
        {tokens.counted_programs.length === 0 ? 'Nonlinear isn’t reading any program’s files.'
          // An agent that isn't counted can run on one of these too: then this isn't why. What it
          // means there is behind the "i". A longer line would push the last one out of sight.
          : `${isLeftOut && by !== 'agent' ? 'Not counted: only' : 'Only'} the files of ${listed(tokens.counted_programs)} are read.`}
        {above.length > 0 && ` The ${above.length === 1 ? 'plan' : 'plans'} of ${listed(above)} ${above.length === 1 ? 'is' : 'are'} shown above.`}
        {differs !== '' && ` ${differs}`}
        {tokens.missing.map(({ program, not_read, not_understood }) => {
          const lacks = [not_read > 0 && many(not_read, 'file or folder', 'files or folders'), not_understood > 0 && many(not_understood, 'line')].filter((one) => one !== false)
          return ` ${listed(lacks)} of ${program} couldn’t be read, so its numbers can be too low.`
        })}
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

type NotCountedProps = NotCounting & Pick<TokensProps, 'onCount' | 'isTurningOn' | 'off'> & { section: RefObject<HTMLElement | null> }

/** Nothing is read before the owner says so, and this says what would be. */
function NotCounted({ folders, counted_before, onCount, isTurningOn, off, section }: NotCountedProps) {
  const programs = listed(folders.map(({ program }) => program))
  return (
    <div className="not-counted">
      <div>
        <h3>{counted_before ? 'Counting is off' : 'Nothing is counted yet'}</h3>
        {counted_before && <p>Previous counts are saved and will reappear when you turn counting back on.</p>}
        {folders.length === 0 ? (
          <p>Nonlinear couldn’t find session files in the locations it checks for your programs. There’s nothing to count yet.</p>
        ) : (
          <p>
            {programs} {folders.length === 1 ? 'writes' : 'write'} down every session in files on this Mac. Nonlinear can count
            from them how much each agent read and wrote, and for which issue. It keeps only the numbers, never what was said,
            and nothing leaves this Mac.
          </p>
        )}
        <Goes to={section}><Button look="primary" off={off} isPending={isTurningOn} onPress={() => { onCount() }}>Turn on token counting</Button></Goes>
      </div>
      {folders.length > 0 && (
        <div>
          <h4>These folders are read, and nothing in them is changed</h4>
          <dl>
            {folders.map(({ program, folder }) => (
              <div key={folder}><dt>{program}</dt><dd><code>{folder}</code></dd></div>
            ))}
          </dl>
        </div>
      )}
    </div>
  )
}
