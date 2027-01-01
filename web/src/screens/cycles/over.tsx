import { CycleLines } from '../../parts/actions/lines.tsx'
import { useFew } from '../../parts/actions/few.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { PriorityMark, StatusMark } from '../../icons/marks.tsx'
import { dayInWords } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Leads } from '../../parts/link.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { wasPressedOn } from '../../parts/press.ts'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { Issues } from '../issues/issues.tsx'
import { statusOf } from '../issues/words.tsx'
import { Quiet } from '../panes/panes.tsx'
import { Course, TableButton } from '../planning/course.tsx'
import type { Cycle, Flow } from '../planning/made-of.ts'
import { Counting, Progress, type OnShow, type OnShowIssues } from '../planning/pieces.tsx'
import { range } from '../planning/words.ts'
import { CycleFrame, cycleTabs, nameOf, OneCycle, type CycleHrefs } from './cycle.tsx'

/** A finished cycle in the list of them. */
export interface PastCycle {
  cycle: Cycle
  all: number
  done: number
}

export interface CycleOverProps extends CycleHrefs {
  decide?: ReactNode
  /** The finished one that shows. `null`: none has ended yet. */
  cycle: Cycle | null
  /** All finished ones, the newest first. */
  past: readonly PastCycle[]
  cycleHref: (id: number) => string
  running: Cycle | null
  next: Cycle | null
  /** Day by day until its last one. These numbers never change. Nothing while they come. */
  flow: Flow | null
  /** What wasn't done and moved on when it ended, and to which cycle. */
  moved: { to: Cycle; issues: readonly string[]; rows: readonly IssueRow[] }
  carried?: number
  canceledCount?: number
  canceled: readonly string[]
  /** Those that were opened again after its end, and on which day. */
  reopened: readonly { issue: string; on: string }[]
  /** The list, as it stands everywhere else, with what was done in it or canceled. */
  issues: Omit<ComponentProps<typeof Issues>, 'beside' | 'above' | 'off' | 'today'>
  issueHref: (id: string) => string
  /** Takes an issue out of the cycle that it moved on to. It gives back what ends with the server's answer. */
  onTakeOut: (issue: string) => Promise<unknown>
  today: string
  onShow: OnShow
  onShowIssues: OnShowIssues
  off?: string | undefined
}

/** The finished cycles: how one of them went, and what moved on. */
export function CycleOver(props: CycleOverProps | (CycleHrefs & Pick<CycleOverProps, 'running' | 'next'> & { cycle: null })) {
  const { cycle, running, next } = props
  return (
    <CycleFrame page="over" tabs={cycleTabs(cycle ? { ...props, finishedHref: props.cycleHref(cycle.id) } : props, running, next)}>
      {cycle
        ? <Inside key={cycle.id} {...props} cycle={cycle} />
        : <Quiet><Empty title="No finished cycles yet" icon="calendar">After three cycles with open or completed issues, you’ll see how many issues you usually finish.</Empty></Quiet>}
    </CycleFrame>
  )
}

function Inside(props: CycleOverProps & { cycle: Cycle }) {
  const { moved, issues, today, off } = props
  return (
    <OneCycle>
      <Issues
        {...issues}
        today={today}
        {...(off !== undefined && { off })}
        above={moved.rows.length > 0 && <Moved {...props} />}
        beside={
          <div className="cycle-side" role="group" aria-label="About finished cycles">
            <How {...props} />
            {props.decide}
            <Past {...props} />
          </div>
        }
      />
    </OneCycle>
  )
}

/** So many of a list show at first. */
const FIRST = 3

