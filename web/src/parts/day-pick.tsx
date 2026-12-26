import { useEffect, useEffectEvent, useRef, useState, type Ref, type RefObject } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { useLocale } from 'react-aria-components/I18nProvider'
import { Menu, MenuItem } from 'react-aria-components/Menu'
import { Input, Label, TextField } from 'react-aria-components/TextField'
import { Icon } from '../icons/icon.tsx'
import { noonOf, useClock, when, type Form } from './ago.tsx'
import { away, dayAt, daysTo, endOfMonth, friday, isDayFirst, lastShown, later } from './days.ts'
import { Keys } from './keys.tsx'
import { Month } from './month.tsx'
import { Popup, type Hung } from './popup.tsx'
import { typedDay } from './typed-day.ts'
import './day-pick.css'

type Common = Hung & {
  /** What the day is for: "Due". */
  label: string
  /** "2026-12-26". Only for tests and pictures: without it, it is the day that it is here,
      and goes on by itself at midnight. */
  today?: string | undefined
}

type DayPickProps = Common & {
  /** "2026-12-28", as the core keeps it. */
  value: string | null
  onChange: (day: string | null) => void
}

/** A day to pick: typed, by a quick choice, or in a month. It hangs on its button, and
    closes when one is picked. */
export function DayPick({ label, value, onChange, today, ...hung }: DayPickProps) {
  return (
    <Popup side="left top" {...hung} label={label} width={300}>
      {(close) => (
        <OneDay
          label={label}
          value={known(value)}
          today={today}
          onPick={(day) => {
            onChange(day)
            close()
          }}
        />
      )}
    </Popup>
  )
}

interface OneDayProps {
  label: string
  value: string | null
  today: string | undefined
  onPick: (day: string | null) => void
}

function OneDay({ label, value, today: given, onPick }: OneDayProps) {
  const today = useToday(given)
  const isTheDayFirst = isDayFirst(useLocale().locale)
  const month = useRef<HTMLDivElement>(null)
  const typing = useTyping(
    [
      { name: 'Today', day: today },
      { name: 'Tomorrow', day: later(today, { days: 1 }) },
      { name: 'End of the week', day: friday(today) },
      { name: 'In a week', day: later(today, { weeks: 1 }) },
      { name: 'No date', day: null },
    ],
    (text) => typedDay(text, { today, isDayFirst: isTheDayFirst }),
  )
  const [at, turn] = useTurned(typing.said, typing.day ?? value ?? today)
  return (
    <div className="day-pick">
      <Autocomplete inputValue={typing.text ?? ''} onInputChange={typing.write}>
        <TextField className="day-line" aria-label="Type a day" autoFocus>
          <Icon name="calendar" size={16} />
          <Line typing={typing} month={month} words="“Friday”, “Jan 3” or “in 2 weeks”" />
        </TextField>
        <Choices lines={typing.lines} value={value} today={today} onPick={onPick} />
        <div role="status">{typing.lines.length === 0 && <Odd />}</div>
      </Autocomplete>
      <Month
        ref={month}
        label={label}
        today={today}
        chosen={value === null ? [] : [{ day: value, as: 'chosen' }]}
        at={at}
        onAt={turn}
        elsewhere={typing.day}
        onPick={onPick}
        foot={(looked) => looked && <Foot takes>{alone(looked, today)}</Foot>}
      />
    </div>
  )
}

type DayRangeProps = Common & {
  /** As the core keeps them. Each can be missing. */
  from: string | null
  to: string | null
  /** It comes after each of the two. A beginning after the end takes the end away. */
  onChange: (range: { from: string | null; to: string | null }) => void
}

/** Two days that belong together: when something begins, and when it ends. It hangs on its
    button, and closes when the end is picked. */
export function DayRange({ label, from, to, onChange, today, ...hung }: DayRangeProps) {
  return (
    <Popup side="right top" {...hung} label={label} width={300}>
      {(close) => (
        <TwoDays label={label} from={known(from)} to={known(to)} today={today} onChange={onChange} onEnd={close} />
      )}
    </Popup>
  )
}

interface TwoDaysProps extends Pick<DayRangeProps, 'label' | 'from' | 'to' | 'onChange'> {
  today: string | undefined
  onEnd: () => void
}

type End = 'from' | 'to'

