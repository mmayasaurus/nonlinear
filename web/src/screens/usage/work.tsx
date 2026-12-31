import { use, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Leads, TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Segments } from '../../parts/segments.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { Refused } from '../said/refused.tsx'
import type { Behind, Span, WorkDay, WorkNow, WorkStats } from '../usage-and-files.ts'
import { DayChart } from './day-chart.tsx'
import { dayNames } from './days.ts'
import { Narrow } from './narrow.ts'
import { Count, NotYet, Numbers } from './numbers.tsx'
import { Person, spans } from './tokens.tsx'
import { UsageFrame, type UsageLinks } from './usage.tsx'
import { hours, inBars, many, took, within } from './words.ts'

export interface UsageWorkProps extends UsageLinks {
  /** Nothing while it comes, as with `stats`. */
  now: WorkNow | null
  stats: WorkStats | null
  trouble?: { message: string; retry: () => void } | undefined
  projectHref?: ((project: number) => string) | undefined
  span: Span
  onSpan: (span: Span) => void
  /** The days as a table, or else as a chart. */
  asTable: boolean
  onAsTable: (asTable: boolean) => void
  issueHref: (id: string) => string
  /** Leads to "Waiting on you". Without it there is no button. */
  waitingHref: string | undefined
  /** Opens a list with these issues. `title` says what they have in common. */
  onShowIssues: (issues: string[], title: string) => void
  /** Why nothing can come from the server now. */
  off?: string | undefined
}

/** "Usage and stats: Work". What waits for the owner stands at the top, then what was done. */
export function UsageWork({ now, stats: given, trouble, projectHref, span, onSpan, asTable, onAsTable, issueHref, waitingHref, onShowIssues, off, ...links }: UsageWorkProps) {
  const name = span === 'all' ? 'All time' : `The last ${span} days`
  // Numbers for another span than the one that is chosen would stand under the wrong name.
  const stats = given?.span === span ? given : null
  const isNothing = stats !== null && stats.finished.count === 0 && stats.opened.count === 0
  return (
    <UsageFrame page="work" {...links}>
      {now ? <Now now={now} issueHref={issueHref} waitingHref={waitingHref} onShowIssues={onShowIssues} /> : <div className="usage-now" />}
      <section aria-label={name} className="work-span">
        <div className="usage-head">
          <h2>{name}</h2>
          <p className="usage-sub">{stats && !isNothing && pile(stats.open_before, stats.open_now)}</p>
          <Segments label="How far back" choices={spans} value={span} onChange={onSpan} />
        </div>
        {trouble && <WhileHere className="work-trouble" returnTo={(section) => section.querySelector<HTMLElement>('[aria-checked=true]')}>
          <Refused what={stats ? 'Couldn’t refresh work statistics.' : 'Couldn’t load work statistics.'}>{trouble.message}</Refused>
          <Button off={off} onPress={trouble.retry}>Try again</Button>
        </WhileHere>}
        {!stats ? !trouble && <NotYet off={off} /> : (
          <div className="work">
            <div className="work-left">
              {isNothing
                ? <Empty title="No issues created or finished in this period">New and finished issues will appear here by day.</Empty>
                : <Pile stats={stats} asTable={asTable} onAsTable={onAsTable} onShowIssues={onShowIssues} />}
              <Facts stats={stats} issueHref={issueHref} onShowIssues={onShowIssues} />
            </div>
            <div className="work-right">
              <ByAgent stats={stats} onShowIssues={onShowIssues} />
              <ByProject projectHref={projectHref} stats={stats} onShowIssues={onShowIssues} />
              {!isNothing && <p className="usage-foot">Select an issue count to see the issues. Zero counts and durations don’t open a list.</p>}
            </div>
          </div>
        )}
      </section>
    </UsageFrame>
  )
}

/** Whether there is more to do than at the beginning of the span, by how many issues were open
    then and are now. Nothing if the server doesn't say. */