/** What wasn't done went on by itself. Each can be taken out again. */
function Moved({ moved: { to, rows }, issues: { known }, issueHref, onTakeOut, off }: CycleOverProps) {
  const going = useRef(new Set<string>())
  const taken = useRef(new Set<string>())
  /** The last one that couldn't be taken out, and why. */
  const [refused, setRefused] = useState<{ id: string; why: string }>()
  const list = useNextLine((key) => going.current.has(key) || taken.current.has(key))
  useEffect(() => {
    const shown = new Set(rows.map(({ id }) => id))
    // The list asks who took a line away right after it is drawn, and that can be after this.
    queueMicrotask(() => {
      for (const id of taken.current) if (!shown.has(id)) taken.current.delete(id)
    })
  }, [rows])
  const takeOut = (id: string) => {
    taken.current.delete(id)
    going.current.add(id)
    setRefused(undefined)
    return Promise.resolve()
      .then(() => onTakeOut(id))
      .then(() => {
        going.current.delete(id)
        taken.current.add(id)
      }, (wrong: unknown) => {
        going.current.delete(id)
        setRefused({ id, why: wrong instanceof Error && wrong.message ? wrong.message : 'Try again in a moment.' })
      })
  }
  return (
    <section aria-label={`Carried over to cycle ${String(to.number)}`} className="cycle-moved">
      <h2><Icon name="cycle" size={18} color="mut" />Carried over to cycle {to.number} <span>{number(rows.length)}</span></h2>
      <Refused what={`${refused?.id ?? ''} is still in cycle ${String(to.number)}.`}>{refused && rows.some(({ id }) => id === refused.id) ? refused.why : undefined}</Refused>
      <ul ref={list}>
        {rows.map((row) => (
          <li key={row.id} data-key={row.id}>
            <PriorityMark level={row.priority} />
            <span className="issue-number">{row.id}</span>
            <StatusMark kind={row.status_kind} name={statusOf(row, known)} />
            <Leads href={issueHref(row.id)} className="cycle-moved-title"><Title>{row.title}</Title></Leads>
            <TakeOut id={row.id} onTakeOut={takeOut} off={off} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function TakeOut({ id, onTakeOut, off }: { id: string } & Pick<CycleOverProps, 'onTakeOut' | 'off'>) {
  const [isGoing, setGoing] = useState(false)
  return (
    <Button
      look="text"
      label={`Remove from cycle: ${id}`}
      off={off}
      isPending={isGoing}
      onPress={() => {
        if (isGoing) return
        setGoing(true)
        const over = () => { setGoing(false) }
        onTakeOut(id).then(over, over)
      }}
    >
      Remove from cycle
    </Button>
  )
}

function How({ cycle, flow, moved, canceled, carried, canceledCount, reopened, today, onShow, onShowIssues, off }: CycleOverProps & { cycle: Cycle }) {
  const [asTable, setAsTable] = useState(false)
  const { id, number: n, starts_on, ends_on } = cycle
  const last = flow?.points.at(-1)
  const part = (ids: readonly string[], what: string, count = ids.length): ReactNode => count > 0 && (
    <>, <span className="plan-whole"><Opens label={`${number(count)} ${what}: show the issues`} onPress={() => { onShowIssues([...ids], `${what === 'canceled' ? 'Canceled' : 'Carried over'}, cycle ${String(n)}`) }}>{number(count)} {what}</Opens></span></>
  )
  return (
    <section aria-label="Progress">
      <p className="plan-quiet">{range(starts_on, ends_on, today)}</p>
      <h2><Words>{nameOf(cycle)}</Words></h2>
      {!flow ? <Counting off={off} /> : !last || last.all.issues === 0 ? <p className="cycle-says">This cycle had no issues.</p> : (
        <>
          <div className="cycle-sum">
            <p>
              <Opens label={`${number(last.done.issues)} of ${number(last.all.issues)} done: show the issues`} off={off} onPress={() => { onShow({ cycle: id }, 'all', ends_on) }}><strong>{number(last.done.issues)} of {number(last.all.issues)} done</strong></Opens>
              {part(moved.issues, 'carried over', carried)}{part(canceled, 'canceled', canceledCount)}
            </p>
            <TableButton asTable={asTable} onChange={setAsTable} />
          </div>
          <Course label={`Daily progress in cycle ${String(n)}`} today={today} flow={flow} asTable={asTable} height={168} onPick={(day, which) => { onShow({ cycle: id }, which, day) }} off={off} />
        </>
      )}
      {reopened.length > 0 && (
        <p className="cycle-says cycle-again plan-quiet">
          <Words>{`${reopened.slice(0, FIRST).map(({ issue, on }) => `${issue} was reopened on ${dayInWords(on, today, 'plain')}.`).join(' ')}${reopened.length > FIRST ? ` ${number(reopened.length - FIRST)} more ${reopened.length - FIRST === 1 ? 'was' : 'were'} reopened.` : ''} Finished cycle totals don’t change.`}</Words>
        </p>
      )}
    </section>
  )
}

function Past({ cycle, past, cycleHref }: CycleOverProps & { cycle: Cycle }) {
  const section = useRef<HTMLElement>(null)
  const first = Math.max(FIRST, past.findIndex((one) => one.cycle.id === cycle.id) + 1)
  const { shown, more } = useFew(past, () => false, first, () => section.current)
  // Opening another cycle replaces the whole list. If the line is still there, the next key can act.
  const list = useNextLine((key) => wasPressedOn(key) || document.querySelector(`.cycle-past [data-key="${CSS.escape(key)}"]`) !== null)
  return (
    <section ref={section} aria-label="Finished cycles" className="cycle-part">
      <h3>Finished cycles</h3>
      <ul className="cycle-past" ref={list}>
        {shown.map(({ cycle: one, all, done }) => (
          <li key={one.id} data-actions data-key={one.id}>
            <Leads href={cycleHref(one.id)} className="cycle-past-one" current={one.id === cycle.id}>
              <strong>Cycle {one.number}</strong><span className="unseen">: </span>
              <Progress done={done} all={all} />
              <span className="cycle-past-count">{number(done)} of {number(all)}<span className="unseen"> done</span></span>
            </Leads>
            <Actions inside name={`Cycle ${String(one.number)}`} href={cycleHref(one.id)}><CycleLines /></Actions>
          </li>
        ))}
      </ul>
      {more}
    </section>
  )
}
