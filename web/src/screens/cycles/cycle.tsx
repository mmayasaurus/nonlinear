import { CycleLines } from '../../parts/actions/lines.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { useState, type ComponentProps, type ReactNode } from 'react'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { daysTo } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { TextLink } from '../../parts/link.tsx'
import { PageHead, type PageTab } from '../../parts/page-head.tsx'
import { useGoesToItsLine } from '../../parts/to-its-line.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import { Issues } from '../issues/issues.tsx'
import { Course, TableButton } from '../planning/course.tsx'
import type { Came, Cycle, Flow } from '../planning/made-of.ts'
import { AboutCycles, Counting, Progress, SMALL, type OnShow, type OnShowIssues } from '../planning/pieces.tsx'
import { between, daysLeft, howUsual, range } from '../planning/words.ts'
import { useNarrow } from '../usage/narrow.ts'
import '../panes/panes.css'
import './cycles.css'

/** Where the pages of the cycles are. */
export interface CycleHrefs {
  carry?: boolean | undefined
  nowHref: string
  /** Each of the two is a tab as soon as there is such a page. */
  nextHref?: string | undefined
  finishedHref?: string | undefined
}

export interface CycleNowProps extends CycleHrefs {
  onEndChange?: () => void
  /** The one that runs. */
  cycle: Cycle
  /** Day by day, from its first day until now. Nothing while the numbers come. */
  flow: Flow | null
  /** Which issues were in it at the start, and which came later. Nothing while the numbers come. */
  came: Came | null
  /** The one after it, and how many issues are planned for it. */
  next: { cycle: Cycle; planned: number } | null
  /** The least and the most that were done in one of the last three. `null`: not known yet. */
  usual: readonly [number, number] | null
  /** The list, as it stands everywhere else, with the issues of this cycle. */
  issues: Omit<ComponentProps<typeof Issues>, 'beside' | 'above' | 'off' | 'today' | 'empty'>
  /** Opens the issues that could be put into it. */
  chooseButton?: React.RefObject<HTMLButtonElement | null> | undefined
  onChoose: () => void
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  onShow: OnShow
  onShowIssues: OnShowIssues
  off?: string | undefined
}

/** The two weeks that run now: their issues, how it is going, and what comes after them. */
export function CycleNow(props: CycleNowProps) {
  const { cycle, next } = props
  return (
    <CycleFrame add={props.issues.onNew} chooser={props} showChooser={props.issues.rows.length > 0 || props.issues.view.layout === 'board'} page="now" tabs={cycleTabs(props, cycle, next?.cycle ?? null)}>
      <Inside key={cycle.id} {...props} />
    </CycleFrame>
  )
}

export function cycleTabs({ nowHref, nextHref, finishedHref }: CycleHrefs, now: Cycle | null, next: Cycle | null, later = false): PageTab[] {
  return [
    ...(now ? [{ id: 'now', name: `Cycle ${String(now.number)}, now`, href: nowHref }] : []),
    ...(next && nextHref !== undefined ? [{ id: 'next', name: later ? 'Planned' : `Cycle ${String(next.number)}, next`, href: nextHref }] : []),
    ...(finishedHref === undefined ? [] : [{ id: 'over', name: 'Finished', href: finishedHref }]),
  ]
}

export type CycleChooser = Pick<CycleNowProps, 'chooseButton' | 'onChoose' | 'off'>

function ChooseIssues({ chooseButton, onChoose, off }: CycleChooser) {
  return <WhileHere><Button compactIcon="list" ref={chooseButton} off={off} onPress={onChoose}>Choose issues…</Button></WhileHere>
}

/** What the running cycle, the next one and the finished ones have around them. */
export function CycleFrame({ tabs, page, children, chooser, add, showChooser = true }: { add?: (() => void) | undefined; showChooser?: boolean; chooser?: CycleChooser | undefined; tabs: readonly PageTab[]; page: string; children: ReactNode }) {
  const selected = tabs.find((tab) => tab.id === page)
  return (
    <div className="screen cycle">
      <div className="screen-inside">
        <PageHead actions={!!selected}
          label="Cycles"
          tabs={tabs}
          page={page}
          title={
            <>
              Cycles{' '}
              <AboutCycles />
            </>
          }
        >
          {selected?.href && <Actions page excludeFromTabOrder={false} name={selected.name} href={selected.href}><CycleLines add={add} choose={chooser?.onChoose} off={chooser?.off} /></Actions>}
          {showChooser && chooser && <ChooseIssues {...chooser} />}
        </PageHead>
        {children}
      </div>
    </div>
  )
}

