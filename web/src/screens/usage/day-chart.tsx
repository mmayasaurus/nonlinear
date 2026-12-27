import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useClock, when } from '../../parts/ago.tsx'
import { dayNames, middleOf } from './days.ts'
import './day-chart.css'

/** What stands on one place of the chart: a day, or a week of them. */
export interface DayBar {
  from: string
  to: string
  /** `null`: not known. Then there is no bar, and it says so. */
  up: number | null
  down?: number | null
}

interface DayChartProps {
  /** What it shows, for VoiceOver. */
  label: string
  bars: readonly DayBar[]
  /** Of the bars that go up, in pixels. */
  height: number
  /** Where the bars that go up would end. */
  top: number
  /** Lines behind the bars, with their numbers. */
  lines?: readonly number[]
  /** A number as it is written at the lines and the bars. */
  say: (n: number) => string
  /** The bars that have their number on them. The others say it when they are pointed at. */
  named: readonly number[]
  /** Such as `(n) => 'tokens'`. */
  up: string
  down?: string
  /** A press on a bar. For the keyboard the table has the same. */
  onPick?: (bar: number, side: 'up' | 'down') => void
}

const share = (part: number, of: number) => `${String(Math.round((part / of) * 1e4) / 100)}%`

/** Bars for days, and what each one says when it is pointed at. With the keyboard the arrow
    keys go from day to day. Whoever shows it also offers the same as a table. */
export function DayChart({ label, bars, height, top, lines = [], say, named, up, down, onPick }: DayChartProps) {
  const [at, setAt] = useState<number | null>(null)
  const last = bars.length - 1
  const looked = at === null ? undefined : bars[Math.min(at, last)]
  const names = useClock((now) => dayNames(bars, now).join('\n')).split('\n')
  const most = Math.max(0, ...bars.map((bar) => bar.down ?? 0))
  // As much room as the longest one needs, and its number below it.
  const low = down === undefined ? 0 : Math.round((height * most) / top) + 20

  const tell = (bar: DayBar | undefined) => {
    if (!bar) return []
    const one = (n: number | null | undefined, what: string) =>
      n === null || n === undefined ? { n: 'Not known', what: '' } : { n: say(n), what }
    return [one(bar.up, up), ...(down === undefined ? [] : [one(bar.down, down)])]
  }
  const words = (i: number) => {
    const said = tell(bars[i]).map(({ n, what }) => `${n} ${what}`.trimEnd())
    return `${names[i] ?? ''}: ${said.join(', ')}`
  }

  const point = ({ currentTarget, clientX }: PointerEvent) => {
    const { left, width } = currentTarget.getBoundingClientRect()
    setAt(Math.max(0, Math.min(last, Math.floor(((clientX - left) / width) * bars.length))))
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const now = at ?? last
    const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: last }[event.key]
    if (event.key === 'Escape' && at !== null) setAt(null)
    else if (to === undefined || event.metaKey || event.ctrlKey || event.altKey) return
    else setAt(Math.max(0, Math.min(last, to)))
    event.preventDefault()
  }

  return (
    <div className="day-chart" data-lined={lines.length > 0 || undefined}>
      <div className="day-chart-area" style={{ height: height + low }}>
        <svg className="day-chart-lines" aria-hidden="true">
          {lines.map((line) => (
            <g key={line}>
              <line x1="0" x2="100%" y1={share(top - line, top)} y2={share(top - line, top)} />
              <text x="-9" y={share(top - line, top)} dy="0.35em">{say(line).replace('.0', '')}</text>
            </g>
          ))}
        </svg>
        {/* A slider is what VoiceOver knows for "go along here, and hear what is there". */}
        <div
          className="day-chart-plot"
          role="slider"
          tabIndex={0}
          aria-label={label}
          aria-valuemin={1}
          aria-valuemax={bars.length}
          aria-valuenow={(at ?? last) + 1}
          aria-valuetext={words(at ?? last)}
          onKeyDown={onKeyDown}
          onFocus={({ currentTarget }) => {
            if (currentTarget.matches(':focus-visible')) setAt((now) => now ?? last)
          }}
          onBlur={() => {
            setAt(null)
          }}
          onPointerMove={point}
          onPointerDown={point}
          onPointerLeave={() => {
            setAt(null)
          }}
          onClick={({ currentTarget, clientX, clientY }) => {
            const { left, width, top: edge } = currentTarget.getBoundingClientRect()
            const bar = Math.max(0, Math.min(last, Math.floor(((clientX - left) / width) * bars.length)))
            onPick?.(bar, clientY - edge <= height ? 'up' : 'down')
          }}
        >
          <svg aria-hidden="true">
            {looked && <rect className="day-chart-at" x={share(at ?? 0, bars.length)} width={share(1, bars.length)} height="100%" />}
            {/* Each side cuts off what lies beyond the line between them, so that a bar is round
                only at its end. */}
            <svg className="day-chart-up" height={height}>
              {bars.map((bar, i) => bar.up !== null && bar.up > 0 && (
                <Bar key={bar.to} at={i} of={bars.length} y={share(top - bar.up, top)} />
              ))}
            </svg>
            {down !== undefined && (
              <svg className="day-chart-down" y={height} height={low}>
                {bars.map((bar, i) => {
                  const long = ((bar.down ?? 0) / top) * height
                  return long > 0 && <Bar key={bar.to} at={i} of={bars.length} y={long - 2 * height} high={2 * height} />
                })}
              </svg>
            )}
            {down !== undefined && <line className="day-chart-middle" x2="100%" y1={height} y2={height} />}
          </svg>
          <svg className="day-chart-names" aria-hidden="true">
            {at === null && named.map((i) => {
              const bar = bars[i]
              const middle = share(i + 0.5, bars.length)
              const y = (n: number) => Math.round(((top - n) / top) * height) - 6
              return (
                <g key={i}>
                  {bar && bar.up !== null && <Name x={middle} y={y(bar.up)} end={i === last}>{say(bar.up)}</Name>}
                  {bar && down !== undefined && bar.down !== null && bar.down !== undefined && (
                    <Name x={middle} y={height + (bar.down / top) * height + 15} end={i === last}>{say(bar.down)}</Name>
                  )}
                </g>
              )
            })}
          </svg>
          {looked && at !== null && (
            <div
              className="day-chart-says"
              aria-hidden="true"
              style={at < bars.length / 2 ? { left: share(at + 1.4, bars.length) } : { right: share(bars.length - at + 0.4, bars.length) }}
            >
              {tell(looked).map(({ n, what }) => (
                <div key={what}><strong>{n}</strong> {what}</div>
              ))}
              <small>{names[at]}</small>
            </div>
          )}
        </div>
      </div>
      <Dates bars={bars} />
    </div>
  )
}

