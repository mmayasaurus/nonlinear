import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { when } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { useAnswer, usePref, usePrefValue } from '../../store/hooks.tsx'
import type { Allowance } from '../../wire/Allowance.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { KnownAllowances } from '../../wire/KnownAllowances.ts'
import type { TellAt } from '../../wire/TellAt.ts'
import { useNow } from '../rooms/use-now.ts'
import { formatMoney } from '../keys/money.ts'
import type { Limit } from '../usage-and-files.ts'
import { limitOf } from '../usage/from-server.ts'
import { LimitBar } from '../usage/plans.tsx'
import './usage-line.css'

const hour = 3_600_000

export function planWindows(known: KnownAllowances | null | undefined, family: string, now: number, page?: ChatPage, model = page?.chat.model) {
  const windows = !known || now - known.at > hour ? [] : known.allowances.filter(({ models, holds, costs_money }) => {
    if (holds !== 'together' || costs_money) return false
    if (typeof models === 'string') return models === 'all'
    if ('families' in models) return models.families.some((one) => one.toLowerCase() === family.toLowerCase())
    return !model || models.named.some((one) => one.toLowerCase() === model.toLowerCase())
  }).map(limitOf)
  const latest = page?.limit
  const state = page?.chat.state
  const waiting = typeof state === 'object' && typeof state.waits === 'object' && 'limit' in state.waits
  if (latest && page.limit_at !== undefined && (waiting || now - page.limit_at <= hour) && (!known || page.limit_at >= known.at)) {
    const readings = [latest, ...page.other_limits ?? []]
    return [...windows.filter((one) => !readings.some((reading) => reading.name === one.name)),
      ...readings.map((one) => ({ ...one, stops_all: null }))]
  }
  return windows
}

function keyWindows(row: KeyRow, now: number): Limit[] {
  if (row.state !== 'saved') return []
  const all: Limit[] = []
  const add = (name: string, left: number, of: number | null, end: number | null) => {
    const a: Allowance = { name, models: 'all', left: { money: { left, of } }, starts_anew: end, window: null, holds: 'together', costs_money: true, runs_out: null }
    all.push(limitOf(a))
  }
  const { day, month } = row.settings.limits
  if (!row.today_unknown && day !== 'no') add('Daily limit', Math.max(0, day.cents * 10000 - row.today), day.cents * 10000, row.day_ends)
  if (!row.unknown && month !== 'no') add('Monthly limit', Math.max(0, month.cents * 10000 - row.spent), month.cents * 10000, row.month_ends)
  if (row.left_there && now - row.left_there[1] <= hour) add('Balance', Math.max(0, row.left_there[0]), null, null)
  return all
}

function bandOf({ used, allowance }: Limit, nearly: number | null, rules: TellAt[]) {
  const left = allowance?.left
  if (left && 'money' in left && left.money.of === null) {
    if (left.money.left === 0) return 100
    return rules.some((one) => one !== 'full_again' && 'left' in one && one.left.amount.currency === 'USD' && left.money.left <= one.left.amount.micros) ? 1 : 0
  }
  if (left && 'credits' in left) {
    if (left.credits === 0) return 100
    return rules.some((one) => one !== 'full_again' && 'left_credits' in one && left.credits <= one.left_credits.credits) ? 1 : 0
  }
  if (used === null) return 0
  return used >= 100 ? 100 : used >= 95 ? 95 : nearly !== null && used >= nearly ? nearly : 0
}

/** One line even when several limits apply. An unknown reset cannot promise an earlier return. */
export function warning(windows: Limit[], now: number, nearly: number | null, rules: TellAt[], hidden: string) {
  const current = windows.filter((one) => one.full_again === null || one.full_again > now)
  const low = current.map((one) => ({ one, band: bandOf(one, nearly, rules) })).filter(({ band }) => band > 0)
  const empty = low.some(({ band }) => band === 100)
  const first = low.filter(({ band }) => !empty || band === 100).sort((a, b) =>
    ((a.one.full_again ?? Infinity) - (b.one.full_again ?? Infinity)) * (empty ? -1 : 1))[0]
  if (!first) return
  const { one, band } = first
  const mark = JSON.stringify([one.name, one.full_again, band])
  if (!empty && hidden === mark) return
  return { one, empty, mark, current }
}