/** Around all that is about one cycle. When another one comes by itself, all of it goes, and then the
    page has the focus and the keys rest. */
export function OneCycle({ children }: { children: ReactNode }) {
  const all = useGoesAway<HTMLDivElement>()
  return <div ref={all} className="cycle-one">{children}</div>
}

function Inside({ chooseButton, ...props }: CycleNowProps) {
  const { cycle, next, issues, today, onChoose, off } = props
  const [isNarrow, watch] = useNarrow(SMALL)
  return (
    <OneCycle>
      <div ref={watch} className="cycle-room" data-above={isNarrow || undefined}>
        <Issues
          {...issues}
          empty={
            <Empty title="No issues in this cycle yet" icon="cycle" actions={issues.view.layout !== 'board' && <ChooseIssues {...{ chooseButton, off, onChoose }} />}>
              Choose what to finish by {dayInWords(cycle.ends_on, today, 'plain')}.
            </Empty>
          }
          today={today}
          {...(off !== undefined && { off })}
          beside={
            // Together they can be come back to, if one of them goes.
            <div className="cycle-side" role="group" aria-label="About cycles">
              {isNarrow ? <NowInShort {...props} /> : <Now {...props} />}
              {next && <Next {...props} next={next} isShort={isNarrow} />}
            </div>
          }
        />
      </div>
    </OneCycle>
  )
}

/** "12 of 20 done, 5 begun". Each number opens its issues. */
function HowMany({ cycle, flow, onShow, off }: Pick<CycleNowProps, 'cycle' | 'flow' | 'onShow' | 'off'>) {
  const last = flow?.points.at(-1)
  if (!last) return null
  const of = { cycle: cycle.id }
  const [done, all, begun] = [number(last.done.issues), number(last.all.issues), last.begun?.issues ?? 0]
  return (
    <p>
      <span className="plan-whole"><Opens label={`${done} of ${all} done: show the issues`} off={off} onPress={() => { onShow(of, 'all', null) }}><strong>{done} of {all} done</strong></Opens>{begun > 0 && ','}</span>
      {begun > 0 && <> <Opens label={`${number(begun)} begun: show the issues`} off={off} onPress={() => { onShow(of, 'begun', null) }}>{number(begun)} begun</Opens></>}
    </p>
  )
}

/** Whether there is something to count, and what it says instead. */
function insteadOf(flow: Flow | null, off: string | undefined): ReactNode {
  if (!flow) return <Counting off={off} />
  if (flow.points.at(-1)?.all.issues) return null
  const was = flow.points.some(({ all }) => all.issues > 0)
  return <p className="cycle-says">{was ? 'This cycle no longer has any issues.' : 'Add an issue to this cycle to track it here day by day.'}</p>
}

export const nameOf = ({ name, number: n }: Cycle) => name ?? `Cycle ${String(n)}`

function Now({ cycle, onEndChange, flow, came, today, onShow, onShowIssues, off }: CycleNowProps) {
  const [asTable, setAsTable] = useState(false)
  const { id, starts_on, ends_on } = cycle
  const instead = insteadOf(flow, off)
  return (
    <section aria-label="Progress">
      <p className="plan-quiet">{range(starts_on, ends_on, today)}, {daysLeft(daysTo(ends_on, today))}</p>
      <h2><Words>{nameOf(cycle)}</Words></h2>
      {onEndChange && <Button size="small" off={off} onPress={onEndChange}>Change end date…</Button>}
      {instead ?? (flow && (
        <>
          <div className="cycle-sum">
            <HowMany {...{ cycle, flow, onShow, off }} />
            <TableButton asTable={asTable} onChange={setAsTable} />
          </div>
          <Course label="Daily progress on issues in this cycle" today={today} flow={flow} asTable={asTable} height={168} until={ends_on} onPick={(day, which) => { onShow({ cycle: id }, which, day) }} off={off} />
          {came && <WhenTheyCame came={came} onShowIssues={onShowIssues} />}
        </>
      ))}
    </section>
  )
}

/** The two are lists of their own, so no issue is in both. */
function WhenTheyCame({ came: { at_start, later }, onShowIssues }: { came: Came; onShowIssues: OnShowIssues }) {
  const were = `${number(at_start.length)} ${at_start.length === 1 ? 'issue' : 'issues'}`
  return (
    <p className="cycle-says plan-quiet">
      {at_start.length === 0 ? 'No issues' : <Opens label={`${were} at the start: show the issues`} onPress={() => { onShowIssues(at_start, 'Issues at the start of the cycle') }}>{were}</Opens>} at the start
      {later.length === 0 ? '.' : <>, <span className="plan-whole"><Opens label={`${number(later.length)} added later: show the issues`} onPress={() => { onShowIssues(later, 'Added after the cycle started') }}>{number(later.length)} added later</Opens>.</span></>}
    </p>
  )
}