function pile(before: number | null, after: number | null): string {
  if (before === null || after === null) return ''
  const more = after - before
  if (more === 0) return 'The number of open issues hasn’t changed'
  const issues = many(Math.abs(more), `${more < 0 ? 'fewer' : 'more'} issue`)
  return `The pile got ${more < 0 ? 'smaller' : 'bigger'}: ${issues} ${Math.abs(more) === 1 ? 'is' : 'are'} open`
}

function Now({ now, issueHref, waitingHref, onShowIssues }: { now: WorkNow } & Pick<UsageWorkProps, 'issueHref' | 'waitingHref' | 'onShowIssues'>) {
  const { waiting, oldest, stuck } = now
  const more = stuck.slice(2).map(({ issue }) => issue)
  return (
    <div className="usage-now">
      <Icon name={waiting > 0 ? 'waiting' : 'check'} size={20} color={waiting > 0 ? 'ask' : 'done'} />
      <p>
        {waiting === 0 ? <strong>Nothing waits for you.</strong> : (
          <>
            <strong>{many(waiting, 'thing')} {waiting === 1 ? 'waits' : 'wait'} for you{oldest === null ? '.' : ','}</strong>
            {oldest !== null && <> {waiting === 1 ? '' : 'the oldest '}<Since at={oldest} />.</>}
          </>
        )}{' '}
        {stuck.slice(0, 2).map(({ agent, issue }) => (
          <span key={issue}><Words>{agent ?? 'Somebody'}</Words> is stuck on <span className="whole"><TextLink href={issueHref(issue)}>{issue}</TextLink>.</span> </span>
        ))}
        {more.length > 0 && (
          <><Count behind={{ count: more.length, issues: more }} what="more stuck" onShowIssues={onShowIssues}>{`${String(more.length)} more`}</Count> {more.length === 1 ? 'is' : 'are'} stuck.</>
        )}
      </p>
      {waiting > 0 && waitingHref !== undefined && <Button href={waitingHref}>{waiting === 1 ? 'Answer it' : 'Answer them'}</Button>}
    </div>
  )
}

function Since({ at }: { at: number }) {
  return <>since <When at={at} form="on" /></>
}

type Show = Pick<UsageWorkProps, 'onShowIssues'>

const EACH_DAY = 'Finished and new issues, each day'

/** The days of a week as one. Each issue is listed once, however often it was finished in it. */
export function inWeek(days: readonly WorkDay[], of: 'finished' | 'opened'): Behind {
  return {
    count: days.reduce((all, day) => all + day[of].count, 0),
    issues: [...new Set(days.flatMap((day) => day[of].issues))],
  }
}

