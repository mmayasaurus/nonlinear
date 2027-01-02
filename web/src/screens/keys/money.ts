import { listed } from '../../parts/listed.ts'
import { readNumber } from '../../parts/number.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { Company } from '../../wire/Company.ts'
import type { KeyCost } from '../../wire/KeyCost.ts'
import type { KeyLimit } from '../../wire/KeyLimit.ts'
import type { KeyModelFee } from '../../wire/KeyModelFee.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { KeyState } from '../../wire/KeyState.ts'
import type { ModelPrice } from '../../wire/ModelPrice.ts'
import type { ServiceForm } from '../../wire/ServiceForm.ts'
import type { WhichHosts } from '../../wire/WhichHosts.ts'

// Money totals and model prices from the server are in millionths of a US dollar.
// Key limits are in whole cents. Nothing here ever treats missing prices as free.

const MICROS_PER_DOLLAR = 1_000_000
const MICROS_PER_CENT = 10_000
const TOKENS_PER_PAGE = 700
/** Highest safe cent value that stays exact as a JS number when converted to millionths. */
const MAX_CENTS = 900_000_000_000

/** Formats millionths of a US dollar. Non-zero sub-cent totals stay visible instead of reading as $0.00. */
export function formatMoney(micros: number): string {
  if (!Number.isFinite(micros) || micros === 0) return '$0.00'
  if (micros < 0) return micros > -100 ? '> -$0.0001' : `-${formatMoney(-micros)}`
  if (micros < 100) return '< $0.0001'
  const dollars = micros / MICROS_PER_DOLLAR
  if (micros < MICROS_PER_CENT) {
    return `$${dollars.toLocaleString('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).replace(/0+$/, '').replace(/\.$/, '')}`
  }
  return `$${dollars.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Formats a spending limit ("No limit", "$20", or "$2.50"). */
export function formatLimit(limit: KeyLimit): string {
  if (limit === 'no') return 'No limit'
  const dollars = limit.cents / 100
  const whole = limit.cents % 100 === 0
  return `$${dollars.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`
}

/** Read commas as the other number fields do. Never round a price or a limit to fit. */
function dollarUnits(raw: string, perDollar: number): number | null {
  const text = raw.trim().replace(/^\$/, '').trim()
  if (/^[+-]|\.$/.test(text)) return null
  const amount = readNumber(text)
  if ('wrong' in amount) return null
  const units = Math.round(amount.value * perDollar)
  return Number.isSafeInteger(units) && units / perDollar === amount.value ? units : null
}

/** Parses a typed dollar amount ("20", "$2.50", "1,000") into positive whole cents, or null if invalid. */
export function parseDollarCents(raw: string): number | null {
  const cents = dollarUnits(raw, 100)
  return cents !== null && cents > 0 && cents <= MAX_CENTS ? cents : null
}

/** Parses a typed dollar-per-million-token price ("0.50", "$2", "0") into millionths of a dollar, or null if invalid. */
export function parsePricePerMillion(raw: string): number | null {
  return dollarUnits(raw, MICROS_PER_DOLLAR)
}

/** Formats a dollar-per-million-token price (millionths of a dollar) for editing in a field. */
export function priceInputValue(micros: number): string {
  const dollars = micros / MICROS_PER_DOLLAR
  if (Number.isInteger(dollars)) return String(dollars)
  return dollars.toFixed(6).replace(/0+$/, '').replace(/\.$/, '')
}

/** Whether a model price is known and non-negative. Routers can report negative prices; those are unknown. */
export function isKnownPrice(price: ModelPrice | null): price is ModelPrice {
  return price !== null && Number.isFinite(price.input) && Number.isFinite(price.output) && price.input >= 0 && price.output >= 0
}

/** True only when both input and output prices are explicitly reported as zero. Never true for missing prices. */
export function isFreePrice(price: ModelPrice | null, fees: readonly KeyModelFee[] = []): boolean {
  return fees.length === 0 && isKnownPrice(price) && price.input === 0 && price.output === 0
}

function formatRate(microsPerMillion: number): string {
  const dollars = microsPerMillion / MICROS_PER_DOLLAR
  if (dollars === 0) return '$0'
  if (dollars < 0.01) return `$${priceInputValue(microsPerMillion)}`
  if (Number.isInteger(dollars)) return `$${dollars.toLocaleString('en-US')}`
  const fixed = priceInputValue(microsPerMillion)
  const [whole = '0', frac = ''] = fixed.split('.')
  return `$${Number(whole).toLocaleString('en-US')}.${frac.padEnd(2, '0')}`
}

function centsInWords(cents: number): string {
  if (cents <= 0) return 'nothing'
  if (cents < 0.5) return 'less than 1 cent'
  if (cents < 99.5) {
    const rounded = Math.round(cents)
    return `${String(rounded)} ${rounded === 1 ? 'cent' : 'cents'}`
  }
  return `$${(cents / 100).toFixed(2)}`
}

const feeUnits = { request: 'request', image: 'picture', web_search: 'web search', internal_reasoning: 'reasoning token' }

/** Plain-language summary of a model price (page estimate + exact rate per million tokens). */
export function formatModelPrice(price: ModelPrice | null, isFrom = false, variable = false, fees: readonly KeyModelFee[] = []): { main: string; exact?: string; isFree: boolean; isUnknown: boolean } {
  const each = fees.length ? listed(fees.map((fee) => feeUnits[fee])) : ''
  const extra = each && `Also costs something for each ${each}.`
  const suffix = extra ? `. ${extra}` : ''
  if (variable) return { main: 'Depends on the model it picks' + suffix, isFree: false, isUnknown: true }
  if (!isKnownPrice(price)) return { main: 'Price not reported' + suffix, isFree: false, isUnknown: true }
  if (isFreePrice(price)) return { main: each ? `Costs something for each ${each}, nothing for the text` : 'Free', isFree: !each, isUnknown: false }
  const read100Cents = (price.input * 100 * TOKENS_PER_PAGE) / MICROS_PER_DOLLAR / 10_000
  const write10Cents = (price.output * 10 * TOKENS_PER_PAGE) / MICROS_PER_DOLLAR / 10_000
  const lead = isFrom ? 'From about' : 'About'
  const exactLead = isFrom ? 'from ' : ''
  return {
    main: `${lead} ${centsInWords(read100Cents)} to read 100 pages, ${centsInWords(write10Cents)} to write 10${suffix || '.'}`,
    exact: `${exactLead}${formatRate(price.input)} in · ${formatRate(price.output)} out${extra ? ' · ' + extra : ''}`,
    isFree: false,
    isUnknown: false,
  }
}

/** Formats a context window size in tokens into readable words ("128K tokens"). */
export function formatReads(tokens: number | null): string | null {
  if (tokens === null || !Number.isFinite(tokens) || tokens <= 0) return null
  if (tokens >= 1_000_000) {
    const millions = tokens / 1_000_000
    const text = Number.isInteger(millions) ? String(millions) : millions.toFixed(1).replace(/\.0$/, '')
    return `${text}M context`
  }
  if (tokens >= 1_000) return `${String(Math.round(tokens / 1_000))}K context`
  return `${tokens.toLocaleString('en-US')} tokens`
}

/** Percent of a limit used (0–100), or null when there is no limit. */
export function limitPercent(spentMicros: number, limit: KeyLimit): number | null {
  if (limit === 'no' || limit.cents <= 0) return null
  const cap = limit.cents * MICROS_PER_CENT
  return Math.max(0, Math.min(100, Math.round((spentMicros / cap) * 100)))
}

export function companyNameOf(companyId: string, companies: readonly Company[]): string {
  return companies.find(({ id }) => id === companyId)?.name ?? companyId
}

export function keyDescription(row: KeyRow, companies: readonly Company[]): string {
  const company = companyNameOf(row.settings.company, companies)
  return row.ends_in ? `${company} · Ends in ${row.ends_in}` : company
}

export function keyStateWords(state: KeyState, needsKey: boolean): { words: string; tone: 'mut' | 'prog' | 'stuck' | 'ink' } {
  switch (state) {
    case 'saved':
      return { words: needsKey ? 'Key saved in Keychain' : 'Ready (no key needed)', tone: 'mut' }
    case 'waiting':
      return { words: needsKey ? 'Waiting for key' : 'Waiting for confirmation', tone: 'prog' }
    case 'paused':
      return { words: 'Paused after backup restore', tone: 'prog' }
    case 'removed':
      return { words: 'Removed', tone: 'mut' }
  }
}

export function keyNeedsSecret(row: Pick<KeyRow, 'settings'>): boolean {
  return row.settings.service === null || row.settings.service.needs_key
}

export const serviceFormNames: Readonly<Record<ServiceForm, string>> = {
  chat: 'OpenAI Chat Completions',
  responses: 'Responses',
  messages: 'Messages',
}

export const hostChoiceInfo: Readonly<Record<WhichHosts, { name: string; note: string }>> = {
  no_training: { name: 'Only hosts that don’t train', note: 'Used for all chats and projects.' },
  public_projects: { name: 'Any host for public projects', note: 'Plain chats still stay private.' },
  any: { name: 'Any host', note: 'Some hosts may train on what you send.' },
  keep_nothing: { name: 'Only hosts that don’t retain your data', note: 'Nothing you send is stored. Fewer models may be available.' },
}

export interface ChatSpendSummary {
  micros: number
  billedCount: number
  hasEstimated: boolean
  unknownCount: number
}

/** Sums every billed message in a chat, keeping estimates and unknown costs separate. */
export function sumChatBills(said: readonly Pick<ChatSaid, 'bill'>[]): ChatSpendSummary {
  let micros = 0
  let billedCount = 0
  let hasEstimated = false
  let unknownCount = 0
  for (const one of said) {
    const cost = one.bill?.cost
    if (cost === undefined) continue
    billedCount++
    if (cost === 'unknown') {
      unknownCount++
    } else if ('reported' in cost) {
      micros += cost.reported
    } else {
      micros += cost.estimated
      hasEstimated = true
    }
  }
  return { micros, billedCount, hasEstimated, unknownCount }
}

/** Formats the cost of a single reply (`ChatSaid.bill.cost`). */
export function formatReplyCost(cost: KeyCost): string {
  if (cost === 'unknown') return 'Cost not reported'
  if ('reported' in cost) return formatMoney(cost.reported)
  return `About ${formatMoney(cost.estimated)} (estimated)`
}

/** Formats the running total for the line below a chat input field. */
export function formatChatSpend(summary: ChatSpendSummary, more = false): string {
  const { micros, billedCount, hasEstimated, unknownCount } = summary
  const scope = more ? 'on the messages shown' : 'in this chat'
  if (billedCount === 0) return more ? 'No costs shown for these messages' : '$0.00 spent in this chat so far'
  const unknown = unknownCount === 0 ? '' : `${String(unknownCount)} ${unknownCount === 1 ? 'reply' : 'replies'} with unreported cost`
  if (unknownCount === billedCount) return more ? `${unknown} among the messages shown` : unknown
  const amount = hasEstimated ? `About ${formatMoney(micros)} spent ${scope} (estimated)` : `${formatMoney(micros)} spent ${scope}`
  return unknown === '' ? amount : `${amount} · ${unknown}`
}