export function resetTime(at: number, now: number) {
  return when(at, now, 'on') === 'today' ? when(at, now, 'time') : when(at, now, 'at')
}

function headline({ used, name, allowance }: Limit, empty: boolean, label: string) {
  const left = allowance?.left
  if (left && 'money' in left) {
    const { of, left: n } = left.money
    return of === null ? `${formatMoney(n)} left at ${label}.` : `${formatMoney(of - n)} of your ${formatMoney(of)} limit is used.`
  }
  if (left && 'credits' in left) return `${String(left.credits)} credits left at ${label}.`
  const window = allowance?.window
  const which = window === 300 || /^5 hours$/i.test(name) ? '5-hour' : window === 10080 || /^(this )?week$/i.test(name) ? 'weekly' : name
  const limit = /limit$/i.test(which) ? which : `${which} limit`
  if (empty) return `You’ve used all of your ${limit}.`
  if (used === null) return ''
  return `${String(Math.min(99, Math.floor(used)))}% of your ${limit} is used.`
}

interface Props {
  scope: string
  account: string
  label: string
  known?: KnownAllowances | null | undefined
  family?: string
  model?: string | null | undefined
  api?: KeyRow | undefined
  page?: ChatPage
  onSwitch?: (() => void) | undefined
}

/** This view belongs only to the owner. No message or context is written. */
export function UsageLine({ scope, account, label, known, family = '', model, api, page, onSwitch }: Props) {
  const [show] = usePref<boolean>('chat.usage', true)
  const [hidden, hide] = usePref<string>(`chat.hidden.${scope}.${account}`, '')
  const all = usePrefValue('tell_at.all')
  const own = usePrefValue(`tell_at.${account}`)
  const { answer } = useAnswer({ window: 'crew_talk' }, { parts: ['crew'] })
  const [details, open] = useState(false)
  const now = useNow()
  if (!show) return null
  const windows = api ? keyWindows(api, now) : planWindows(known, family, now, page, model ?? undefined)
  const rules = Array.isArray(own) ? own : all
  const choices = Array.isArray(rules) ? rules as TellAt[] : []
  const keyPercent = choices.flatMap((one) => one !== 'full_again' && 'of_limit' in one ? [one.of_limit.percent] : [])
  const nearly = api ? (keyPercent.length ? Math.min(...keyPercent) : 80) : answer ? answer.settings.numbers.nearly : 90
  const low = warning(windows, now, nearly, choices, hidden)
  if (!low) return null
  const { one, empty, current, mark } = low
  // Other model groups belong in Details, even when they can't delay this chat.
  const other = !known || now - known.at > hour ? [] : known.allowances.filter((a) =>
    (a.starts_anew === null || a.starts_anew > now) && !current.some((limit) => limit.name === a.name)).map(limitOf)
  const reset = one.full_again === null ? undefined : resetTime(one.full_again, now)
  const again = one.full_again === null ? undefined : when(one.full_again, now, 'at').replace(/^today at /, 'at ')
  return <div className="usage-line" data-empty={empty || undefined}>
    {details && <div className="usage-more">
      <strong><Words>{label}</Words></strong>
      {[...current, ...other].map((limit) => <LimitBar key={limit.name} limit={limit} />)}
    </div>}
    <div className="usage-strip">
      <div role="status"><Icon name={api ? 'key' : 'away'} size={16} />
        <span><strong><Words>{headline(one, empty, label)}</Words></strong>{' '}
        {empty && page ? (reset ? `Your next message will wait until ${reset}.` : 'Your next message will wait until more is available.') : again && `Resets ${again}.`}
        </span>
      </div>
      <div className="usage-actions">
      <Button look="text" size="snug" aria-expanded={details} onPress={() => { open(!details) }}>Details <Icon name="chevron" size={12} /></Button>
      {onSwitch && <Button look={empty ? 'primary' : 'text'} size="snug" onPress={onSwitch}>Switch AI…</Button>}
      </div>
      {!empty && <IconButton label="Dismiss usage warning" icon="close" onPress={() => { hide(mark) }} />}
    </div>
  </div>
}
