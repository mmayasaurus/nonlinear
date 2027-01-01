import { useRef, useState, type ComponentType, type ReactNode } from 'react'
import { dayInWords, isDay, useClock } from '../../parts/ago.tsx'
import { offToWrite } from '../../parts/away.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Button } from '../../parts/button.tsx'
import { dayAt, endOfMonth, later } from '../../parts/days.ts'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { listed } from '../../parts/listed.ts'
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
    <Segments label="Show usage as" choices={[{ id: 'tokens', name: 'Tokens' }, { id: 'prices', name: 'Estimated API cost' }]} value={unit} onChange={onUnit} />
    <Explained what="Estimated API cost"><p>This estimate shows what your usage would have cost at API rates.</p></Explained>
  </>
}

export function periodDates(period: Period, dates: string, today: string) {
  const first = today.slice(0, 8) + '01'
  if (period === 'month') return { from: first, to: today }
  if (period === 'last') return { from: later(first, { months: -1 }), to: later(first, { days: -1 }) }
  const [from, to] = dates.split('..')
  if (from && to && isDay(from) && isDay(to) && from <= to) return { from: from > today ? today : from, to: to > today ? today : to }
  return { from: later(today, { days: -29 }), to: today }
}

export const money = (micros: number) => micros === 0 ? formatMoney(0) : formatMoney(micros).replace(/\.00$/, '')
export const priceOf = (price?: TokenPrice) => price ? money(price.micros) + (price.partial ? ' (some prices unavailable)' : '') : 'Price unavailable'

export function usageSum(days: Tokens['days'], unit: Unit) {
  return sum(days.map((day) => unit === 'prices' ? day.would_have_cost?.micros ?? null : day.tokens))
}

export function compare(days: Tokens['days'], before: Tokens['days'], unit: Unit) {
  const now = usageSum(days, unit)
  const previous = usageSum(before, unit)
  if (!before.length || now === null || before.length !== days.length) return ''
  const period = `previous ${many(before.length, 'day')}`
  if (previous === null) return unit === 'prices' && before.some((day) => day.tokens !== null)
    ? `API prices are unavailable for the ${period}.` : `No count known for the ${period}.`
  const known = (day: Tokens['days'][number]) => unit === 'tokens' ? day.tokens !== null : day.would_have_cost && !day.would_have_cost.partial
  const amount = unit === 'prices' ? money(previous) : big(previous)
  if (!before.every(known) || !days.every(known)) return unit === 'prices'
    ? `Some usage data is missing. The estimated API cost for the ${period} was ${amount} based on available data.`
    : `Part of the comparison is unknown. The ${period} came to ${amount} for the part counted.`
  if (previous === now) return `The same as the ${period}`
  if (previous === 0) return unit === 'prices' ? `Estimated API cost for the ${period}: ${amount}` : `The ${period} came to ${amount}.`
  const change = Math.abs((now - previous) * 100 / previous)
  const percent = `${change < 1 ? 'Under 1' : String(Math.round(change))}%`
  if (unit === 'prices') return `${percent} ${now > previous ? 'higher' : 'lower'} than the ${period}${before.length === 1 ? '’s' : '’'} estimated API cost of ${amount}`
  return `${percent} ${now > previous ? 'more' : 'less'} than the ${period} (${amount})`
}

function periodPrice({ would_have_cost: price, days }: Tokens) {
  if (price) return price.dollars === null ? 'Price unavailable' : money(price.dollars * 1e6)
  return usageSum(days, 'prices') === 0 ? money(0) : 'Not counted'
}

export function Amounts({ tokens, spent }: { tokens: Tokens | null; spent: Tokens['spent'] }) {
  const price = tokens?.would_have_cost
  const amount = price?.dollars
  const missing = price?.without ?? []
  return <div className="usage-amounts">
    {tokens && <>Estimated API cost: <strong>{periodPrice(tokens)}</strong>{amount != null && missing.length > 0 && ' (some prices unavailable)'}. This is a comparison, not a bill. </>}
    {spent && <>API key spending: <strong>{spent.unknown && !spent.reported && !spent.estimated ? 'Unknown' : formatMoney(spent.reported + spent.estimated)}</strong>
      {spent.estimated > 0 && ` (includes ${formatMoney(spent.estimated)} in estimated charges)`}.{spent.unknown > 0 && ` The total excludes ${many(spent.unknown, 'reply', 'replies')} with unknown costs.`}</>}
  </div>
}

