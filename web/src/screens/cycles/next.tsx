import type { ComponentProps } from 'react'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { DayRange } from '../../parts/day-pick.tsx'
import { later } from '../../parts/days.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { Issues } from '../issues/issues.tsx'
import { useGoesOn } from '../panes/goes-on.ts'
import type { Cycle } from '../planning/made-of.ts'
import type { OnShow } from '../planning/pieces.tsx'
import { howUsual, range } from '../planning/words.ts'
import { CycleFrame, cycleTabs, nameOf, OneCycle, Usual, whenItEnds, type CycleHrefs } from './cycle.tsx'

/** The first and the last day of a cycle. */
export type CycleDays = Pick<Cycle, 'starts_on' | 'ends_on'>

export interface CycleNextProps extends CycleHrefs {
  /** The one that comes next. */
  cycle: Cycle
  /** The one that runs, and how many of its issues are still open. */
  running: { cycle: Cycle; open: number } | null
  /** The least and the most that were done in one of the last three. `null`: not known yet. */
  usual: readonly [number, number] | null
  /** The list, as it stands everywhere else, with the issues that are planned. */
  issues: Omit<ComponentProps<typeof Issues>, 'beside' | 'above' | 'off' | 'today'>
  /** Like "2026-12-26": the day that it is for the whole workspace, and not that of the Mac. */
  today: string
  onShow: OnShow
  /** Both days in one change. It gives back what ends with the server's answer. Whoever connects it says
      first what moves along: the one after it gets shorter, or all later ones move. */
  onDays: (to: CycleDays, from: CycleDays) => Promise<unknown>
  /** Asks first. */
  onBegin: () => void
  off?: string | undefined
}

/** The two weeks that come next: what is planned, how much that is, and their days. */
export function CycleNext(props: CycleNextProps) {
  return (
    <CycleFrame page="next" tabs={cycleTabs(props, props.running?.cycle ?? null, props.cycle)}>
      <Inside key={props.cycle.id} {...props} />
    </CycleFrame>
  )
}

const same = (a: CycleDays, b: CycleDays) => a.starts_on === b.starts_on && a.ends_on === b.ends_on

function Inside({ cycle, running, usual, issues, today, onShow, onDays, onBegin, off }: CycleNextProps) {
  const planned = issues.rows.length
  const { before, strong } = howUsual(planned, usual)
  const days = useGoesOn<CycleDays>({ starts_on: cycle.starts_on, ends_on: cycle.ends_on }, same)
  const { starts_on, ends_on } = days.now
  const day = (begin: 'from' | 'to', label: string, on: string) => (
    <DayRange
      label="Cycle dates"
      begin={begin}
      from={starts_on}
      to={ends_on}
      today={today}
      // Two cycles never overlap, and what is behind us can't be changed any more.
      least={running ? later(running.cycle.ends_on, { days: 1 }) : today}
      isWhole
      side="left top"
      onChange={({ from, to }) => {
        if (from === null || to === null || off !== undefined) return
        const [now, was] = [{ starts_on: from, ends_on: to }, days.now]
        if (same(now, was)) return
        const over = days.sent(now)
        onDays(now, was).then(over, over)
      }}
      button={<Button icon="calendar" off={off}><span className="unseen">{label}: </span>{dayInWords(on, today, 'plain')}</Button>}
    />
  )
  return (
    <OneCycle>
      <Issues
        {...issues}
        today={today}
        {...(off !== undefined && { off })}
        beside={
          <div className="cycle-side" role="group" aria-label="About this cycle">
            <section aria-label="Planned work">
              <p className="plan-quiet">{range(starts_on, ends_on, today)}</p>
              <h2><Words>{nameOf(cycle)}</Words></h2>
              <p className="cycle-says cycle-large"><strong>{strong}.</strong> {before}</p>
              {usual !== null && <Usual planned={planned} usual={usual} />}
              {running && (
                <p className="cycle-says">
                  {running.open === 0 ? `Everything in cycle ${String(running.cycle.number)} is done.` : (
                    <>
                      <Opens label={`${number(running.open)} ${running.open === 1 ? 'issue' : 'issues'} of cycle ${String(running.cycle.number)} still open: show the issues`} off={off} onPress={() => { onShow({ cycle: running.cycle.id }, 'open', null) }}>{number(running.open)} {running.open === 1 ? 'issue' : 'issues'}</Opens> of cycle {running.cycle.number} {running.open === 1 ? 'is' : 'are'} still open. What isn’t done {whenItEnds(running.cycle, today)} comes on top.
                    </>
                  )}
                </p>
              )}
            </section>
            <section aria-label="Cycle dates" className="cycle-part">
              <h3>Cycle dates</h3>
              <div className="cycle-days">
                {day('from', 'First day', starts_on)}
                <span className="cycle-to">to</span>
                {day('to', 'Last day', ends_on)}
              </div>
            </section>
            <section aria-label="Start now" className="cycle-part">
              <Button off={off} onPress={onBegin}>Start now…</Button>
              {running && <p className="cycle-note plan-quiet">Cycle {running.cycle.number} will end today. Open issues will move to this cycle.</p>}
            </section>
          </div>
        }
      />
    </OneCycle>
  )
}