/** Finished grows up and new grows down, so nobody has to tell colors apart. */
function Pile({ stats, asTable, onAsTable, onShowIssues }: { stats: WorkStats; asTable: boolean; onAsTable: (asTable: boolean) => void } & Show) {
  const isNarrow = use(Narrow)
  const groups = inBars(stats.days)
  const isWeeks = groups.length !== stats.days.length
  const bars = groups.map((group) => ({
    from: group[0]?.day ?? '',
    to: group.at(-1)?.day ?? '',
    finished: inWeek(group, 'finished'),
    opened: inWeek(group, 'opened'),
  }))
  const label = isWeeks ? 'Finished and new issues, each week' : EACH_DAY
  const names = useClock((now) => dayNames(bars, now).join('\n')).split('\n')
  const most = Math.max(1, ...bars.map(({ finished }) => finished.count), ...bars.map(({ opened }) => opened.count))
  return (
    <figure className="pile" aria-label={label}>
      <div className="pile-sums">
        <p><Count behind={stats.finished} what="finished" onShowIssues={onShowIssues}><big>{stats.finished.count}</big></Count><span data-side="up">finished</span></p>
        <p><Count behind={stats.opened} what="new" onShowIssues={onShowIssues}><big>{stats.opened.count}</big></Count><span data-side="down">new</span></p>
        <Button look="text" onPress={() => { onAsTable(!asTable) }}>{asTable ? 'Show as a chart' : 'Show as a table'}</Button>
      </div>
      {asTable ? (
        <Scroller label={label} className="by-day-table" place="work-days">
          <Numbers label={label} heads={[{ name: isWeeks ? 'Week' : 'Day' }, { name: 'Finished', width: 90, isNumber: true }, { name: 'New', width: 70, isNumber: true }]}>
            {bars.map(({ to, finished, opened }, i) => (
              <tr key={to}>
                <th scope="row">{names[i]}</th>
                <td data-number><Count behind={finished} what={`finished, ${names[i] ?? ''}`} onShowIssues={onShowIssues} /></td>
                <td data-number><Count behind={opened} what={`new, ${names[i] ?? ''}`} onShowIssues={onShowIssues} /></td>
              </tr>
            )).reverse()}
          </Numbers>
        </Scroller>
      ) : (
        <DayChart
          label={label}
          bars={bars.map(({ from, to, finished, opened }) => ({ from, to, up: finished.count, down: opened.count }))}
          height={isNarrow ? 88 : 160}
          top={most * 1.12}
          say={(n) => n.toLocaleString('en-US')}
          up="finished"
          down="new"
          named={[bars.length - 1]}
          onPick={(i, side) => {
            const behind = side === 'up' ? bars[i]?.finished : bars[i]?.opened
            if (behind && behind.issues.length > 0) onShowIssues(behind.issues, `${side === 'up' ? 'Finished' : 'New'}, ${names[i] ?? ''}`)
          }}
        />
      )}
    </figure>
  )
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return <section className="fact"><h3>{name}</h3>{children}</section>
}

