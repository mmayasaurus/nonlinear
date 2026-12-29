import { useState, type ComponentProps } from 'react'
import { dayInWords, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt, daysTo } from '../../parts/days.ts'
import { Words } from '../../parts/long-words.tsx'
import { Opens } from '../../parts/numbers.tsx'
import { PageHead } from '../../parts/page-head.tsx'
import { Issues } from '../issues/issues.tsx'
import { Course, TableButton } from '../planning/course.tsx'
import type { Cycle, Flow } from '../planning/made-of.ts'
import { Counting, type OnShow, type OnShowIssues } from '../planning/pieces.tsx'
import { between, daysLeft, howUsual, range } from '../planning/words.ts'
import { Explained } from '../usage/explained.tsx'
import '../panes/panes.css'
import './cycles.css'

export interface CycleNowProps {
  /** The one that runs. */
  cycle: Cycle
  /** Day by day, from its first day until now. Nothing while the numbers come. */
  flow: Flow | null
  /** The issues that came into it since it began: `added` of its `Facts`. */
  added: string[]
  /** The one after it, and how many issues are planned for it. */
  next: { cycle: Cycle; planned: number } | null
  /** The least and the most that were done in one of the last three. `null`: not known yet. */
  usual: readonly [number, number] | null
  nowHref: string
  /** Each of the two is a tab as soon as there is such a page. */
  nextHref?: string | undefined
  finishedHref?: string | undefined
  /** The list, as it stands everywhere else, with the issues of this cycle. */
  issues: Omit<ComponentProps<typeof Issues>, 'beside' | 'off'>
  onShow: OnShow
  onShowIssues: OnShowIssues
  off?: string | undefined
}

/** The two weeks that run now: their issues, how it is going, and what comes after them. */
export function CycleNow(props: CycleNowProps) {
  const { cycle, next, nowHref, nextHref, finishedHref, issues, off } = props
  const tabs = [
    { id: 'now', name: `Cycle ${String(cycle.number)}, now`, href: nowHref },
    ...(next && nextHref !== undefined ? [{ id: 'next', name: `Cycle ${String(next.cycle.number)}, next`, href: nextHref }] : []),
    ...(finishedHref === undefined ? [] : [{ id: 'over', name: 'Finished', href: finishedHref }]),
  ]
  return (
    <div className="screen cycle">
      <div className="screen-inside">
        <PageHead
          label="Cycles"
          tabs={tabs}
          page="now"
          title={
            <>
              Cycles{' '}
              <Explained what="What a cycle is">
                <p><strong>A cycle</strong> is a short time with a beginning and an end. You choose what you want to see done by then. What isn’t done moves on to the next one.</p>
              </Explained>
            </>
          }
        />
        <Issues key={cycle.id} {...issues} {...(off !== undefined && { off })} beside={<Beside {...props} />} />
      </div>
    </div>
  )
}

function Beside({ cycle, flow, added, next, usual, nextHref, onShow, onShowIssues, off }: CycleNowProps) {
  return (
    <div className="cycle-side">
      <Now key={cycle.id} {...{ cycle, flow, added, onShow, onShowIssues, off }} />
      {next && <Next {...{ cycle, next, usual, nextHref, onShow, off }} />}
    </div>
  )
}

