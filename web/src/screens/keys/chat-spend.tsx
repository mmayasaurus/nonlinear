import { Words } from '../../parts/long-words.tsx'
import type { ChatBill } from '../../wire/ChatBill.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import { keyRowOf } from './chat-keys.ts'
import { companyNameOf, formatChatSpend, formatLimit, formatMoney, formatReplyCost, sumChatBills } from './money.ts'
import './keys.css'

/** Line below the input box for a chat running on an API key: says it costs money and what it has cost so far. */
export function KeyChatFoot({
  place,
  said,
  more,
  companyKeys,
}: {
  place: ChatPlace
  more?: boolean
  said: readonly Pick<ChatSaid, 'bill'>[]
  companyKeys?: CompanyKeys | undefined
}) {
  const row = keyRowOf(place, companyKeys)
  const company = row ? companyNameOf(row.settings.company, companyKeys?.companies ?? []) : undefined
  const summary = sumChatBills(said)
  const spendText = formatChatSpend(summary, more)
  const dayCap = row && row.settings.limits.day !== 'no'
    ? `${formatMoney(row.today)} of ${formatLimit(row.settings.limits.day)} today`
    : null
  const monthCap = row && row.settings.limits.month !== 'no'
    ? `${formatMoney(row.spent)} of ${formatLimit(row.settings.limits.month)} this month`
    : null

  return (
    <div className="chat-key-foot">
      <span className="costs-money">Costs real money.</span>
      {row && (
        <span>
          <Words>{row.settings.name}</Words>
          {company !== undefined && company !== row.settings.name && <> (<Words>{company}</Words>)</>}
          {' ·'}
        </span>
      )}
      <span>{spendText}.</span>
      {dayCap !== null && <span>({dayCap})</span>}
      {monthCap !== null && <span>({monthCap})</span>}
    </div>
  )
}

/** Quiet cost line rendered below an API-key reply that carries a `ChatBill`. */
export function ReplyBill({ bill }: { bill: ChatBill }) {
  const tokens =
    bill.input !== null || bill.output !== null
      ? [
          bill.input !== null ? `${bill.input.toLocaleString('en-US')} in` : null,
          bill.output !== null ? `${bill.output.toLocaleString('en-US')} out` : null,
        ]
          .filter((one): one is string => one !== null)
          .join(', ')
      : null

  return (
    <p className="said-bill">
      {formatReplyCost(bill.cost)}
      {tokens !== null && ` · ${tokens}`}
    </p>
  )
}
