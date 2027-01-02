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
import { useClock } from '../../parts/ago.tsx'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import { planRef } from '../crew/words.ts'
import { keyRowOf } from '../keys/chat-keys.ts'
import type { MoreOfModels } from './not-in-wire.ts'
import { accountOf, inPicker, isSamePlace, modelOf, placeName, type ChatAccount } from './words.ts'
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

/** `spent`: this month on a key, in millionths of a dollar. There can be no limit then. */
type UsageWindow = Limit & { spent?: number }

const USUAL_KEY_MARKS = [80, 95]

const spentMarks = (rules: TellAt[] | null) =>
  (rules ?? []).flatMap((one) => one !== 'full_again' && 'spent' in one && one.spent.amount.currency === 'USD' ? [one.spent.amount.micros] : [])

export function keyWindows(row: KeyRow, now: number, rules: TellAt[] | null): UsageWindow[] {
  if (row.state !== 'saved') return []
  const all: UsageWindow[] = []
  const add = (name: string, left: number, of: number | null, end: number | null, spent?: number) => {
    const a: Allowance = { name, models: 'all', left: { money: { left, of } }, starts_anew: end, window: null, holds: 'together', costs_money: true, runs_out: null }
    all.push({ ...limitOf(a), ...(spent !== undefined && { spent }) })
  }
  const { day, month } = row.settings.limits
  if (!row.today_unknown && day !== 'no') add('Daily limit', Math.max(0, day.cents * 10000 - row.today), day.cents * 10000, row.day_ends)
  if (!row.unknown && month !== 'no') add('Monthly limit', Math.max(0, month.cents * 10000 - row.spent), month.cents * 10000, row.month_ends, row.spent)
  if (!row.unknown && month === 'no' && spentMarks(rules).length > 0) all.push({ name: 'Monthly limit', used: null, full_again: row.month_ends, runs_out: null, stops_all: null, spent: row.spent })
  if (row.left_there && now - row.left_there[1] <= hour) add('Balance', Math.max(0, row.left_there[0]), null, null)
  return all
}

/** How long a limit goes on for, in minutes: as its program says, or as its name does. */
function lengthOf({ name, allowance }: Limit): number | null {
  if (allowance?.window) return allowance.window
  if (/\bweek\b/i.test(name)) return 10080
  const span = /(\d+) (minute|hour|day)s$/i.exec(name)
  return span ? Number(span[1]) * ({ minute: 1, hour: 60, day: 1440 }[(span[2] ?? '').toLowerCase()] ?? 1) : null
}

/** The shares at which the line comes. What the owner chose in the notices decides, and no number
    of ours stands beside it. Short limits count here from the start, which they don't in the Inbox. */
function sharesOf(limit: Limit, nearly: number | null, rules: TellAt[] | null, now: number, isKey: boolean): number[] {
  const length = lengthOf(limit)
  const isLong = length === null ? limit.full_again !== null && limit.full_again - now >= 1440 * 60_000 : length >= 1440
  if (isKey) return rules ? rules.flatMap((one) => one !== 'full_again' && 'of_limit' in one ? [one.of_limit.percent] : []) : USUAL_KEY_MARKS
  const usual = nearly === null ? [] : nearly < 95 ? [nearly, 95] : [nearly]
  if (!rules) return usual
  const chosen = rules.flatMap((one) => {
    if (one === 'full_again' || !('used' in one)) return []
    const { percent, allowance } = one.used
    return allowance === null || allowance === limit.name || (allowance === 'day+' && isLong) ? [percent] : []
  })
  return chosen.length > 0 || isLong || rules.length === 0 ? chosen : usual
}