function Now({ cycle, flow, added, onShow, onShowIssues, off }: Pick<CycleNowProps, 'cycle' | 'flow' | 'added' | 'onShow' | 'onShowIssues' | 'off'>) {
  const today = useClock(dayAt)
  const [asTable, setAsTable] = useState(false)
  const { name, number, starts_on, ends_on } = cycle
  const of = { cycle: cycle.id }
  const [first, last] = [flow?.points[0], flow?.points.at(-1)]
  const begun = last?.begun?.issues ?? 0
  return (
    <section aria-label="How it is going">
      <p className="plan-quiet">{range(starts_on, ends_on, today)}, {daysLeft(daysTo(ends_on, today))}</p>
      <h2><Words>{name ?? `Cycle ${String(number)}`}</Words></h2>
      {!flow ? <Counting off={off} /> : !first || !last || last.all.issues === 0 ? (
        <p className="cycle-says">Nothing is in it yet. Give an issue this cycle, and it shows here day by day.</p>
      ) : (
        <>
          <div className="cycle-sum">
            <p>
              <span className="plan-whole"><Opens label={`${String(last.done.issues)} of ${String(last.all.issues)} done: show the issues`} off={off} onPress={() => { onShow(of, 'all', null) }}><strong>{last.done.issues} of {last.all.issues} done</strong></Opens>{begun > 0 && ','}</span>
              {begun > 0 && <> <Opens label={`${String(begun)} begun: show the issues`} off={off} onPress={() => { onShow(of, 'begun', null) }}>{begun} begun</Opens></>}
            </p>
            <TableButton asTable={asTable} onChange={setAsTable} />
          </div>
          <Course label="Issues of this cycle, day by day" flow={flow} asTable={asTable} height={168} until={ends_on} onPick={(day, which) => { onShow(of, which, day) }} off={off} />
          <p className="cycle-says plan-quiet">
            {first.all.issues === 0 ? 'Nothing was' : <Opens label={`${String(first.all.issues)} ${first.all.issues === 1 ? 'was' : 'were'} in it at the start: show the issues`} off={off} onPress={() => { onShow(of, 'all', first.day) }}>{first.all.issues} {first.all.issues === 1 ? 'was' : 'were'} in it</Opens>} {first.all.issues === 0 && 'in it '}at the start
            {added.length > 0 && <>, and <span className="plan-whole"><Opens label={`${String(added.length)} came later: show the issues`} onPress={() => { onShowIssues(added, 'Came into this cycle later') }}>{added.length} came later</Opens>.</span></>}
            {added.length === 0 && '.'}
          </p>
        </>
      )}
    </section>
  )
}

function Next({ cycle, next: { cycle: next, planned }, usual, nextHref, onShow, off }: Pick<CycleNowProps, 'cycle' | 'usual' | 'nextHref' | 'onShow' | 'off'> & { next: NonNullable<CycleNowProps['next']> }) {
  const today = useClock(dayAt)
  const { before, strong, more } = howUsual(planned, usual)
  const last = daysTo(cycle.ends_on, today) === 0 ? 'today' : `on ${dayInWords(cycle.ends_on, today, 'date').replace(/,.*/, '')}`
  return (
    <section aria-label="The next cycle" className="cycle-next">
      <p className="plan-quiet">{range(next.starts_on, next.ends_on, today)}</p>
      <h2>Next: cycle {next.number}</h2>
      <p className="cycle-says">
        {before}{' '}
        <span className="plan-whole">
          {planned === 0 ? <strong>{strong}</strong> : <Opens label={`${strong}: show the issues`} off={off} onPress={() => { onShow({ cycle: next.id }, 'all', null) }}><strong>{strong}</strong></Opens>}
          <strong>{more === '' ? '.' : ','}</strong>
        </span>
        {more !== '' && <strong> {more}.</strong>}
      </p>
      {usual !== null && <Usual planned={planned} usual={usual} />}
      <p className="cycle-says plan-quiet">What isn’t done {last} moves on to it by itself.</p>
      {nextHref !== undefined && <Button href={nextHref}>Look at cycle {next.number}</Button>}
    </section>
  )
}

/** What is planned, against what was really finished in the last three. The words above say it too. */
function Usual({ planned, usual }: { planned: number; usual: readonly [number, number] }) {
  const [low, high] = usual
  const most = Math.max(planned, high, 1) * 1.25
  const at = (n: number) => `${String((n / most) * 100)}%`
  /** Its words never go over the edge. */
  const inside = (n: number) => `clamp(46px, ${at(n)}, calc(100% - 46px))`
  return (
    <div className="usual" role="img" aria-label={`${String(planned)} planned. Usually ${between(usual)} are finished.`}>
      <span className="usual-planned" style={{ left: inside(planned) }}>{planned} planned</span>
      <span className="usual-track" />
      <span className="usual-range" style={{ left: at(low), width: `max(8px, ${at(high - low)})` }} />
      <span className="usual-mark" style={{ left: at(planned) }} />
      <span className="usual-words" style={{ left: inside((low + high) / 2) }}>Usually {between(usual)}</span>
    </div>
  )
}
