import { useState, type ComponentType } from 'react'
import { dayInWords, isDay, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt, endOfMonth, later } from '../../parts/days.ts'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { TokenPrice } from '../../wire/TokenPrice.ts'
import { formatLimit, formatMoney, parseDollarCents } from '../keys/money.ts'
import type { Period, Tokens } from '../usage-and-files.ts'
import { Explained } from './explained.tsx'
import { Numbers } from './numbers.tsx'
import { big, many, sum } from './words.ts'

export type Unit = 'tokens' | 'prices'
export interface Units {
  unit: Unit
  onUnit: (to: Unit) => void
}

export function UsageUnits({ unit, onUnit }: Units) {
  return <>
    <Segments label="Show usage in" choices={[{ id: 'tokens', name: 'Tokens' }, { id: 'prices', name: 'At API prices' }]} value={unit} onChange={onUnit} />
    <Explained what="At API prices"><p>What the same tokens would cost with an API key. You didn’t pay this.</p></Explained>
  </>
}

export function periodDates(period: Period, dates: string, today: string) {
  const first = today.slice(0, 8) + '01'
  if (period === 'month') return { from: first, to: today }
  if (period === 'last') return { from: later(first, { months: -1 }), to: later(first, { days: -1 }) }
  const [from, to] = dates.split('..')
  if (from && to && isDay(from) && isDay(to) && from <= to) return { from, to }
  return { from: later(today, { days: -29 }), to: today }
}

export const money = (micros: number) => formatMoney(micros).replace(/\.00$/, '')
export const priceOf = (price?: TokenPrice) => price ? money(price.micros) + (price.partial ? ' (partial)' : '') : 'No price known'

export function usageSum(days: Tokens['days'], unit: Unit) {
  return sum(days.map((day) => unit === 'prices' ? day.would_have_cost?.micros ?? null : day.tokens))
}

export function compare(days: Tokens['days'], before: Tokens['days'], unit: Unit) {
  const now = usageSum(days, unit)
  const previous = usageSum(before, unit)
  if (now === null || before.length !== days.length) return ''
  if (previous === null) return `No ${unit === 'prices' ? 'price' : 'count'} known for the previous ${many(before.length, 'day')}.`
  const known = (day: Tokens['days'][number]) => unit === 'tokens' ? day.tokens !== null : day.would_have_cost && !day.would_have_cost.partial
  const amount = unit === 'prices' ? money(previous) : big(previous)
  const period = `previous ${many(before.length, 'day')}`
  if (!before.every(known) || !days.every(known)) return `Part of the comparison is unknown. The ${period} came to ${amount} for the part counted.`
  if (previous === now) return `The same as the ${period}`
  if (previous === 0) return `The ${period} came to ${amount}.`
  const change = Math.abs((now - previous) * 100 / previous)
  return `${change < 1 ? 'Under 1' : String(Math.round(change))}% ${now > previous ? 'more' : 'less'} than the ${period} (${amount})`
}

export function Amounts({ tokens, spent }: { tokens: Tokens | null; spent: Tokens['spent'] }) {
  const price = tokens?.would_have_cost
  const amount = price?.dollars
  const missing = price?.without ?? []
  return <div className="usage-amounts">
    {tokens && <>At API prices: <strong>{amount == null ? 'No price known' : money(amount * 1e6)}</strong>{amount != null && missing.length > 0 && (missing.length === 1 ? <> (excluding <Words>{missing[0] ?? ''}</Words>)</> : ' (partial)')}. </>}
    {spent && <>Spent with keys: <strong>{spent.unknown && !spent.reported && !spent.estimated ? 'Unknown' : formatMoney(spent.reported + spent.estimated)}
      {spent.estimated > 0 && `, ${formatMoney(spent.estimated)} of it estimated`}</strong>.{spent.unknown > 0 && ` No price known for ${many(spent.unknown, 'reply', 'replies')}.`}</>}
  </div>
}

export function Summary({ tokens, unit }: { tokens: Tokens; unit: Unit }) {
  const today = useClock(dayAt)
  const { days, previous, would_have_cost: price } = tokens
  const first = days[0]?.day
  const last = days.at(-1)?.day
  const count = usageSum(days, 'tokens')
  const comparison = previous && compare(days, previous, unit)
  const missing = price?.without ?? []
  return <div className="usage-summary">
    <strong>{unit === 'tokens' ? count === null ? 'Not counted' : `${big(count)} tokens` : price?.dollars == null ? 'No price known' : money(price.dollars * 1e6)}</strong>
    {first && last && <span>{dayInWords(first, today, 'plain')}{first !== last && ` – ${dayInWords(last, today, 'plain')}`}{comparison && ` · ${comparison}`}</span>}
    {missing.length > 0 && <span>No price known for <Words>{missing.join(', ')}</Words></span>}
    <span>Included in your plan</span>
  </div>
}

