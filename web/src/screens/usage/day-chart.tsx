import { Fragment, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { useClock, when } from '../../parts/ago.tsx'
import { dayNames, middleOf } from './days.ts'
import { capital } from './words.ts'
import './day-chart.css'

/** What stands on one place of the chart: a day, or a week of them. */
export interface DayBar {
  from: string
  to: string
  /** `null`: not known. Then a dotted line stands there and no bar, and it says so. A day with 0
      has neither. */
  up: number | null
  unknown?: string
  down?: number | null
  /** What the number is only a part of, such as "on 3 of 7 days". */
  part?: string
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
  /** What a place without a number says, such as "not counted on this day". */
  unknown?: string
  /** A press on a bar. For the keyboard the table has the same. */
  onPick?: (bar: number, side: 'up' | 'down') => void
}

const share = (part: number, of: number) => `${String(Math.round((part / of) * 1e4) / 100)}%`

/** Bars for days, and what each one says when it is pointed at. With the keyboard the arrow
    keys go from day to day. Whoever shows it also offers the same as a table. */
export function DayChart({ label, bars, height, top, lines = [], say, named, up, down, unknown = 'not known', onPick }: DayChartProps) {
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
      n === null || n === undefined ? { n: bar.unknown ?? capital(unknown), what: '' } : { n: say(n), what: bar.part === undefined ? what : `${what ? what + ', ' : ''}${bar.part}` }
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
              <text x="-9" y={share(top - line, top)} dy="0.35em">{say(line).replace(/\.0(?=[MB]$)/, '')}</text>
            </g>
          ))}
        </svg>
        {/* A slider is what VoiceOver knows for "go along here, and hear what is there". */}
        <div
          className="day-chart-plot"
          role="slider"
          tabIndex={0}
          // A press on a bar opens its issues, so it is guarded like a button. It stays the same
          // thing whatever it says: its words change with each day that is pointed at.
          {...(onPick && { 'data-takes-press': true, 'data-again': true })}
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
          onPointerEnter={point}
          onPointerMove={point}
          onPointerDown={point}
          onPointerCancel={() => { setAt(null) }}
          onPointerLeave={() => {
            setAt(null)
          }}
          onClick={({ currentTarget, clientX, clientY, detail }) => {
            // The second half of a double press. `data-again` lets it through.
            if (detail > 1) return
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
              {bars.map((bar, i) => {
                // Not known isn't nothing: a dotted line as high as the chart, where 0 has none.
                if (bar.up === null) return <line key={bar.to} className="day-chart-unknown" x1={share(i + 0.5, bars.length)} x2={share(i + 0.5, bars.length)} y1="0" y2={height} />
                const long = (bar.up / top) * height
                return long > 0 && <Bar key={bar.to} at={i} of={bars.length} y={height - long} long={long + ROUND} />
              })}
            </svg>
            {down !== undefined && (
              <svg className="day-chart-down" y={height} height={low}>
                {bars.map((bar, i) => {
                  const long = ((bar.down ?? 0) / top) * height
                  return long > 0 && <Bar key={bar.to} at={i} of={bars.length} y={-ROUND} long={long + ROUND} />
                })}
              </svg>
            )}
            {down !== undefined && <line className="day-chart-middle" x2="100%" y1={height} y2={height} />}
          </svg>
          <div className="day-chart-names" aria-hidden="true">
            {at === null && named.map((i) => {
              const bar = bars[i]
              if (!bar) return null
              const place = nameAt(i, bars.length)
              return (
                <Fragment key={i}>
                  {bar.up !== null && <span style={{ ...place(say(bar.up)), top: Math.round(((top - bar.up) / top) * height) - 20 }}>{say(bar.up)}</span>}
                  {down !== undefined && bar.down !== null && bar.down !== undefined && (
                    <span style={{ ...place(say(bar.down)), top: Math.round((1 + bar.down / top) * height) + 2 }}>{say(bar.down)}</span>
                  )}
                </Fragment>
              )
            })}
          </div>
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
      {bars.some((bar) => bar.up === null) && (
        <p className="day-chart-key"><svg aria-hidden="true"><line className="day-chart-unknown" x1="4" x2="4" y1="0" y2="100%" /></svg> A dotted line: {unknown}.</p>
      )}
    </div>
  )
}

/** How round the end of a bar is. At the line it goes on by so much, and that is cut off. */
const ROUND = 4

/** As wide as two thirds of its place, but not wider than 20 pixels. The style sheet does that. */
function Bar({ at, of, y, long }: { at: number; of: number; y: number; long: number }) {
  return (
    <svg x={share(at, of)} width={share(1, of)} height="100%" className="day-chart-place">
      <rect className="day-chart-bar" y={y} height={long} rx={ROUND} />
    </svg>
  )
}

/** In the middle over its bar. More than two letters over the last one would stand out at the
    right, so they end there. */
const nameAt = (i: number, of: number) => (words: string) =>
  i === of - 1 && words.length > (of > 14 ? 1 : 2) ? { right: 0 } : { left: share(i + 0.5, of), transform: 'translateX(-50%)' }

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
    <div className="day-chart-dates" aria-hidden="true">
      {some.map((i) => {
        const bar = bars[i]
        return bar && <span key={i} style={nameAt(i, bars.length)(brief(bar.from))}>{brief(bar.from)}</span>
      })}
      {bars[last] && <span style={{ right: 0 }}>{isToday ? 'Today' : brief(bars[last].to)}</span>}
    </div>
  )
}
