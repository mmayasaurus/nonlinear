import { use, useRef, type RefObject } from 'react'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { DayRange } from '../../parts/day-pick.tsx'
import { AccountPrices, maxDays, money, priceOf, Sources, Summary, UsageUnits, usageSum, type PlanProps, type PriceField, type Unit, type Units } from './at-prices.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { Agent, Counts, NotCounting, Period, Span, Tokens as Counted } from '../usage-and-files.ts'
import { Goes } from '../goes.tsx'
import { Refused } from '../said/refused.tsx'
import { listed } from '../../parts/listed.ts'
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

export const periods: readonly { id: Period; name: string }[] = [
  ...spans, { id: 'month', name: 'This month' }, { id: 'last', name: 'Last month' }, { id: 'custom', name: 'Custom' },
]

/** How the numbers are put together. */
export type Way = 'agent' | 'program' | 'account' | 'model' | 'project' | 'issue'

export interface TokensProps extends Units {
  Price: PriceField
  planDrafts?: PlanProps['planDrafts']
  onIssueLimit?: ((limit: number) => void) | undefined
  dates?: { from: string; to: string }
  onDates?: (from: string, to: string) => void
  /** What was counted, or that nothing is. Nothing at all while it comes. */
  tokens: Counted | NotCounting | null
  tokenProblem?: string | undefined
  span: Period
  onSpan: (span: Period) => void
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
export function Tokens({ unit, onUnit, Price, planDrafts, onIssueLimit, dates, onDates, tokens, tokenProblem, span, onSpan, by, onBy, asTable, onAsTable, onCount, isTurningOn = false, onStopCounting, isTurningOff = false, refused, issueHref, shownAbove = [], off }: TokensProps) {
  // The section stays whatever is in it, and has the focus when a button in it goes.
  const today = useClock(dayAt)
  const section = useRef<HTMLElement>(null)
  const notCounting = tokens !== null && 'folders' in tokens ? tokens : null
  // Numbers for another span than the one that is chosen would stand under the wrong name.
  const counted = tokens !== null && !('folders' in tokens) && tokens.span === span ? tokens : null
  const paid = counted?.paid_in_span
  const remaining = counted?.programs.filter(({ name, counts }) => counts?.sessions && !paid?.includes(name)) ?? []
  const covered = !!paid && remaining.length > 0 && remaining.every(({ name }) => shownAbove.includes(name))
  return (
    <section aria-label="Tokens" className="tokens-all" ref={section} tabIndex={-1}>
      <div className="usage-head">
        {notCounting ? <h2>Tokens</h2> : <UsageUnits unit={unit} onUnit={onUnit} />}
        <Explained what="How tokens are counted">
          <p>AI programs measure text in <strong>tokens</strong>, which can be parts of words.</p>
          <p><strong>Read again</strong> is text a program reused from its cache.</p>
          <p><strong>Nobody in the crew</strong> includes your own usage and anything Nonlinear can’t attribute to an agent.</p>
          <p><strong>Not counted</strong> means Nonlinear couldn’t match any usage to that agent.</p>
          <p>Claude Code also uses a small model for side jobs. That isn’t in these numbers.</p>
        </Explained>
        {notCounting && <p className="usage-sub">Read and written by your agents</p>}
        {!notCounting && <Segments label="Date range" choices={periods} value={span} onChange={onSpan} />}
      </div>
      {planDrafts && <YouWereWriting {...planDrafts.writing} drop={planDrafts.drop} gone={(name, draft) => {
        if (!name.startsWith('monthly ') || (!counted && !notCounting)) return
        if (counted?.accounts.some((account) => account.counts && account.key === name.slice(8))) return
        return `a monthly plan price for ${draft.from || name.slice(8)}`
      }} />}
      {span === 'custom' && dates && onDates && !notCounting && <DayRange least={new Date('1970-01-01T00:00').getTime() > 0 ? '1970-01-01' : '1970-01-02'} most={today} maxDays={maxDays} label="Custom dates" button={<Button>Choose dates…</Button>} {...dates} begin="from" isWhole
        onChange={({ from, to }) => { if (from && to) onDates(from, to) }} />}
      <div className="usage-current">
        {counted && <Summary tokens={counted} unit={unit} covered={covered && paid.length === 0} />}
        {/* Quiet, beside what is read, and it costs no line. What was counted stays. */}
        {counted && <Goes to={section}><Button look="text" off={off} isPending={isTurningOff} onPress={() => { onStopCounting() }}>Stop counting</Button></Goes>}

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
          <AccountPrices planDrafts={planDrafts} tokens={counted} off={off} Price={Price} />
          <div className="tokens" data-unit={unit}>
            <ByDay unit={unit} days={counted.days} asTable={asTable} onAsTable={onAsTable} />
            <ByWhat onIssueLimit={onIssueLimit} unit={unit} tokens={counted} by={by} onBy={onBy} issueHref={issueHref} shownAbove={shownAbove} />
          </div>
          <div className="usage-foot">
            {unit === 'tokens' && <span className="usage-sub">{inAll(counted)}. </span>}
            Tokens listed under <strong>Read again</strong> have a separate rate and don’t count toward daily token totals.
            <Sources sources={counted.sources} earlier_prices={counted.earlier_prices} />
            {paid?.length ? ` ${listed(paid)} used a paid API key during this period.` : ''}
            {paid?.length && covered ? ' Your plans covered the remaining usage.' : ''}
          </div>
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
    : span === 'all' ? 'since the first day that was counted' : `in ${many(/^[0-9]+$/.test(span) ? Number(span) : days.length, 'day')}`
  return `${who}: ${bigInWords(all)} ${long}`
}

const EACH_DAY = 'Tokens read and written per day'

interface DayRow {
  from: string
  to: string
  up: number | null
  unknown?: string
  /** On how many of its days it was counted, if not on all of them. */
  part?: string
}

function ByDay({ unit, days, asTable, onAsTable }: { unit: Unit; days: Counted['days']; asTable: boolean; onAsTable: (asTable: boolean) => void }) {
  const prices = unit === 'prices'
  const groups = inBars(days)
  const isWeeks = groups.length !== days.length
  const bars = groups.map((group): DayRow => {
    const known = group.filter((day) => prices ? !!day.would_have_cost : day.tokens !== null).length
    const partial = prices && group.some((day) => day.would_have_cost?.partial)
    return {
      from: group[0]?.day ?? '',
      to: group.at(-1)?.day ?? '',
      up: usageSum(group, unit),
      ...(prices && !known && { unknown: group.some((day) => day.tokens !== null) ? 'Price unavailable' : 'Not counted' }),
      // A week of which only some days were counted is the sum of those, and says so.
      ...(partial ? { part: 'some prices unavailable' } : known > 0 && known < group.length && { part: `on ${String(known)} of ${String(group.length)} days` }),
    }
  })
  const label = prices ? `Estimated API cost per ${isWeeks ? 'week' : 'day'}` : isWeeks ? 'Tokens read and written per week' : EACH_DAY
  const values = bars.map(({ up }) => up ?? 0)
  const most = Math.max(0, ...values)
  const { at, top } = ticks(most)
  const last = bars.length - 1
  const isNarrow = use(Narrow)
  const isKnown = days.some((day) => day.tokens !== null || day.would_have_cost)
  return (
    <figure className="by-day" aria-label={label}>
      <figcaption>
        <strong>{label}</strong>
        {isKnown && <Button look="text" onPress={() => { onAsTable(!asTable) }}>{asTable ? 'Show as a chart' : 'Show as a table'}</Button>}
      </figcaption>
      {!isKnown ? <p className="muted">Nothing was counted on these days.</p> : asTable ? (
        <DayTable prices={prices} label={label} bars={bars} isWeeks={isWeeks} />
      ) : (
        <DayChart label={label} bars={bars} height={isNarrow ? 124 : 206} top={top} lines={at} say={prices ? money : big} up={prices ? 'estimated API cost' : 'tokens'} unknown={prices ? 'price unavailable or not counted' : isWeeks ? 'not counted in this week' : 'not counted on this day'} named={most > 0 ? [...new Set([values.indexOf(most), last])] : []} />
      )}
    </figure>
  )
}

function DayTable({ prices, label, bars, isWeeks }: { prices: boolean; label: string; bars: DayRow[]; isWeeks: boolean }) {
  const names = useClock((now) => dayNames(bars, now).join('\n')).split('\n')
  return (
    <Scroller label={label} className="by-day-table" place="usage-days">
      <Numbers label={label} heads={[{ name: isWeeks ? 'Week' : 'Day' }, { name: prices ? 'Estimated API cost' : 'Read and written', width: 190, isNumber: true }]}>
        {bars.map(({ to, up, part, unknown }, i) => (
          <tr key={to}>
            <th scope="row">{names[i]}</th>
            <td data-number>{up === null ? <span className="muted">{unknown ?? 'Not counted'}</span> : <>{prices ? money(up) : big(up)}{part !== undefined && <span className="muted">, {part}</span>}</>}</td>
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
  { id: 'project', name: 'By project' },
  { id: 'issue', name: 'By issue' },
]

const counted = [
  { name: 'Read', width: 62, isNumber: true },
  { name: 'Written', width: 68, isNumber: true },
  { name: 'Read again', width: 88, isNumber: true },
  { name: 'Sessions', width: 70, isNumber: true },
  { name: 'Estimated API cost', width: 115, isNumber: true },
]

interface ByWhatProps extends Pick<TokensProps, 'issueHref' | 'unit' | 'onIssueLimit'> {
  tokens: Counted
  by: Way
  onBy: (by: Way) => void
  shownAbove: readonly string[]
}

/** What the rows of a table add up to, to hold against the days. */
function sumOf(tokens: Counted, by: Way): number {
  if (by === 'issue') return tokens.issues.reduce((all, issue) => all + issue.tokens, 0) + (tokens.other_issues?.tokens ?? 0) + (tokens.no_issue?.tokens ?? 0)
  const rows: { counts: Counts | null }[] = { agent: [...tokens.agents, { counts: tokens.no_agent }], program: tokens.programs, account: tokens.accounts, model: tokens.models, project: tokens.projects }[by]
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

function ByWhat({ unit, tokens, by, onBy, issueHref, shownAbove, onIssueLimit }: ByWhatProps) {
  const rows: (Counted['agents'][number] | { key?: string; name: string; counts: Counts | null })[] =
    { agent: tokens.agents, program: tokens.programs, account: tokens.accounts, model: tokens.models, project: tokens.projects, issue: [] }[by]
  const isLeftOut = by !== 'issue' && rows.some(({ counts }) => counts === null)
  const name = ways.find(({ id }) => id === by)?.name ?? ''
  const head = { agent: 'Agent', program: 'Program', account: 'Account', model: 'Model', project: 'Project', issue: 'Issue' }[by]
  // Only of a program whose limits really stand above. Of one that can't be asked nothing does.
  const above = tokens.programs.filter(({ name: program, counts }) => counts === null && shownAbove.includes(program)).map(({ name: program }) => program)
  const differs = apart(tokens, by)
  return (
    <div className="by-what">
      <div className="by-what-ways">
        <Segments label="Total" choices={ways} value={by} onChange={onBy} />
      </div>
      {by === 'issue' ? <ByIssue unit={unit} tokens={tokens} issueHref={issueHref} onIssueLimit={onIssueLimit} /> : (
        <LongList key={by} label={name} rows={rows} keyOf={(row) => 'key' in row ? row.key ?? row.name : row.name} first={9} active={({ counts }) => !!counts?.sessions}>
          {(shown) => (
            <Numbers label={`${unit === 'prices' ? 'Estimated API cost' : 'Tokens'}, ${name.toLowerCase()}`} heads={[{ name: head }, ...(by === 'agent' ? [{ name: 'Model', width: 88 }] : []), ...counted]}>
              {shown.map((row) => {
                const { name, counts } = row
                const key = 'key' in row ? row.key ?? name : name
                return 'model' in row ? (
                  <tr key={key} data-key={key}>
                    <th scope="row"><Person {...row} /></th>
                    {counts && <td>{row.model === null ? <span className="muted">Unknown</span> : <Words>{row.model}</Words>}</td>}
                    <CountCells counts={counts} wide={6} />
                  </tr>
                ) : (
                  <tr key={key} data-key={key}>
                    <th scope="row"><strong><Words>{name}</Words></strong></th>
                    {by === 'account' && counts?.sessions === 0
                      ? <td colSpan={5} className="muted">No usage {tokens.span === 'all' ? 'yet' : ['7', '30', '90'].includes(tokens.span) ? `in the past ${many(tokens.days.length, 'day')}` : 'during this period'}</td>
                      : <CountCells counts={counts} wide={5} />}
                  </tr>
                )
              })}
              {by === 'agent' && tokens.no_agent && (
                <tr>
                  <th scope="row" colSpan={2}><span className="muted">Nobody in the crew</span></th>
                  <CountCells counts={tokens.no_agent} wide={5} />
                </tr>
              )}
            </Numbers>
          )}
        </LongList>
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
      <td data-number>{counts.sessions ? priceOf(counts.would_have_cost) : money(0)}</td>
    </>
  )
}

function ByIssue({ unit, tokens, issueHref, onIssueLimit }: Pick<ByWhatProps, 'unit' | 'tokens' | 'issueHref' | 'onIssueLimit'>) {
  const { other_issues, no_issue } = tokens
  const value = (issue: Pick<Counted['issues'][number], 'tokens' | 'would_have_cost'>) => unit === 'tokens' ? issue.tokens : issue.would_have_cost?.micros
  const issues = [...tokens.issues].sort((a, b) => {
    if (unit === 'prices' && a.would_have_cost && b.would_have_cost && a.would_have_cost.partial !== b.would_have_cost.partial) return a.would_have_cost.partial ? 1 : -1
    return (value(b) ?? -1) - (value(a) ?? -1)
  })
  const most = issues.reduce((high, issue) => Math.max(high, value(issue) ?? 0), 1)
  const bar = (amount: number, text: string) => <span className="token-much">
    <svg aria-hidden="true"><rect x="-4" width={`${String(amount / most * 100)}%`} height="8" rx="4" /></svg>
    <span>{text}</span>
  </span>
  const rest = [
    ...(other_issues ? [{ name: many(other_issues.issues, 'other issue'), ...other_issues }] : []),
    ...(no_issue ? [{ name: 'Not on an issue', ...no_issue }] : []),
  ]
  return (
    <LongList label="Issues" rows={issues} first={7} total={issues.length + (other_issues?.more ?? 0)}
      onMore={onIssueLimit} onFewer={onIssueLimit && (() => { onIssueLimit(7) })}>
      {(shown) => (
        <Numbers label={unit === 'prices' ? 'Estimated API cost, by issue' : 'Tokens, by issue'} heads={[{ name: 'Issue' }, { name: 'Who', width: 52 }, { name: 'Read and written', width: 124, isNumber: true }, { name: 'Sessions', width: 70, isNumber: true }, { name: 'Estimated API cost', width: unit === 'prices' ? 156 : 115, isNumber: true }]}>
          {shown.map(({ id, title, status_kind, agents, tokens: much, sessions, would_have_cost }) => (
            <tr key={id} data-key={id}>
              <th scope="row">
                <Leads href={issueHref(id)} className="token-issue">
                  <StatusMark kind={status_kind} size={16} />
                  <span className="muted">{id}</span>
                  <strong><Words>{title}</Words></strong>
                </Leads>
              </th>
              <td>{agents.length > 2 ? <span title={listed(agents.map(({ name }) => name))}>{agents.length}</span> : <Faces agents={agents} size={20} />}</td>
              <td data-number>{unit === 'tokens' ? bar(much, big(much)) : big(much)}</td>
              <td data-number>{sessions.toLocaleString('en-US')}</td>
              <td data-number>{unit === 'prices' && would_have_cost ? bar(would_have_cost.micros, priceOf(would_have_cost)) : priceOf(would_have_cost)}</td>
            </tr>
          ))}
          {rest.map(({ name, tokens: much, sessions, would_have_cost }) => (
            <tr key={name}>
              <th scope="row" colSpan={2}><span className="muted">{name}</span></th>
              <td data-number>{big(much)}</td>
              <td data-number>{sessions.toLocaleString('en-US')}</td>
              <td data-number>{priceOf(would_have_cost)}</td>
            </tr>
          ))}
        </Numbers>
      )}
    </LongList>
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
        {counted_before && <p>Previous counts will reappear when you turn counting back on.</p>}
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