/** How many of the owner's numbers a limit has passed, and 100 once nothing is left. */
function bandOf(limit: UsageWindow, nearly: number | null, rules: TellAt[] | null, now: number, isKey: boolean) {
  const { used, allowance, spent } = limit
  const left = allowance?.left
  if (left && 'money' in left && left.money.of === null) {
    if (left.money.left === 0) return 100
    return (rules ?? []).filter((one) => one !== 'full_again' && 'left' in one && one.left.amount.currency === 'USD' && left.money.left <= one.left.amount.micros).length
  }
  if (left && 'credits' in left) {
    if (left.credits === 0) return 100
    return (rules ?? []).filter((one) => one !== 'full_again' && 'left_credits' in one && left.credits <= one.left_credits.credits).length
  }
  if (used !== null && used >= 100) return 100
  const amounts = spent === undefined ? 0 : spentMarks(rules).filter((mark) => spent >= mark).length
  // A share that was divided can end a hair below its number.
  const shares = used === null ? [] : [...new Set(sharesOf(limit, nearly, rules, now, isKey))].filter((mark) => used + 1e-9 >= mark)
  return amounts + shares.length
}

type PutAway = [name: string, again: number | null, band: number]

function putAways(text: string): PutAway[] {
  try {
    const all: unknown = JSON.parse(text)
    if (Array.isArray(all)) return all.filter((one): one is PutAway => Array.isArray(one) && typeof one[0] === 'string' && typeof one[2] === 'number')
  } catch { /* Nothing was put away yet. */ }
  return []
}

/** Some programs say the same reset a few seconds off each time. */
const isSameReset = (a: number | null, b: number | null) => a === b || (a !== null && b !== null && Math.abs(a - b) < 300_000)

/** One line even when several limits apply. An unknown reset cannot promise an earlier return.
    × puts all of them away, each until its own next number or reset. `rules`: what the owner chose
    in the notices, or null as long as they chose nothing. */
export function warning(windows: UsageWindow[], now: number, nearly: number | null, rules: TellAt[] | null, hidden: string, isKey = false) {
  const current = windows.filter((one) => one.full_again === null || one.full_again > now)
  const low = current.map((one) => ({ one, band: bandOf(one, nearly, rules, now, isKey) })).filter(({ band }) => band > 0)
  const empty = low.some(({ band }) => band === 100)
  const away = putAways(hidden)
  const isAway = ({ one, band }: (typeof low)[number]) => away.some(([name, again, was]) => name === one.name && was >= band && isSameReset(again, one.full_again))
  const first = low.filter((each) => (empty ? each.band === 100 : !isAway(each))).sort((a, b) =>
    ((a.one.full_again ?? Infinity) - (b.one.full_again ?? Infinity)) * (empty ? -1 : 1))[0]
  if (!first) return
  // What was put away stays so while its use goes a little down and up again.
  const kept = away.filter(([name, again]) => (again === null || again > now) && !low.some(({ one }) => one.name === name))
  const mark = JSON.stringify([...low.map(({ one, band }): PutAway => [one.name, one.full_again, band]), ...kept])
  return { one: first.one, empty, mark, current }
}

export function resetTime(at: number, now: number) {
  return when(at, now, 'on') === 'today' ? when(at, now, 'time') : when(at, now, 'at')
}

/** "5-hour", "weekly", "weekly Opus" and "30-day". Any other is called as its program does. */
function whichLimit(name: string, window: number | null | undefined) {
  const model = /^this week, (?!all models$)(.+)$/i.exec(name)?.[1]
  if (model) return `weekly ${model}`
  if (window === 10080 || /^(this )?week(, all models)?$/i.test(name)) return 'weekly'
  const span = /^(\d+) (minute|hour|day)s$/i.exec(name)
  if (span) return `${span[1] ?? ''}-${(span[2] ?? '').toLowerCase()}`
  return window === 300 ? '5-hour' : name
}

const isOnlySpent = ({ spent, allowance }: UsageWindow) => spent !== undefined && !allowance