export function Summary({ tokens, unit, covered }: { tokens: Tokens; unit: Unit; covered: boolean }) {
  const today = useClock(dayAt)
  const { days, previous, would_have_cost: price } = tokens
  const first = days[0]?.day
  const last = days.at(-1)?.day
  const count = usageSum(days, 'tokens')
  const comparison = previous && compare(days, previous, unit)
  const missing = price?.without ?? []
  return <div className="usage-summary">
    <strong>{unit === 'tokens' ? count === null ? 'Not counted' : `${big(count)} tokens` : `Estimated API cost: ${periodPrice(tokens)}`}</strong>
    {first && last && <span>{dayInWords(first, today, 'plain')}{first !== last && ` – ${dayInWords(last, today, 'plain')}`}{comparison && ` · ${comparison}`}</span>}
    {missing.length > 0 && <span><Words>{listed(missing)}</Words> {missing.length === 1 ? 'is excluded from the estimate because its price is unavailable.' : 'are excluded from the estimate because their prices are unavailable.'}</span>}
    {covered && count !== null && count > 0 && <span className="usage-coverage">Your plan covers this usage.</span>}
  </div>
}

export function Sources({ sources }: Pick<Tokens, 'sources'>) {
  const today = useClock(dayAt)
  if (!sources?.length) return null
  return <> {sources.map(([company, page, day, model], i) => (
    <span key={JSON.stringify([company, page, day, model])}>{i > 0 && ' · '}{model ? <><Words>{model}</Words> pricing from </> : 'Prices from '}
      <TextLink href={page}>{model ? 'OpenRouter' : company}</TextLink>, {dayInWords(day, today, 'plain')}</span>
  ))}.</>
}

type Account = Tokens['accounts'][number]
export interface PlanProps {
  account: Account
  planDrafts?: { writing: Drafting; drop: (field: string) => void; plan: string; setPlan: (plan: string) => void } | undefined
  months: number
  countedDays?: number | undefined
  off?: string | undefined
}
export type PriceField = ComponentType<PlanProps>

/** One whole month costs the same whether it has 28 or 31 days. */
export function monthsShown(days: Tokens['days']) {
  let months = 0
  for (let i = 0; i < days.length;) {
    const first = days[i]?.day
    if (!first) break
    const end = endOfMonth(first)
    let counted = 0
    while (i < days.length && (days[i]?.day ?? '') <= end) {
      if (days[i]?.tokens !== null) counted++
      i++
    }
    months += counted / Number(end.slice(-2))
  }
  return months
}

function comparedWithPlan(ratio: number) {
  const times = Math.round(ratio * 10) / 10
  if (ratio < 1) return ratio > 0 && ratio < 0.01 ? 'less than 1% as much as your plan' : `about ${String(Math.round(ratio * 100))}% as much as your plan`
  if (times === 1) return 'about the same as your plan'
  return `about ${String(ratio >= 2 ? Math.round(ratio) : times)} times as much as your plan`
}

function monthly(text: string) {
  return /^\$?0(?:\.0{1,2})?$/.test(text.trim()) ? 0 : parseDollarCents(text)
}

export function PlanPrice({ account, months, countedDays, cents, onPrice, off, planDrafts, sending, initialText }: PlanProps & {
  cents: number | null
  onPrice: (value: number | null, then: () => void) => void
  initialText?: string | undefined
  sending?: Sending
}) {
  const [openedHere, setOpen] = useState(initialText !== undefined)
  const chosen = planDrafts?.plan === account.key && !offToWrite(off)
  const open = openedHere || chosen
  const writing = planDrafts?.writing
  const [typedHere, setText] = useState(initialText ?? '')
  const revision = useRef(0)
  const field = `monthly ${account.key}`
  const draft = writing?.drafts[field]
  const text = draft?.text ?? typedHere
  const price = account.counts?.would_have_cost
  const ratio = cents && months && price && !price.partial ? price.micros / (10_000 * cents * months) : null
  const shown = draft && !open ? 'Resume editing' : cents === null ? 'Add plan price…' : `${formatLimit({ cents })} a month`
  const typed = monthly(text)
  const wrong = typed === null && text.trim() !== ''
  const close = () => {
    setOpen(false)
    sending?.forget?.()
    if (chosen) planDrafts.setPlan('')
  }
  const edit = () => {
    setText(cents === null ? '' : String(cents / 100))
    // Keep the row in sight even if clearing the field takes it out of Drafts.
    if (planDrafts) planDrafts.setPlan(account.key)
    else setOpen(true)
  }
  const discard = () => {
    planDrafts?.drop(field)
    close()
  }
  const save = (value: number | null) => {
    if (off || sending?.isSaving) return
    const sent = revision.current
    onPrice(value, () => {
      writing?.putAway(field, text, account.name)
      if (revision.current === sent) close()
    })
  }
  const change = (value: string) => {
    revision.current++
    setText(value)
    sending?.changed?.()
    if (!value.trim() || (cents !== null && monthly(value) === cents && !sending?.isSaving)) writing?.throwAway(field)
    else writing?.write(field, value, account.name)
  }
  return <>
    <Button look="text" off={offToWrite(off)} label={cents === null || (draft && !open) ? `${shown} for ${account.name}` : `Edit monthly plan price for ${account.name}, currently ${shown}`} onPress={edit}>{shown}</Button>
    {ratio !== null && <span className="muted"> · API usage would cost {comparedWithPlan(ratio)}{countedDays !== undefined && `, based on ${many(countedDays, 'day')} of recorded usage`}</span>}
    <Dialog isOpen={open} width={430} title="How much do you pay per month?" sub={account.name} onClose={close}
      note="Enter your monthly price to compare it with the estimated API cost." actions={<>
        {draft && <Button off={offToWrite(off)} isDisabled={sending?.isSaving ?? false} onPress={discard}>Discard draft</Button>}
        {cents !== null && <Button off={off} isDisabled={sending?.isSaving ?? false} onPress={() => { save(null) }}>Remove plan price</Button>}
        <Button onPress={close}>{cents === null ? 'Skip' : 'Cancel'}</Button>
        <Button look="primary" off={off} isPending={sending?.isSaving ?? false} isDisabled={typed === null || typed === cents} onPress={() => { if (typed !== null) save(typed) }}>Save</Button></>}>
      <div className="usage-monthly"><span>Monthly price</span> $
        <Field label="Monthly price" hideLabel inputMode="decimal" autoFocus value={text} width={110} onChange={change} off={off}
          error={wrong ? 'Enter a price in dollars and cents.' : sending?.refused} onKeyDown={(e) => { if (e.key === 'Enter' && typed !== null && typed !== cents) save(typed) }} />
      </div>
    </Dialog>
  </>
}