/** As wide as two thirds of its place, but not wider than 20 pixels. The style sheet does that. */
function Bar({ at, of, y, high = '200%' }: { at: number; of: number; y: string | number; high?: number | string }) {
  return (
    <svg x={share(at, of)} width={share(1, of)} height="100%" className="day-chart-place">
      <rect className="day-chart-bar" y={y} height={high} rx="4" />
    </svg>
  )
}

/** A number of more than two letters over the last bar would stand out at the right. */
function Name({ x, y, end, children }: { x: string; y: number; end: boolean; children: string }) {
  const isWide = end && children.length > 2
  return (
    <text x={isWide ? '100%' : x} y={y} textAnchor={isWide ? 'end' : 'middle'}>{children}</text>
  )
}

/** A date under every so many bars, and "Today" under the last. */
function Dates({ bars }: { bars: readonly DayBar[] }) {
  const last = bars.length - 1
  const every = bars.length <= 8 ? 1 : Math.ceil(bars.length / 4.3 / 7) * 7
  const isToday = useClock((now) => {
    const end = bars[last]
    return end !== undefined && when(now, middleOf(end.to), 'day') === 'Today'
  })
  const some = bars.map((_, i) => i).filter((i) => i % every === (every > 1 ? 1 : 0) && i < last - every / 2)
  // Over more than a year the day says nothing, and the year does.
  const isLong = Date.parse(bars[last]?.to ?? '') - Date.parse(bars[0]?.from ?? '') > 366 * 24 * 60 * 60_000
  const form = new Intl.DateTimeFormat('en-US', { month: 'short', ...(isLong ? { year: 'numeric' } : { day: 'numeric' }), timeZone: 'UTC' })
  const brief = (day: string) => form.format(new Date(`${day}T12:00Z`))
  return (
    <svg className="day-chart-dates" aria-hidden="true">
      {some.map((i) => {
        const bar = bars[i]
        return bar && <text key={i} x={share(i + 0.5, bars.length)} y="13" textAnchor="middle">{brief(bar.from)}</text>
      })}
      {bars[last] && <text x="100%" y="13" textAnchor="end">{isToday ? 'Today' : brief(bars[last].to)}</text>}
    </svg>
  )
}