export function Sources({ sources }: Pick<Tokens, 'sources'>) {
  const today = useClock(dayAt)
  if (!sources?.length) return null
  return <> Prices from {sources.map(([company, page, day, model], i) => (
    <span key={JSON.stringify([company, page, day, model])}>{i > 0 && ' · '}{model && <><Words>{model}</Words> by </>}
      <TextLink href={page}>{model ? 'OpenRouter’s list' : company}</TextLink>, {dayInWords(day, today, 'plain')}</span>
  ))}.</>
}

type Account = Tokens['accounts'][number]
export interface PlanProps {
  account: Account
  months: number
  off?: string | undefined
}
export type PriceField = ComponentType<PlanProps>

/** One whole month costs the same whether it has 28 or 31 days. */
export function monthsShown(days: Tokens['days']) {
  let months = 0
  for (let i = 0; i < days.length;) {
    const first = days[i]?.day
    if (!first) break
    const length = Number(endOfMonth(first).slice(-2))
    const n = Math.min(days.length - i, length - Number(first.slice(-2)) + 1)
    months += n / length
    i += n
  }
  return months
}

export function PlanPrice({ account, months, cents, onPrice, off, writing, sending, initialText }: PlanProps & {
  cents: number | null
  onPrice: (value: number | null, then: () => void) => void
  initialText?: string | undefined
  writing?: Drafting
  sending?: Sending
}) {
  const [open, setOpen] = useState(initialText !== undefined)
  const [typedHere, setText] = useState(initialText ?? '')
  const field = `monthly ${account.key}`
  const draft = writing?.drafts[field]
  const text = draft?.text ?? typedHere
  const price = account.counts?.would_have_cost
  const ratio = cents && months && price && !price.partial ? price.micros / (10_000 * cents * months) : null
  const shown = cents === null ? 'Add price…' : `${formatLimit({ cents })} a month`
  const typed = text.trim() === '' ? null : /^\$?0(?:\.0{1,2})?$/.test(text.trim()) ? 0 : parseDollarCents(text)
  const wrong = typed === null && text.trim() !== ''
  const close = () => { setOpen(false); sending?.forget?.() }
  const save = () => {
    if (wrong || off || sending?.isSaving) return
    onPrice(typed, () => {
      writing?.putAway(field, text)
      setOpen(false)
    })
  }
  return <>
    <Button look="text" label={draft ? `Go on writing the plan price for ${account.name}` : `${cents === null ? 'Add' : 'Change'} plan price for ${account.name}${cents === null ? '' : ', ' + shown}`} onPress={() => { setText(cents === null ? '' : String(cents / 100)); setOpen(true) }}>{draft && !open ? 'Go on writing' : shown}</Button>
    {ratio !== null && <span className="muted"> · {ratio > 0 && ratio < 0.1 ? 'less than 0.1' : `about ${String(ratio >= 2 ? Math.round(ratio) : Math.round(ratio * 10) / 10)}`} times that</span>}
    <Dialog isOpen={open} width={430} title="What does your plan cost?" sub={account.name} onClose={close}
      note="Optional. We’ll only ask once." actions={<><Button onPress={close}>{cents === null ? 'Skip' : 'Cancel'}</Button>
        <Button look="primary" off={off} isPending={sending?.isSaving ?? false} isDisabled={wrong} onPress={save}>Save</Button></>}>
      <div className="usage-monthly"><span>Monthly price</span> $
        <Field label="Monthly price" hideLabel inputMode="decimal" autoFocus value={text} width={110} onChange={(value) => { setText(value); sending?.changed?.(); writing?.write(field, value) }} off={off}
          error={wrong ? 'Enter a price in dollars and cents.' : sending?.refused} onKeyDown={(e) => { if (e.key === 'Enter') save() }} />
      </div>
    </Dialog>
  </>
}

export function AccountPrices({ tokens, Price, off }: { tokens: Tokens; Price: PriceField; off: string | undefined }) {
  const [limit, setLimit] = useState(6)
  const accounts = tokens.accounts.filter((a) => a.counts)
  if (!accounts.length) return null
  const months = monthsShown(tokens.days)
  return <div className="usage-accounts">
    <div className="usage-price-rows">
      <Numbers label="Plan usage by account" heads={[{ name: 'Account' }, { name: 'Tokens', width: 76, isNumber: true }, { name: 'At API prices', width: 132, isNumber: true }, { name: 'Your plan', width: 286 }]}>
        {accounts.slice(0, limit).map((account) => {
          const counts = account.counts
          if (!counts) return null
          const name = account.program && !account.name.startsWith(account.program) ? `${account.program}, ${account.name}` : account.name
          return <tr key={account.key} data-key={account.key}>
            <th scope="row"><Words>{name}</Words></th>
            <td data-number>{big(counts.read + counts.written)}</td>
            <td data-number>{counts.sessions ? priceOf(counts.would_have_cost) : '—'}</td>
            <td><Price account={account} months={months} off={off} /></td>
          </tr>
        })}
      </Numbers>
    </div>
    {limit < accounts.length && <Button look="text" again onPress={() => { setLimit(limit + 100) }}>Show {Math.min(100, accounts.length - limit)} more</Button>}
    {limit > 6 && <Button look="text" onPress={() => { setLimit(6) }}>Show fewer</Button>}
  </div>
}