function TwoDays({ label, from, to, today: given, onChange, onEnd }: TwoDaysProps) {
  const today = useToday(given)
  const region = useLocale().locale
  const month = useRef<HTMLDivElement>(null)
  const lines = { from: useRef<HTMLInputElement>(null), to: useRef<HTMLInputElement>(null) }
  /** The one that is being chosen. */
  const [end, setEnd] = useState<End>(from === null ? 'from' : 'to')
  const least = end === 'to' ? (from ?? undefined) : undefined
  const value = end === 'to' ? to : from

  // A beginning may well lie behind us, and an end comes after its beginning.
  const since = end === 'from' ? later(today, { months: -6 }) : latest(today, from)
  const read = (text: string) => typedDay(text, { today, isDayFirst: isDayFirst(region), since })
  const isLate = ({ day }: Choice) => day === null || least === undefined || day >= least
  const typing = useTyping((end === 'from' ? starts(today) : ends(today)).filter(isLate), (text) => {
    const day = read(text)
    return day !== undefined && isLate({ name: text, day }) ? day : undefined
  })
  const [at, turn] = useTurned(`${end} ${typing.said}`, latest(typing.day ?? start(), least))

  /** What the month shows at first. */
  function start(): string {
    if (end === 'from' || from === null || to === null) return value ?? today
    // Both can be seen in the month of the beginning.
    return to <= lastShown(from, region) ? earliest(to, endOfMonth(from)) : to
  }

  // React Aria leaves the keys at the day that was pressed.
  const toLine = useEffectEvent(() => {
    lines[end].current?.focus()
  })
  useEffect(() => {
    toLine()
  }, [end])

  const pick = (day: string | null) => {
    typing.clear()
    if (end === 'to') {
      onChange({ from, to: day })
      onEnd()
    } else {
      onChange({ from: day, to: day !== null && to !== null && to < day ? null : to })
      setEnd('to')
    }
  }
  /** From one day to the other, with the one that is looked at in the place of its own. */
  const between = (looked: string | undefined) => {
    const [first, last] = end === 'to' ? [from, looked ?? to] : [looked ?? from, to]
    return first !== null && last !== null && first <= last ? ([first, last] as const) : undefined
  }
  const field = (which: End) => (
    <Autocomplete
      inputValue={(which === end ? typing.text : null) ?? plainly(which === 'from' ? from : to, today)}
      onInputChange={typing.write}
    >
      <TextField className="day-field" data-on={which === end || undefined}>
        <Label>{which === 'from' ? 'From' : 'To'}</Label>
        <Line
          ref={lines[which]}
          typing={typing}
          month={month}
          words="Type a day"
          onFocus={() => {
            if (which === end) return
            typing.clear()
            setEnd(which)
          }}
        />
      </TextField>
      {which === end && (
        <div className="day-below">
          <Choices lines={typing.lines} value={value} today={today} onPick={pick} />
          <div role="status">
            {typing.lines.length === 0 &&
              (read(typing.said) === undefined ? (
                <Odd />
              ) : (
                <Odd what="That’s before it begins.">{`It begins on ${plainly(from, today)}.`}</Odd>
              ))}
          </div>
        </div>
      )}
    </Autocomplete>
  )
  return (
    <div className="day-pick">
      <div className="day-fields">
        {field('from')}
        {field('to')}
      </div>
      <Month
        ref={month}
        label={label}
        today={today}
        chosen={[
          ...(from === null ? [] : [{ day: from, as: 'the beginning' }]),
          ...(to === null || to === from ? [] : [{ day: to, as: 'the end' }]),
        ]}
        isRange
        at={at}
        onAt={turn}
        elsewhere={typing.day}
        least={least}
        band={between}
        onPick={pick}
        foot={(looked) => {
          const both = between(looked)
          if (both) {
            const days = daysTo(both[1], both[0]) + 1
            const words = `${both.map((day) => plainly(day, today)).join(' to ')}, ${String(days)} ${days === 1 ? 'day' : 'days'}`
            return <Foot takes={looked !== undefined}>{words}</Foot>
          }
          return looked && <Foot takes>{alone(looked, today)}</Foot>
        }}
      />
    </div>
  )
}

// As many as for the end, so that the month stays where it is from one to the other.
const starts = (today: string): Choice[] => [
  { name: 'Today', day: today },
  { name: 'In a week', day: later(today, { weeks: 1 }) },
  { name: 'No start yet', day: null },
]

const ends = (today: string): Choice[] => [
  { name: 'End of the month', day: endOfMonth(today) },
  { name: 'In 3 months', day: later(today, { months: 3 }) },
  { name: 'No end yet', day: null },
]

interface Choice {
  name: string
  /** `null` is no day at all. */
  day: string | null
}

/** How long somebody has to stop writing before a text is called no day, in milliseconds.
    On the way to "Friday" are five of those. */
const PAUSE = 700

/** What is typed, and what that means. The rest of the window goes by `said`, which stays
    behind while the text isn't a day yet. */
function useTyping(choices: readonly Choice[], read: (text: string) => string | undefined) {
  const [text, setText] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  useEffect(() => {
    if (text === null || text === said) return
    const pause = setTimeout(() => {
      setSaid(text)
    }, PAUSE)
    return () => {
      clearTimeout(pause)
    }
  }, [text, said])

  const find = (what: string): readonly Choice[] => {
    const words = what.trim()
    const named = choices.filter(({ name }) => name.toLowerCase().startsWith(words.toLowerCase()))
    if (named.length > 0) return named
    const day = read(words)
    return day === undefined ? [] : [{ name: words.charAt(0).toUpperCase() + words.slice(1), day }]
  }
  const lines = find(said)
  return {
    /** What stands in the line, or `null` before anybody has written in it. */
    text,
    said,
    /** What can be picked. */
    lines,
    /** The one day that is meant. */
    day: said.trim() !== '' && lines.length === 1 ? (lines[0]?.day ?? undefined) : undefined,
    isBehind: text !== null && text !== said,
    write: (now: string) => {
      setText(now)
      if (find(now).length > 0) setSaid(now)
    },
    /** Nothing more is coming. */
    settle: () => {
      setSaid(text ?? '')
    },
    clear: () => {
      setText(null)
      setSaid('')
    },
  }
}

