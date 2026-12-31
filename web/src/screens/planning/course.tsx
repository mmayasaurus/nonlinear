import { Button } from '../../parts/button.tsx'
import { Graph } from '../../parts/graph.tsx'
import { number } from '../../parts/number.ts'
import { useGoesToItsLine } from '../../parts/to-its-line.ts'
import { columns, lines, whenFinished, type Around } from './lines.ts'
import type { Flow, NoPace, Pace, Which } from './made-of.ts'

/** Shows the graph or its table. It stays the same button, so it keeps the focus. If the numbers go
    for a while, the focus stays in the section that it stands in. */
export function TableButton({ asTable, onChange }: { asTable: boolean; onChange: (asTable: boolean) => void }) {
  const button = useGoesToItsLine<HTMLButtonElement>()
  return <Button ref={button} look="text" onPress={() => { onChange(!asTable) }}>{asTable ? 'Show as a chart' : 'Show as a table'}</Button>
}

interface CourseProps {
  label: string
  today: string
  flow: Flow
  asTable: boolean
  height: number
  until?: string | undefined
  onPick: (day: string, which: Which) => void
  off?: string | undefined
}

/** How many issues there were on each day, how many had begun, and how many were done. */
export function Course({ label, today, flow, asTable, height, until, onPick, off }: CourseProps) {
  return (
    <>
      <Graph
        label={label}
        today={today}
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
        <p className="plan-quiet">{flow.emptied === 1 ? '1 issue was' : `${number(flow.emptied)} issues were`} permanently removed from Trash{flow.frozen ? '. The counts haven’t changed.' : ` and ${flow.emptied === 1 ? 'isn’t' : 'aren’t'} counted here.`}</p>
      )}
    </>
  )
}

/** When it is finished if it goes on like this, or why nobody can say. */
export function WhenFinished({ pace, ...around }: Around & { pace: Pace | NoPace }) {
  const { before, strong, after } = whenFinished(pace, around)
  return <p className="course-says">{before}<strong>{strong}</strong>{after}</p>
}