function Fold({ name, press, returnTo }: { name: string; press: () => void; returnTo: () => HTMLElement | null }) {
  const box = useGoesAway<HTMLSpanElement>(returnTo)
  return <span ref={box}><Button look="text" again onPress={press}>{name}</Button></span>
}

export function UsageRows({ first, limit, more, onLimit, children }: {
  first: number; limit: number; more: number; onLimit: (limit: number) => void; children: ReactNode
}) {
  const rows = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const button = () => controls.current?.querySelector('button') ?? null
  const next = () => rows.current?.querySelector<HTMLElement>(`tbody tr:nth-child(${String(limit + 1)}) :is(button, a)`) ?? button()
  return <>
    <div className="usage-price-rows" tabIndex={limit > first ? 0 : undefined} ref={rows}>{children}</div>
    <div ref={controls}>
      {more > 0 && <Fold key={limit} name={`Show ${String(Math.min(100, more))} more`} press={() => { onLimit(limit + 100) }} returnTo={next} />}
      {limit > first && <Fold name="Show fewer" press={() => { onLimit(first) }} returnTo={button} />}
    </div>
  </>
}

export function AccountPrices({ tokens, Price, off, planDrafts }: Pick<PlanProps, 'planDrafts' | 'off'> & { tokens: Tokens; Price: PriceField }) {
  const [limit, setLimit] = useState(6)
  const priority = (a: Account) => planDrafts?.plan === a.key || planDrafts?.writing.drafts[`monthly ${a.key}`] ? 0 : a.counts?.sessions ? 1 : 2
  const accounts = tokens.accounts.filter((a) => a.counts).sort((a, b) => priority(a) - priority(b))
  const first = Math.max(6, accounts.filter((a) => priority(a) === 0).length)
  const shown = Math.max(limit, first)
  const days = tokens.days.filter((day) => day.tokens !== null).length
  if (!accounts.length) return null
  const months = monthsShown(tokens.days)
  return <div className="usage-accounts">
    <UsageRows first={first} limit={shown} more={accounts.length - shown} onLimit={setLimit}>
      <Numbers label="Plan usage by account" heads={[{ name: 'Account' }, { name: 'Tokens', width: 76, isNumber: true }, { name: 'Estimated API cost', width: 132, isNumber: true }, { name: 'Your plan', width: 286 }]}>
        {accounts.slice(0, shown).map((account) => {
          const counts = account.counts
          if (!counts) return null
          const name = account.program && !account.name.startsWith(account.program) ? `${account.program}, ${account.name}` : account.name
          return <tr key={account.key} data-key={account.key}>
            <th scope="row"><Words>{name}</Words></th>
            <td data-number>{days ? big(counts.read + counts.written) : 'Not counted'}</td>
            <td data-number>{days ? counts.sessions ? priceOf(counts.would_have_cost) : money(0) : 'Not counted'}</td>
            <td><Price account={account} planDrafts={planDrafts} months={months} countedDays={days < tokens.days.length ? days : undefined} off={off} /></td>
          </tr>
        })}
      </Numbers>
    </UsageRows>
  </div>
}