type Typing = ReturnType<typeof useTyping>

/** The day that the month is turned to. It begins at `start`, and does so again whenever
    something else is said. */
function useTurned(said: string, start: string) {
  const [turned, setTurned] = useState({ said, at: start })
  return [
    turned.said === said ? turned.at : start,
    (at: string) => {
      setTurned({ said, at })
    },
  ] as const
}

interface LineProps {
  typing: Typing
  month: RefObject<HTMLElement | null>
  /** What stands there while nothing is typed. */
  words: string
  onFocus?: () => void
  ref?: Ref<HTMLInputElement>
}

function Line({ typing, month, words, onFocus, ref }: LineProps) {
  return (
    <Input
      ref={ref}
      placeholder={words}
      maxLength={60}
      onFocus={({ currentTarget, isTrusted }) => {
        // React Aria says "focus" too, when no choice has it any more.
        if (!isTrusted) return
        onFocus?.()
        // What is written takes the place of the day that stands there.
        currentTarget.select()
      }}
      onMouseUp={(event) => {
        if (typing.text !== null) return
        // WebKit would put the caret where the press was.
        event.preventDefault()
        event.currentTarget.select()
      }}
      onKeyDownCapture={(event) => {
        const { key, currentTarget } = event
        // The rest goes to the choices, which React Aria steers from here.
        if (key === 'Backspace') {
          // There, outside of any field, it means "one page back" to WebKit.
          event.stopPropagation()
        } else if (key === 'Enter' && typing.isBehind) {
          // What stands below is still about an earlier text.
          event.stopPropagation()
          typing.settle()
        } else if (key === 'ArrowDown') {
          const last = currentTarget.closest('.day-pick')?.querySelector('.day-choice:last-child')
          if (!last?.hasAttribute('data-focused')) return
          event.stopPropagation()
          event.preventDefault()
          month.current?.querySelector<HTMLElement>('[role=button][tabindex="0"]')?.focus()
        }
      }}
    />
  )
}

interface ChoicesProps {
  lines: readonly Choice[]
  value: string | null
  today: string
  onPick: (day: string | null) => void
}

function Choices({ lines, value, today, onPick }: ChoicesProps) {
  const now = lines.find(({ day }) => day === value)
  return (
    <Menu
      className="day-choices"
      aria-label="Quick choices"
      // The one who asked says when it closes: after a beginning comes the end.
      shouldCloseOnSelect={false}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={now ? [now.name] : []}
    >
      {lines.map(({ name, day }) => (
        <MenuItem
          key={name}
          id={name}
          className="pop-line day-choice"
          textValue={name}
          onAction={() => {
            onPick(day)
          }}
        >
          {({ isSelected }) => (
            <>
              <span className="day-check">{isSelected && <Icon name="check" size={16} />}</span>
              <span className="pop-words">{name}</span>
              {day !== null && <span className="day-brief">{inWords(day, today, 'brief')}</span>}
            </>
          )}
        </MenuItem>
      ))}
    </Menu>
  )
}

/** What is typed can't be taken, and why. */
function Odd({
  what = 'That isn’t a day.',
  children = 'Try “Friday”, “Jan 3” or “in 2 weeks”.',
}: {
  what?: string
  children?: string
}) {
  return (
    <p className="day-odd">
      <strong>{what}</strong>
      <span>{children}</span>
    </p>
  )
}

/** The day that is looked at, in words, and the key that takes it. */
function Foot({ takes = false, children }: { takes?: boolean; children: string }) {
  return (
    <p className="day-foot">
      <span>{children}</span>
      {takes && <Keys press={['Enter']} />}
    </p>
  )
}

function useToday(given: string | undefined): string {
  const now = useClock(dayAt)
  return given ?? now
}

/** Nothing else than a day gets in. */
function known(day: string | null): string | null {
  return day !== null && noonOf(day) !== undefined ? day : null
}

const latest = (day: string, other: string | null | undefined) => (other && other > day ? other : day)
const earliest = (day: string, other: string) => (other < day ? other : day)

/** "Thursday, December 31, in 5 days" */
function alone(day: string, today: string): string {
  return `${inWords(day, today, 'date')}, ${away(day, today)}`
}

/** "December 31", or nothing. */
function plainly(day: string | null, today: string): string {
  return day === null ? '' : inWords(day, today, 'plain')
}

function inWords(day: string, today: string, form: Form): string {
  return when(noonOf(day) ?? NaN, noonOf(today) ?? NaN, form)
}