function headline({ used, name, allowance, spent }: UsageWindow, empty: boolean, label: string) {
  if (spent !== undefined && !allowance) return `You’ve spent ${formatMoney(spent)} this month.`
  const left = allowance?.left
  if (left && 'money' in left) {
    const { of, left: n } = left.money
    return of === null ? `${label} has ${formatMoney(n)} left.` : `You’ve spent ${formatMoney(of - n)} of your ${formatMoney(of)} limit.`
  }
  if (left && 'credits' in left) return `${label} has ${left.credits.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${left.credits === 1 ? 'credit' : 'credits'} left.`
  const which = whichLimit(name, allowance?.window)
  const limit = /limit$/i.test(which) ? which : `${which} limit`
  if (empty) return `You’ve reached your ${limit}.`
  if (used === null) return ''
  return `You’ve used ${String(Math.min(99, Math.floor(used)))}% of your ${limit}.`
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
  const chosen = Array.isArray(own) ? own : all
  const rules = Array.isArray(chosen) ? chosen as TellAt[] : null
  const windows = api ? keyWindows(api, now, rules) : planWindows(known, family, now, page, model ?? undefined)
  const low = warning(windows, now, answer ? answer.settings.numbers.nearly : 90, rules, hidden, api !== undefined)
  if (!low) return null
  const { one, empty, current, mark } = low
  // Other model groups belong in Details, even when they can't delay this chat.
  const other = !known || now - known.at > hour ? [] : known.allowances.filter((a) =>
    (a.starts_anew === null || a.starts_anew > now) && !current.some((limit) => limit.name === a.name)).map(limitOf)
  const reset = one.full_again === null ? undefined : resetTime(one.full_again, now)
  const again = one.full_again === null || isOnlySpent(one) ? undefined : when(one.full_again, now, 'at').replace(/^today at /, 'at ')
  return <div className="usage-line" data-empty={empty || undefined}>
    {details && <div className="usage-more">
      <strong><Words>{label}</Words></strong>
      {[...current, ...other].map((limit) => isOnlySpent(limit) ? <p key={limit.name}>{headline(limit, false, label)}</p> : <LimitBar key={limit.name} limit={limit} />)}
    </div>}
    <div className="usage-strip">
      <div role="status"><Icon name={api ? 'key' : 'away'} size={16} />
        <span><strong><Words>{headline(one, empty, label)}</Words></strong>{' '}
        {empty && page ? (reset ? `Your next message will wait until ${reset}.` : 'Your next message will wait until you can use this account again.') : again && `Resets ${again}.`}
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

/** What a message that waits for a limit says, and whether the line stands in for the card. */
export function useLimitWait({ chat, said }: ChatPage) {
  const waiting = typeof chat.state === 'object' && typeof chat.state.waits === 'object' && 'limit' in chat.state.waits ? chat.state.waits.limit : undefined
  const until = useClock((now) => waiting?.until ? resetTime(waiting.until, now) : '')
  const isQueued = waiting !== undefined && said.some(({ state }) => state === 'waits')
  return {
    hidesCard: isQueued || (waiting !== undefined && said.length === 0),
    waitsFor: isQueued ? (until ? `Waits until ${until}` : 'Waiting for the account to be available again') : undefined,
  }
}

interface InChatProps {
  page: ChatPage
  isShown: boolean | undefined
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  companyKeys?: CompanyKeys | undefined
  more: MoreOfModels
  /** Why nothing can be changed now. */
  off?: string | undefined
  onOther: () => void
}

/** The line of the account or key that this chat uses, wherever the chat stands. */
export function ChatUsage({ page, isShown, models, accounts, companyKeys, more, off, onOther }: InChatProps) {
  const { chat } = page
  const account = accountOf(chat.place, accounts)?.account
  const api = keyRowOf(chat.place, companyKeys)
  if (!isShown || (!account && !api)) return null
  const own = modelOf(chat, models)
  // A chat that works in a folder goes on only with what the Mac allows there.
  const canSwitch = off === undefined && (chat.work
    ? page.switch_off === undefined && Object.keys(page.switches ?? {}).some((id) => id !== String(own?.id))
    : inPicker(models, accounts, more, '').groups.some((g) => g.models.some((m) => !isSamePlace(m.place, chat.place)))
      || companyKeys?.keys.some((k) => k.state === 'saved' && k.id !== api?.id))
  return <UsageLine page={page} scope={String(chat.id)}
    account={account ? planRef(account.program, account.id) : `key/${String(api?.id)}`}
    label={placeName(chat.place, accounts, undefined, companyKeys?.keys)} known={account?.allowances} family={account?.family ?? ''} api={api}
    onSwitch={canSwitch ? onOther : undefined} />
}