/** Above the list, where there is no room beside it: a bar in the place of the graph. */
function NowInShort({ cycle, onEndChange, flow, today, onShow, off }: CycleNowProps) {
  const last = flow?.points.at(-1)
  return (
    <section aria-label="Progress">
      <div className="cycle-short-head">
        <h2><Words>{nameOf(cycle)}</Words></h2>
        <p className="plan-quiet">{daysLeft(daysTo(cycle.ends_on, today))}</p>
      </div>
      {onEndChange && <Button size="small" off={off} onPress={onEndChange}>Change end date…</Button>}
      {insteadOf(flow, off) ?? (
        <>
          <HowMany {...{ cycle, flow, onShow, off }} />
          {last && <div className="cycle-short-bar"><Progress done={last.done.issues} all={last.all.issues} /></div>}
        </>
      )}
    </section>
  )
}

function Next({ carry, cycle, next: { cycle: next, planned }, isShort, today, usual, nextHref, onShow, off }: Pick<CycleNowProps, 'carry' | 'cycle' | 'today' | 'usual' | 'nextHref' | 'onShow' | 'off'> & { next: NonNullable<CycleNowProps['next']>; isShort: boolean }) {
  const it = useGoesToItsLine<HTMLElement>()
  const { before, strong, more } = howUsual(planned, usual)
  const words = <strong>{strong}{(isShort || more === '') && '.'}</strong>
  const much = <span className="plan-whole">{planned === 0 ? words : <Opens label={`${strong}: show the issues`} off={off} onPress={() => { onShow({ cycle: next.id }, 'all', null) }}>{words}</Opens>}{!isShort && more !== '' && <strong>,</strong>}</span>
  if (isShort) {
    return (
      <section ref={it} aria-label="The next cycle">
        <div className="cycle-short-head">
          <h2>Next: cycle {next.number}</h2>
          <p className="plan-quiet">From {dayInWords(next.starts_on, today, 'plain')}</p>
        </div>
        <p>{much} {before}</p>
        {nextHref !== undefined && <TextLink href={nextHref} look="words">View cycle {String(next.number)}</TextLink>}
      </section>
    )
  }
  return (
    <section ref={it} aria-label="The next cycle" className="cycle-next">
      <p className="plan-quiet">{range(next.starts_on, next.ends_on, today)}</p>
      <h2>Next: cycle {next.number}</h2>
      <p className="cycle-says">
        {before} {much}
        {more !== '' && <strong> {more}.</strong>}
      </p>
      {usual !== null && <Usual planned={planned} usual={usual} />}
      <p className="cycle-says plan-quiet">{carry === false ? 'You decide which unfinished issues move to the next cycle.' : <>When this cycle ends {whenItEnds(cycle, today)}, unfinished issues carry over automatically, except those in Backlog or Triage.</>}</p>
      {nextHref !== undefined && <Button href={nextHref}>View cycle {next.number}</Button>}
    </section>
  )
}

/** "today", "on Sunday", and from a week on "on February 14" */
export function whenItEnds({ ends_on }: Pick<Cycle, 'ends_on'>, today: string): string {
  const days = daysTo(ends_on, today)
  if (days === 0) return 'today'
  return `on ${days > 0 && days < 7 ? dayInWords(ends_on, today, 'date').replace(/,.*/, '') : dayInWords(ends_on, today, 'plain')}`
}

/** What is planned, against what was really finished in the last three. The words above say it too. */
export function Usual({ planned, usual }: { planned: number; usual: readonly [number, number] }) {
  const [low, high] = usual
  const most = Math.max(planned, high, 1) * 1.25
  const at = (n: number) => `${String((n / most) * 100)}%`
  /** Its words never go over the edge. */
  const inside = (n: number) => `clamp(46px, ${at(n)}, calc(100% - 46px))`
  return (
    <div className="usual" role="img" aria-label={`${number(planned)} planned. You usually finish ${between(usual)}.`}>
      <span className="usual-planned" style={{ left: inside(planned) }}>{number(planned)} planned</span>
      <span className="usual-track" />
      <span className="usual-range" style={{ left: at(low), width: `max(8px, ${at(high - low)})` }} />
      <span className="usual-mark" style={{ left: at(planned) }} />
      <span className="usual-words" style={{ left: inside((low + high) / 2) }}>Usually {between(usual)}</span>
    </div>
  )
}