function Facts({ stats, issueHref, onShowIssues }: { stats: WorkStats; issueHref: (id: string) => string } & Show) {
  const { waited, stuck, checks } = stats
  const longest = waited?.longest[0]
  const issue = (id: string) => <TextLink href={issueHref(id)}>{id}</TextLink>
  return (
    <div className="facts">
      <div>
        <Fact name="Time waiting for your answer">
          {!waited ? <p>No questions in this period.</p> : (
            <p>
              Half of your answers came within <strong>{within(waited.half)}</strong>.
              {longest && <> The longest took {took(longest.took)}, for {issue(longest.id)}.</>}
            </p>
          )}
        </Fact>
        <Fact name="Time to completion">
          {!stats.took ? <p>No issues were claimed and finished in this period.</p> : (
            <>
              <p>Half of them were done within <strong>{within(stats.took.half)}</strong> of being claimed.</p>
              {stats.took.longest.length > 0 && <p className="fact-more">Slowest</p>}
              <ul>
                {stats.took.longest.slice(0, 2).map(({ id, title, took: long }) => (
                  <li key={id}>
                    <Leads href={issueHref(id)} className="slow-issue"><span className="muted">{id}</span> <Words>{title}</Words></Leads>
                    <span>{took(long)}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Fact>
      </div>
      <div>
        <Fact name="Stuck">
          {stuck.times.count === 0 ? <p>Nobody was stuck in this time.</p> : (
            <p>
              <Count behind={stuck.times} what={stuck.times.count === 1 ? 'time stuck' : 'times stuck'} onShowIssues={onShowIssues}><strong>{many(stuck.times.count, 'time')}</strong></Count>.
              {stuck.longest && <> The longest was {issue(stuck.longest.id)}, for {took(stuck.longest.lasted)}.</>}
            </p>
          )}
        </Fact>
        <Fact name="Checks"><Checks checks={checks} onShowIssues={onShowIssues} /></Fact>
      </div>
    </div>
  )
}

const checked = [
  { id: 'passed', words: 'passed the first time', mark: <StatusMark kind="done" size={16} silent /> },
  { id: 'sent_back', words: 'were sent back', mark: <Icon name="undo" size={16} color="prog" /> },
  { id: 'open', words: 'still to check', mark: <StatusMark kind="needs_check" size={16} silent /> },
] as const

/** A bar in three parts, and right below it what each part is, in the same order. */
function Checks({ checks, onShowIssues }: { checks: WorkStats['checks'] } & Show) {
  const all = checked.reduce((sum, { id }) => sum + checks[id].count, 0)
  if (all === 0) return <p>No issues were assigned for review during this period.</p>
  const share = (count: number) => (count / all) * 100
  return (
    <>
      <svg className="checks" aria-hidden="true">
        {checked.map(({ id }, i) => {
          const part = share(checks[id].count)
          const x = checked.slice(0, i).reduce((before, one) => before + share(checks[one.id].count), 0)
          return part > 0 && <rect key={id} data-part={id} x={`${String(x)}%`} height="8" style={{ width: x + part > 99.9 ? `${String(part)}%` : `calc(${String(part)}% - 2px)` }} />
        })}
      </svg>
      <ul>
        {checked.map(({ id, words, mark }) => (
          <li key={id} className="check-line">
            {mark}
            <span><Count behind={checks[id]} what={words} onShowIssues={onShowIssues}><strong>{checks[id].count}</strong></Count> {checks[id].count === 1 ? words.replace('were', 'was') : words}</span>
          </li>
        ))}
      </ul>
    </>
  )
}

const HOURS = { name: 'At work', width: 84, isNumber: true }
const atWork = (ms: number | null) => (ms === null ? <span className="muted">Unknown</span> : hours(ms))

function ByAgent({ stats, onShowIssues }: { stats: WorkStats } & Show) {
  return (
    <Numbers look="high" label="Work by agent" heads={[{ name: 'By agent' }, { name: 'Finished', width: 72, isNumber: true }, { name: 'Checked', width: 72, isNumber: true }, { name: 'Sent back', width: 80, isNumber: true }, HOURS]}>
      {stats.agents.map(({ name, portrait, finished, checked: looked, sent_back, at_work }) => (
        <tr key={name}>
          <th scope="row"><Person name={name} portrait={portrait} /></th>
          <td data-number><Count behind={finished} what={`finished by ${name}`} onShowIssues={onShowIssues} /></td>
          <td data-number><Count behind={looked} what={`checked by ${name}`} onShowIssues={onShowIssues} /></td>
          <td data-number><Count behind={sent_back} what={`sent back to ${name}`} onShowIssues={onShowIssues} /></td>
          <td data-number>{atWork(at_work)}</td>
        </tr>
      ))}
    </Numbers>
  )
}

function ByProject({ stats, onShowIssues, projectHref }: { stats: WorkStats } & Show & Pick<UsageWorkProps, 'projectHref'>) {
  if (stats.projects.length === 0) return null
  return (
    <Numbers look="high" label="Work by project" heads={[{ name: 'By project' }, { name: 'Open', width: 72, isNumber: true }, { name: 'Finished', width: 72, isNumber: true }, { name: 'Overdue', width: 80, isNumber: true }, HOURS]}>
      {stats.projects.map(({ id, name, color, open, finished, overdue, at_work }) => (
        <tr key={id}>
          <th scope="row"><span className="person"><ProjectMark color={color} size={18} /><strong>{projectHref ? <Leads href={projectHref(id)} className="work-project"><Words>{name}</Words></Leads> : <Words>{name}</Words>}</strong></span></th>
          <td data-number><Count behind={open} what={`open in ${name}`} onShowIssues={onShowIssues} /></td>
          <td data-number><Count behind={finished} what={`finished in ${name}`} onShowIssues={onShowIssues} /></td>
          <td data-number>
            <Count behind={overdue} what={`overdue in ${name}`} onShowIssues={onShowIssues}>
              {overdue.count > 0 ? <strong className="overdue">{overdue.count}</strong> : 0}
            </Count>
          </td>
          <td data-number>{atWork(at_work)}</td>
        </tr>
      ))}
    </Numbers>
  )
}
