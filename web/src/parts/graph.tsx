import { useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { AnyWords } from './any-words.tsx'
import { dayInWords } from './ago.tsx'
import { daysTo } from './days.ts'
import { apart, bandAt, datesBelow, placeOf, steps } from './graph-room.ts'
import { number } from './number.ts'
import { Numbers, Opens } from './numbers.tsx'
import { isSecondOne } from './press.ts'
import { Scroller } from './scroller.tsx'
import { useGoesToItsLine } from './to-its-line.ts'
import './graph.css'

/** A line of the graph, with a number for each day. What lies between two lines is filled. */
export interface GraphLine<K extends string = string> {
  id: K
  /** Behind its number at the end of the line: "in all". */
  name: string
  /** How high it is on each day. `null`: not known. */
  high: readonly (number | null)[]
  /** The number at its end. That isn't how high it is if it stands on another one. */
  says: number | null
}

/** A number of each day, as the table and the small window beside a day say it. */
export interface GraphColumn<K extends string = string> {
  id: K
  name: string
  at: readonly (number | null)[]
}

interface GraphProps<K extends string> {
  /** What it shows, for VoiceOver: "Issues, week by week". */
  label: string
  /** Like "2026-12-26": what the page calls today. */
  today: string
  /** The oldest first. They needn't be equally far apart. */
  days: readonly string[]
  /** The highest first. */
  lines: readonly GraphLine<K>[]
  /** The first one is what Enter opens. */
  table: readonly GraphColumn<K>[]
  /** Shows the table and not the lines. Whoever shows the graph has the button for that. */
  asTable: boolean
  /** Of the lines, in pixels. */
  height: number
  /** There is room until this day, if that isn't the last one. */
  until?: string | undefined
  /** Something isn't known before this day, and what. */
  unknown?: { before: string; what: string } | undefined
  /** Opens the issues behind a number. */
  onPick: (day: string, which: K) => void
  off?: string | undefined
}

/** How far apart the names at the ends of the lines are, in pixels: as high as one of them. */
const NAME = 18
/** So near to the bottom the middle of a name may come, or it would touch the dates. */
const LOW = 8

const percent = (part: number) => `${String(Math.round(part * 1e4) / 100)}%`
/** A place on the graph, from 0 to 1, seen from all that stands around it. */
const wide = (part: number) => `calc(var(--graph-wide) * ${String(Math.round(part * 1e4) / 1e4)})`
const inUtc = (how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { month: 'short', ...how, timeZone: 'UTC' })
const shortDates = {
  day: inUtc({ day: 'numeric' }),
  dayAndYear: inUtc({ day: 'numeric', year: 'numeric' }),
  monthAndYear: inUtc({ year: 'numeric' }),
}
const inShort = (day: string, form: keyof typeof shortDates) => shortDates[form].format(new Date(`${day}T12:00Z`))

/** How something stood on many days, as lines. Each says at its end in words what it is. With the
    pointer or the arrow keys every day says its numbers. The table has the same ones. */
export function Graph<K extends string>({ label, today, days, lines, table, asTable, height, until, unknown, onPick, off }: GraphProps<K>) {
  /** The day that the keys are at, and the one that the pointer is on. That one goes with the
      pointer, and then the keys are where they were. By their names: days can come and go. */
  const [keyed, setKeyed] = useState<string | null>(null)
  const [pointed, setPointed] = useState<string | null>(null)
  const at = pointed ?? keyed
  const last = days.length - 1
  const looked = at === null ? -1 : days.indexOf(at)
  /** Over more than a year a day needs its year. */
  const isLong = days[0] !== undefined && daysTo(until ?? days[last] ?? days[0], days[0]) > 366
  const nameOf = (day: string) => `${dayInWords(day, today, 'date')}${day === today ? ', today' : ''}`
  const says = (i: number) => table.map(({ id, name, at: numbers }) => {
    const n = numbers[i]
    return n === null || n === undefined ? { id, n: 'Not known', name } : { id, n: number(n), name }
  })
  const words = (i: number) => {
    const day = days[i]
    return day === undefined ? '' : `${nameOf(day)}: ${says(i).map(({ n, name }) => (n === 'Not known' ? `not known: ${name}` : `${n} ${name}`)).join(', ')}`
  }
  const notKnown = unknown && days.some((day) => day < unknown.before) && (
    <p className="graph-key">
      {!asTable && <svg aria-hidden="true"><line x1="4" x2="4" y1="0" y2="100%" /></svg>}
      <span>Not known before {dayInWords(unknown.before, today, 'plain')}: <AnyWords>{unknown.what}</AnyWords>.</span>
    </p>
  )

  if (asTable) {
    return (
      <div className="graph">
        <Scroller label={label} className="graph-table">
          <Numbers label={label} heads={[{ name: 'Day' }, ...table.map(({ name }) => ({ name, isNumber: true }))]}>
            {days.map((day, i) => (
              <tr key={day}>
                <th scope="row">{day === today ? 'Today' : inShort(day, isLong ? 'dayAndYear' : 'day')}</th>
                {table.map(({ id, name, at: numbers }) => {
                  const n = numbers[i]
                  return (
                    <td key={id} data-number>
                      {n === null || n === undefined ? <span className="graph-unknown">Not known</span>
                        : n === 0 ? 0
                          : <Opens label={`${number(n)} ${name}, ${nameOf(day)}: show the issues`} off={off} onPress={() => { onPick(day, id) }}>{number(n)}</Opens>}
                    </td>
                  )
                })}
              </tr>
            )).reverse()}
          </Numbers>
        </Scroller>
        {notKnown}
      </div>
    )
  }

  const most = Math.max(0, ...lines.flatMap(({ high }) => high.map((n) => n ?? 0)))
  const behind = steps(most)
  /** What the upper edge stands for. */
  const top = Math.max(most, behind.at(-1) ?? 1) * 1.12
  const places = days.map((day) => placeOf(day, days, until))
  const end = places[last] ?? 1
  const x = (i: number) => (places[i] ?? 0) * 100
  const y = (n: number) => 100 - (n / top) * 100
  const named = datesBelow(days, until)
  /** Each line with the one that it stands on, or the ground. */
  const bands = lines.map((line, i) => ({ ...line, floor: lines[i + 1]?.high }))
  /** The names at the end stand in the middle of what they are about, and never over each other. */
  const wanted = bands.map(({ id, high, floor }, i) => {
    const up = high[last] ?? 0
    return id === lines[0]?.id && i === 0 ? up : (up + (floor?.[last] ?? 0)) / 2
  })
  const beside = apart(wanted.map((n) => (n / top) * height - LOW), NAME, height - LOW)
  const longest = Math.max(4, ...lines.map(({ says: n, name }) => (n === null ? 'not known' : number(n)).length + name.length + 1))

  const nearest = (clientX: number, box: DOMRect) => {
    const to = (clientX - box.left) / box.width
    return places.reduce((best, one, i) => (Math.abs(one - to) < Math.abs((places[best] ?? 0) - to) ? i : best), 0)
  }
  const point = ({ currentTarget, clientX }: PointerEvent) => {
    setPointed(days[nearest(clientX, currentTarget.getBoundingClientRect())] ?? null)
  }
  const goTo = (day: string | null) => {
    setPointed(null)
    setKeyed(day)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const now = looked < 0 ? last : looked
    const to = { ArrowLeft: now - 1, ArrowDown: now - 1, ArrowRight: now + 1, ArrowUp: now + 1, Home: 0, End: last }[event.key]
    const day = days[now]
    if (event.key === 'Escape' && at !== null) goTo(null)
    else if (event.key === 'Enter' && day !== undefined && lines[0] && off === undefined) {
      // A key that is held down opens them once, as at a button.
      if (!event.repeat) onPick(day, lines[0].id)
    } else if (to !== undefined) goTo(days[Math.max(0, Math.min(last, to))] ?? null)
    else return
    event.preventDefault()
  }

  return (
    <div className="graph">
      {/* The names stand behind the end of the lines. If there is room until a later day, they stand in that. */}
      <div className="graph-room" style={{ paddingLeft: `calc(${String(Math.max(...behind.map((n) => number(n).length)))}ch + 11px)`, '--graph-wide': `min(100%, calc((100% - ${String(longest)}ch - 6px) / ${String(Math.max(0.05, end))}))` } as CSSProperties}>
        <div className="graph-area" style={{ height }}>
          <svg className="graph-behind" aria-hidden="true">
            {behind.map((n) => (
              <g key={n}>
                <line x1="0" x2="100%" y1={Math.round((1 - n / top) * height) + 0.5} y2={Math.round((1 - n / top) * height) + 0.5} />
                <text x="-11" y={percent(1 - n / top)} dy="0.35em">{number(n)}</text>
              </g>
            ))}
          </svg>
          {/* A slider is what VoiceOver knows for "go along here, and hear what is there". */}
          <Plot
            className="graph-plot"
            role="slider"
            tabIndex={0}
            // A press opens issues, so it is guarded like a button. It stays the same thing
            // whatever it says: its words change with each day that is pointed at.
            data-takes-press
            data-again
            aria-label={label}
            aria-valuemin={1}
            aria-valuemax={Math.max(1, days.length)}
            aria-valuenow={(looked < 0 ? last : looked) + 1}
            aria-valuetext={words(looked < 0 ? last : looked)}
            onKeyDown={onKeyDown}
            onFocus={({ currentTarget }) => {
              if (currentTarget.matches(':focus-visible')) setKeyed((now) => now ?? days[last] ?? null)
            }}
            onBlur={() => { goTo(null) }}
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => { setPointed(null) }}
            onPointerCancel={() => { setPointed(null) }}
            onClick={({ currentTarget, clientX, clientY, detail }) => {
              if (off !== undefined) return
              // VoiceOver presses without a pointer, and says no place: it means the day that it just said.
              // It has no double press.
              const said = days[looked < 0 ? last : looked]
              if (detail === 0) {
                if (said !== undefined && lines[0]) onPick(said, lines[0].id)
                return
              }
              // The second half of a double press. `data-again` lets it through.
              if (detail > 1 || isSecondOne()) return
              const box = currentTarget.getBoundingClientRect()
              const i = nearest(clientX, box)
              const which = lines.find(({ id }) => id === bandAt(lines, i, (1 - (clientY - box.top) / box.height) * top))
              if (days[i] !== undefined && which) onPick(days[i], which.id)
            }}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              {bands.slice(1).reverse().map(({ id, high, floor }) => (
                <path key={id} className="graph-band" data-line={id} d={pieces(high).map((piece) => `M${[
                  ...piece.map(([i, n]) => `${String(x(i))} ${String(y(n))}`),
                  ...piece.map(([i]) => `${String(x(i))} ${String(y(floor?.[i] ?? 0))}`).reverse(),
                ].join('L')}Z`).join('')} />
              ))}
              {lines.map(({ id, high }) => (
                <path key={id} className="graph-line" data-line={id} d={pieces(high).map((piece) => `M${[...piece, ...piece.slice(-1)].map(([i, n]) => `${String(x(i))} ${String(y(n))}`).join('L')}`).join('')} />
              ))}
              {notKnown && <line className="graph-from" x1={placeOf(unknown.before, days, until) * 100} x2={placeOf(unknown.before, days, until) * 100} y1="0" y2="100" />}
            </svg>
            {looked >= 0 && (
              <>
                <span className="graph-at" aria-hidden="true" style={{ left: percent(places[looked] ?? 0) }} />
                <div className="graph-says" aria-hidden="true" style={(places[looked] ?? 0) < 0.5 ? { left: `calc(${percent(places[looked] ?? 0)} + 10px)` } : { right: `calc(${percent(1 - (places[looked] ?? 0))} + 10px)` }}>
                  {says(looked).map(({ id, n, name }) => <div key={id}><strong>{n}</strong>{n === 'Not known' ? ': ' : ' '}<AnyWords>{name}</AnyWords></div>)}
                  <small>{nameOf(days[looked] ?? '')}</small>
                </div>
              </>
            )}
          </Plot>
          {lines.map(({ id, name, says: n }, i) => (
            <span key={id} className="graph-name" aria-hidden="true" style={{ left: `calc(${wide(end)} + 5px)`, bottom: Math.round((beside[i] ?? 0) + LOW - NAME / 2) }}>
              {n === null ? 'Not known:' : <strong>{number(n)}</strong>} <AnyWords>{name}</AnyWords>
            </span>
          ))}
        </div>
        <div className="graph-dates" aria-hidden="true">
          {named.map((day) => {
            const place = placeOf(day, days, until)
            /** From the first day on to the right, up to the last one that there is room for. */
            const shift = day === until && place > end ? -100 : place > 0 ? -50 : 0
            return (
              <span key={day} style={{ left: wide(place), transform: `translateX(${String(shift)}%)` }}>
                {day === today ? 'Today' : inShort(day, isLong ? 'monthAndYear' : 'day')}
              </span>
            )
          })}
        </div>
      </div>
      {notKnown}
    </div>
  )
}

/** Where the lines are. If the numbers go while somebody is at one of its days, the focus stays in the
    part of the page that it stood in. */
function Plot(props: ComponentProps<'div'>) {
  const plot = useGoesToItsLine<HTMLDivElement>()
  return <div ref={plot} {...props} />
}

/** The pieces of a line between days that aren't known, each day with its number. */
function pieces(high: readonly (number | null)[]): [number, number][][] {
  const all: [number, number][][] = [[]]
  for (const [i, n] of high.entries()) {
    if (n === null) all.push([])
    else all.at(-1)?.push([i, n])
  }
  return all.filter((piece) => piece.length > 0)
}
