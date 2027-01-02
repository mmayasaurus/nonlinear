import { useEffect, useEffectEvent, useId, useRef, useState, type MouseEvent, type Ref, type RefObject } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { useLocale } from 'react-aria-components/I18nProvider'
import { Menu, MenuItem } from 'react-aria-components/Menu'
import { Input, Label, TextField } from 'react-aria-components/TextField'
import { Icon } from '../icons/icon.tsx'
import { dayInWords, isDay, useClock } from './ago.tsx'
import { away, dayAt, daysTo, endOfMonth, friday, lastShown, later, orderIn } from './days.ts'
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
  /** "2026-12-28", as the core keeps it. `null` is no day, and `undefined` that nobody has
      picked anything yet, so that nothing is ticked. */
  value: string | null | undefined
  onChange: (day: string | null) => void
  /** Only a day that comes after today can be picked: for something that comes back then. */
  isLater?: boolean
  /** What picking no day is called. */
  none?: string
}

/** A day to pick: typed, by a quick choice, or in a month. It hangs on its button, and
    closes when one is picked. */
export function DayPick({ label, value, onChange, today, isLater = false, none = 'No date', ...hung }: DayPickProps) {
  return (
    <Popup side="left top" {...hung} label={label} width={300}>
      {(close) => (
        <OneDay
          label={label}
          value={value === undefined ? undefined : known(value)}
          today={today}
          isLater={isLater}
          none={none}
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
  value: string | null | undefined
  today: string | undefined
  isLater: boolean
  none: string
  onPick: (day: string | null) => void
}

function OneDay({ label, value, today: given, isLater, none, onPick }: OneDayProps) {
  const today = useToday(given)
  const order = orderIn(useLocale().locale)
  const month = useRef<HTMLDivElement>(null)
  const tomorrow = later(today, { days: 1 })
  const isTooEarly = (day: string | null | undefined) => isLater && typeof day === 'string' && day <= today
  const read = (text: string) => typedDay(text, { today, order })
  const typing = useTyping(
    [
      { name: 'Today', day: today },
      { name: 'Tomorrow', day: tomorrow },
      { name: 'End of the week', day: friday(today) },
      { name: 'In a week', day: later(today, { weeks: 1 }) },
      { name: none, day: null },
    ].filter(({ day }) => !isTooEarly(day)),
    (text) => {
      const day = read(text)
      return isTooEarly(day) ? undefined : day
    },
  )
  const [at, turn] = useTurned(typing.said, typing.day ?? value ?? (isLater ? tomorrow : today))
  const wrong = useId()
  return (
    <div className="day-pick">
      <Autocomplete inputValue={typing.text ?? ''} onInputChange={typing.write}>
        <TextField className="day-line" aria-label="Enter a date" autoFocus {...wrongIf(typing.isOdd, wrong)}>
          <Icon name="calendar" size={16} />
          <Line typing={typing} month={month} words="“Friday”, “Jan 3” or “in 2 weeks”" onTake={onPick} />
        </TextField>
        <Choices lines={typing.lines} value={value} today={today} onPick={onPick} />
        <div role="status">
          {typing.isOdd &&
            (isTooEarly(read(typing.said)) ? (
              <Odd key={typing.asked} id={wrong} what="Choose a date after today.">Tomorrow is the earliest return date.</Odd>
            ) : (
              <Odd key={typing.asked} id={wrong} />
            ))}
        </div>
      </Autocomplete>
      <Month
        ref={month}
        label={label}
        today={today}
        chosen={value == null ? [] : [{ day: value, as: 'chosen' }]}
        at={at}
        onAt={turn}
        elsewhere={typing.day}
        least={isLater ? tomorrow : undefined}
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
  /** Which of the two is chosen first. Without it: the end, if there is a beginning. */
  begin?: End
  /** No day before this one can be picked. */
  least?: string
  most?: string
  maxDays?: number
  /** It always has both days: neither can be taken away. A beginning after the end moves the end along. */
  isWhole?: boolean
  fixedStart?: boolean
}

/** Two days that belong together: when something begins, and when it ends. It hangs on its
    button, and closes when the end is picked. */
export function DayRange({ label, from, to, onChange, today, begin, least, most, maxDays, fixedStart = false, isWhole = false, ...hung }: DayRangeProps) {
  return (
    <Popup side="right top" {...hung} label={label} width={300}>
      {(close) => (
        <TwoDays from={known(from)} to={known(to)} today={today} begin={fixedStart ? 'to' : begin} fixedStart={fixedStart} least={least} most={most} maxDays={maxDays} isWhole={isWhole} onChange={onChange} onEnd={close} />
      )}
    </Popup>
  )
}

interface TwoDaysProps extends Pick<DayRangeProps, 'from' | 'to' | 'onChange'> {
  today: string | undefined
  begin: End | undefined
  least: string | undefined
  most: string | undefined
  maxDays: number | undefined
  isWhole: boolean
  fixedStart: boolean
  onEnd: () => void
}

type End = 'from' | 'to'

function TwoDays({ from, to, today: given, begin, least, most: limit, maxDays, isWhole, fixedStart, onChange, onEnd }: TwoDaysProps) {
  const today = useToday(given)
  const region = useLocale().locale
  const order = orderIn(region)
  const month = useRef<HTMLDivElement>(null)
  const inputs = { from: useRef<HTMLInputElement>(null), to: useRef<HTMLInputElement>(null) }
  const wrong = useId()
  const press = usePress()
  /** The one that is being chosen. */
  const [end, setEnd] = useState<End>(begin ?? (from === null ? 'from' : 'to'))
  const value = end === 'to' ? to : from
  const last = (day: string) => later(day, { days: (maxDays ?? 1) - 1 })
  const until = end === 'to' && from && maxDays ? last(from) : undefined
  const most = limit && until ? earliest(limit, until) : limit ?? until

  const isLate = (day: string | null | undefined) => typeof day !== 'string' || from === null || day >= from
  const isEarly = (day: string | null | undefined) => typeof day === 'string' && least !== undefined && day < least
  const tooLate = (day: string | null | undefined) => typeof day === 'string' && most !== undefined && day > most
  /** Neither a day that can't be picked, nor none if there has to be one. */
  const isThere = ({ day }: Choice) => !isEarly(day) && !tooLate(day) && !(isWhole && day === null)
  // An end comes after its beginning.
  const readEnd = (text: string) => typedDay(text, { today, order, since: latest(today, from) })
  const typings = {
    // A beginning may well lie behind us.
    from: useTyping(starts(today).filter(isThere), (text) => {
      const day = typedDay(text, { today, order, since: least ?? later(today, { months: -6 }) })
      return isEarly(day) || tooLate(day) ? undefined : day
    }),
    to: useTyping(
      ends(today).filter((one) => isLate(one.day) && isThere(one)),
      (text) => {
        const day = readEnd(text)
        return isLate(day) && !isEarly(day) && !tooLate(day) ? day : undefined
      },
    ),
  }
  const typing = typings[end]
  const [at, turn] = useTurned(`${end} ${typing.said}`, typing.day ?? start())

  /** What the month shows at first. */
  function start(): string {
    if (end === 'from' || from === null || to === null) return value ?? today
    // Both can be seen in the month of the beginning.
    return to <= lastShown(from, region) ? earliest(to, endOfMonth(from)) : to
  }

  const toLine = () => {
    inputs[end].current?.focus()
  }
  // React Aria leaves the keys at the day that was pressed.
  const toOther = useEffectEvent(toLine)
  useEffect(() => {
    toOther()
  }, [end])

  /** What becomes of the end with this beginning. */
  const endAfter = (day: string | null) => {
    if (day === null || to === null) return to
    if (to >= day) return maxDays ? earliest(to, last(day)) : to
    if (!isWhole || from === null) return null
    const next = later(day, { days: daysTo(to, from) })
    return most ? earliest(most, next) : next
  }
  const take = (day: string | null) => {
    press.rest()
    typing.clear()
    if (end === 'to') onChange({ from, to: day })
    else onChange({ from: day, to: endAfter(day) })
  }
  const pick = (day: string | null) => {
    if (press.isSecond()) {
      // React Aria is about to give the keys to the day that was pressed.
      requestAnimationFrame(toLine)
      return
    }
    take(day)
    // Something may still stand in the other field that is no day.
    if (end === 'from') setEnd('to')
    else if (typings.from.text !== null) setEnd('from')
    else onEnd()
  }
  /** Somebody goes on to the other field. A day that they have typed is taken. What is none
      stays where it is, but for the first letters of a choice: with those the field shows its
      day again. */
  const leaveFor = (other: End) => {
    if (other === end) return
    if (typing.whole) take(typing.whole.day)
    else if (typing.meant) typing.clear()
    else typing.settle()
    setEnd(other)
  }

  /** From one day to the other, with the one that is looked at in the place of its own. */
  const between = (looked: string | undefined) => {
    const [first, last] = end === 'to' ? [from, looked ?? to] : [looked ?? from, to]
    return first !== null && last !== null && first <= last ? ([first, last] as const) : undefined
  }
  const field = (which: End) => {
    const { isOdd, asked, said, text, write } = typings[which]
    const date = which === 'to' ? readEnd(said) : typedDay(said, { today, order, since: least ?? later(today, { months: -6 }) })
    const isTooEarly = which === 'to' && !isLate(date)
    const what = isTooEarly ? 'That’s before the start date.' : tooLate(date) && most ? `Choose ${plainly(most, today)} or earlier.` : isEarly(date) && least ? `Choose ${plainly(least, today)} or later.` : 'Enter a valid date.'
    return (
      <Autocomplete
        inputValue={text ?? plainly(which === 'from' ? from : to, today)}
        onInputChange={write}
      >
        <TextField
          className="day-field"
          isDisabled={fixedStart && which === 'from'}
          data-on={which === end || undefined}
          {...wrongIf(isOdd, `${wrong}${which}`)}
        >
          <Label>{which === 'from' ? 'From' : 'To'}</Label>
          <Line
            ref={inputs[which]}
            typing={typings[which]}
            month={month}
            words="Enter a date"
            onTake={pick}
            onFocus={() => {
              leaveFor(which)
            }}
          />
          <div role="status">
            {isOdd && which !== end && (
              <p id={`${wrong}${which}`} className="day-wrong">
                {what}
              </p>
            )}
          </div>
        </TextField>
        {which === end && (
          <div className="day-below">
            <Choices lines={typing.lines} value={value} today={today} onPick={pick} />
            <div role="status">
              {isOdd && (
                <Odd key={asked} id={`${wrong}${which}`} what={what}>
                  {isTooEarly ? `It begins on ${plainly(from, today)}.` : undefined}
                </Odd>
              )}
            </div>
          </div>
        )}
      </Autocomplete>
    )
  }
  return (
    <div className="day-pick" {...press.watched}>
      <div className="day-fields">
        {field('from')}
        {field('to')}
      </div>
      <Month
        ref={month}
        label={end === 'from' ? 'From' : 'To'}
        today={today}
        chosen={[
          ...(from === null ? [] : [{ day: from, as: from === to ? 'the beginning and the end' : 'the beginning' }]),
          ...(to === null ? [] : [{ day: to, as: 'the end' }]),
        ]}
        isRange
        at={at}
        onAt={turn}
        elsewhere={typing.day}
        most={most}
        least={end === 'to' && from ? latest(from, least) : least}
        band={between}
        onPick={pick}
        foot={(looked) => {
          const both = between(looked)
          if (both) {
            const days = daysTo(both[1], both[0]) + 1
            const words = both.map((day) => plainly(day, today)).join(' to ')
            return <Foot takes={looked !== undefined}>{`${words}, ${String(days)} ${days === 1 ? 'day' : 'days'}`}</Foot>
          }
          if (looked === undefined) return null
          return (
            <Foot
              takes
              note={end !== 'from' || to === null ? undefined : isWhole ? `The end moves to ${plainly(endAfter(looked), today)}.` : `This clears the end date of ${plainly(to, today)}.`}
            >
              {`${end === 'from' ? 'From' : 'To'}: ${alone(looked, today)}`}
            </Foot>
          )
        }}
      />
    </div>
  )
}

/** Many people press twice, out of habit. After this many milliseconds it is another press. */
const TWICE = 400

/** Something else lies under the pointer after a press, and the second one of a double press
    isn't meant for that. The keys go on at once. */
function usePress() {
  /** The press that is on now. */
  const press = useRef<{ began: number }>(null)
  /** When the last one began. */
  const began = useRef(0)
  const rests = useRef(0)
  const isSecond = () => press.current !== null && press.current.began < rests.current
  return {
    watched: {
      onPointerDownCapture: () => {
        press.current = { began: performance.now() }
      },
      onPointerUpCapture: () => {
        // What it takes, it takes right after this. VoiceOver presses without a pointer, and
        // that is never the second press of a mouse.
        const over = press.current
        setTimeout(() => {
          if (press.current === over) press.current = null
        })
      },
      onMouseDownCapture: (event: MouseEvent) => {
        // The second press of a double one is a part of the first, however long the page was
        // busy between them. The Mac counts them, so it goes by what is set there.
        if (press.current) {
          if (event.detail > 1) press.current.began = began.current
          began.current = press.current.began
        }
        // Nor does it take the keys away from where they are now.
        if (isSecond()) event.preventDefault()
      },
      onKeyDownCapture: () => {
        press.current = null
      },
    },
    /** From now on, if it was a press that did it. */
    rest: () => {
      if (press.current) rests.current = performance.now() + TWICE
    },
    isSecond,
  }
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
  const [asked, setAsked] = useState(0)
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
  const isBehind = text !== null && text !== said
  const words = said.trim()
  const one = words !== '' && lines.length === 1 ? lines[0] : undefined
  const isWhole = one?.name.toLowerCase() === words.toLowerCase() || read(words) !== undefined
  return {
    /** What stands in the line, or `null` before anybody has written in it. */
    text,
    said,
    /** What can be picked. */
    lines,
    /** The one day that is meant. */
    day: one?.day ?? undefined,
    /** What Enter takes: the line that is marked, also after its first letters. */
    meant: isBehind ? undefined : one,
    /** What is taken without it: a day, or the whole name of a choice. Who begins to write
        "next Friday" doesn't mean "No start yet". */
    whole: isBehind || !isWhole ? undefined : one,
    isBehind,
    /** It is no day, as far as anybody can tell by now. */
    isOdd: lines.length === 0,
    /** How often somebody wanted to go on with it. */
    asked,
    write: (now: string) => {
      setText(now)
      if (find(now).length > 0) setSaid(now)
    },
    /** Nothing more is coming. */
    settle: () => {
      if (text?.trim() === '') setText(null)
      setSaid(text?.trim() ? text : '')
      setAsked(asked + 1)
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
  /** Enter was pressed after a text that is understood. */
  onTake: (day: string | null) => void
  onFocus?: () => void
  ref?: Ref<HTMLInputElement>
}

function Line({ typing, month, words, onTake, onFocus, ref }: LineProps) {
  return (
    <Input
      ref={ref}
      placeholder={words}
      maxLength={60}
      onFocus={({ currentTarget, isTrusted }) => {
        // React Aria says "focus" too, when no choice has it any more.
        if (!isTrusted) return
        onFocus?.()
        // What is written takes the place of the day that stands there, but not of what
        // somebody has typed.
        if (typing.text === null) currentTarget.select()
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
        } else if (key === 'Enter' && typing.meant) {
          // React Aria would only take it while that line is marked. It isn't after an arrow to
          // the side, or when the keys come back to this field.
          event.stopPropagation()
          onTake(typing.meant.day)
        } else if (key === 'Enter' && (typing.isBehind || typing.isOdd)) {
          // What stands below is still about an earlier text, or it is said once more.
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
  value: string | null | undefined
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
              {day !== null && <span className="day-brief">{dayInWords(day, today, 'brief')}</span>}
            </>
          )}
        </MenuItem>
      ))}
    </Menu>
  )
}

/** For a line with something in it that can't be taken: `id` is what says so. */
function wrongIf(isOdd: boolean, id: string) {
  return isOdd ? { isInvalid: true, 'aria-describedby': id } : {}
}

/** What is typed can't be taken, and why. */
function Odd({
  id,
  what = 'Enter a valid date.',
  children = 'Try “Friday”, “Jan 3” or “in 2 weeks”.',
}: {
  id: string
  what?: string
  children?: string | undefined
}) {
  return (
    <p id={id} className="day-odd">
      <strong>{what}</strong>
      <span>{children}</span>
    </p>
  )
}

/** The day that is looked at, in words, and the key that takes it. That one isn't read out:
    it would come after each day. */
function Foot({ takes = false, note, children }: { takes?: boolean; note?: string | undefined; children: string }) {
  return (
    <p className="day-foot">
      <span>
        {children}
        {note !== undefined && <span className="day-note">{note}</span>}
      </span>
      {takes && (
        <span aria-hidden>
          <Keys press={['Enter']} />
        </span>
      )}
    </p>
  )
}

function useToday(given: string | undefined): string {
  const now = useClock(dayAt)
  return given ?? now
}

/** Nothing else than a day gets in. */
function known(day: string | null): string | null {
  return day !== null && isDay(day) ? day : null
}

const latest = (day: string, other: string | null | undefined) => (other && other > day ? other : day)
const earliest = (day: string, other: string) => (other < day ? other : day)

/** "Thursday, December 31, in 5 days" */
function alone(day: string, today: string): string {
  return `${dayInWords(day, today, 'date')}, ${away(day, today)}`
}

/** "December 31", or nothing. */
function plainly(day: string | null, today: string): string {
  return day === null ? '' : dayInWords(day, today, 'plain')
}
