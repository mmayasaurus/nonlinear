import type { ReactNode, Ref } from 'react'
import { parseDate } from '@internationalized/date'
import { Button } from 'react-aria-components/Button'
import {
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  CalendarHeading,
} from 'react-aria-components/Calendar'
import { I18nProvider, useLocale } from 'react-aria-components/I18nProvider'
import { Icon } from '../icons/icon.tsx'
import { inFull, weekBegins } from './days.ts'
import './month.css'

/** A day that is chosen, and what it is: "chosen", "the beginning". VoiceOver says it. */
export interface Marked {
  day: string
  as: string
}

interface MonthProps {
  /** What is chosen here. */
  label: string
  today: string
  chosen: readonly Marked[]
  /** Two days belong together: from one to the other. */
  isRange?: boolean
  /** The day that the keys are at when they come here. Its month is shown. */
  at: string
  onAt: (day: string) => void
  /** The day that is looked at while the keys are somewhere else: one that is typed. */
  elsewhere: string | undefined
  /** No day before this one can be pressed. */
  least?: string | undefined
  most?: string | undefined
  /** A band from one day to another. `looked` is the one that is looked at. */
  band?: (looked: string | undefined) => readonly [string, string] | undefined
  onPick: (day: string) => void
  /** Below the month: what the day that is looked at means, in words. */
  foot: (looked: string | undefined) => ReactNode
  ref?: Ref<HTMLDivElement>
}

/** Always six weeks, so that nothing jumps from month to month. The week begins as in the
    region that React Aria knows of. The words are English in every region. */
export function Month(props: MonthProps) {
  const { label, today, chosen, isRange = false, at, onAt, elsewhere, least, most, band, onPick, foot, ref } = props
  const { locale: region } = useLocale()
  const days = chosen.map(({ day }) => parseDate(day))
  const isChosen = (day: string) => chosen.some((one) => one.day === day)
  return (
    <I18nProvider locale="en-US">
      <Calendar
        ref={ref}
        className="month"
        aria-label={label}
        selectionMode={isRange ? 'multiple' : 'single'}
        value={isRange ? days : (days[0] ?? null)}
        onChange={(now) => {
          // Of several it gives back all that are chosen then. One is new, or one is gone.
          const then = [now].flat().map(String)
          const pressed = then.find((day) => !isChosen(day)) ?? chosen.find(({ day }) => !then.includes(day))?.day
          onPick(pressed ?? String(now))
        }}
        focusedValue={parseDate(at)}
        onFocusChange={(day) => {
          onAt(day.toString())
        }}
        maxValue={most === undefined ? null : parseDate(most)}
        minValue={least === undefined ? null : parseDate(least)}
        firstDayOfWeek={weekBegins(region)}
        weeksInMonth={6}
      >
        {({ state }) => {
          const looked = state.isFocused ? state.focusedDate.toString() : elsewhere
          const between = band?.(looked)
          const shown = state.visibleRange.start.toString().slice(0, 7)
          return (
            <>
              <div className="month-head">
                <CalendarHeading className="month-name" level={3} />
                <Button slot="previous" className="month-turn month-back" aria-label="Previous month" data-again>
                  <Icon name="chevron" size={16} />
                </Button>
                <Button slot="next" className="month-turn" aria-label="Next month" data-again>
                  <Icon name="chevron" size={16} />
                </Button>
              </div>
              <CalendarGrid className="month-days" weekdayStyle="long">
                <CalendarGridHeader>
                  {(name) => <CalendarHeaderCell>{name.slice(0, 2)}</CalendarHeaderCell>}
                </CalendarGridHeader>
                <CalendarGridBody>
                  {(date) => {
                    const day = date.toString()
                    const marked = chosen.find((one) => one.day === day)
                    const isNow = day === today
                    const isOff = (least !== undefined && day < least) || (most !== undefined && day > most)
                    const said = [inFull(day), isNow && 'today', marked?.as].filter(Boolean).join(', ')
                    const now = isNow ? 'date' : undefined
                    const look = {
                      className: 'month-day',
                      'data-chosen': marked && true,
                      'data-looked': day === looked || undefined,
                      'data-over': day < today || undefined,
                      'data-now': isNow || undefined,
                      'data-off': isOff || undefined,
                      'data-band': between && bandAt(day, between),
                    }
                    const isOfAnother = !day.startsWith(shown)
                    // React Aria turns off the days of another month. Here they can be
                    // pressed. The keys don't need them: they go on into that month.
                    return isOfAnother ? (
                      <td role="gridcell" aria-selected={marked && true} aria-current={now}>
                        <Button
                          slot={null}
                          excludeFromTabOrder
                          {...look}
                          aria-label={said}
                          data-far
                          isDisabled={isOff}
                          onPress={() => {
                            onPick(day)
                          }}
                        >
                          {date.day}
                        </Button>
                      </td>
                    ) : (
                      <CalendarCell
                        date={date}
                        {...look}
                        render={(props) => <div {...props} aria-label={said} aria-current={now} />}
                      >
                        {date.day}
                      </CalendarCell>
                    )
                  }}
                </CalendarGridBody>
              </CalendarGrid>
              <div role="status">{foot(looked)}</div>
            </>
          )
        }}
      </Calendar>
    </I18nProvider>
  )
}

function bandAt(day: string, [from, to]: readonly [string, string]) {
  if (day < from || day > to || from === to) return undefined
  return day === from ? 'from' : day === to ? 'to' : 'between'
}
