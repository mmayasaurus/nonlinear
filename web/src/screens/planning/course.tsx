import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Graph } from '../../parts/graph.tsx'
import { useGoesToItsLine } from '../../parts/to-its-line.ts'
import { columns, lines, whenFinished } from './lines.ts'
import type { Flow, NoPace, Pace, Which } from './made-of.ts'

/** Shows the graph or its table. It stays the same button, so it keeps the focus. If the numbers go
    for a while, the focus stays in the section that it stands in. */
export function TableButton({ asTable, onChange }: { asTable: boolean; onChange: (asTable: boolean) => void }) {
  const button = useGoesToItsLine<HTMLButtonElement>()
  return <Button ref={button} look="text" onPress={() => { onChange(!asTable) }}>{asTable ? 'Show as a graph' : 'Show as a table'}</Button>
}

interface CourseProps {
  label: string
  flow: Flow
  asTable: boolean
  height: number
  until?: string | undefined
  onPick: (day: string, which: Which) => void
  off?: string | undefined
}

/** How many issues there were on each day, how many had begun, and how many were done. */
export function Course({ label, flow, asTable, height, until, onPick, off }: CourseProps) {
  return (
    <>
      <Graph
        label={label}
        days={flow.points.map(({ day }) => day)}
        lines={lines(flow, 'issues')}
        table={columns(flow, 'issues')}
        asTable={asTable}
        height={height}
        until={until}
        unknown={flow.begun_known_from === null ? undefined : { before: flow.begun_known_from, what: 'how many had begun' }}
        onPick={onPick}
        off={off}
      />
      {flow.emptied > 0 && (
        <p className="plan-quiet">{flow.emptied === 1 ? '1 issue was' : `${flow.emptied.toLocaleString('en-US')} issues were`} emptied from the trash and {flow.emptied === 1 ? 'isn’t' : 'aren’t'} counted here.</p>
      )}
    </>
  )
}

/** When it is finished if it goes on like this, or why nobody can say. */
export function WhenFinished({ pace }: { pace: Pace | NoPace }) {
  const today = useClock(dayAt)
  const { before, day, after } = whenFinished(pace, today)
  return <p className="course-says">{before}{day !== '' && <strong>{day}</strong>}{after}</p>
}
