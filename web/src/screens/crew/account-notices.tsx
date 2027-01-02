import { planRef } from './words.ts'
import { createContext, use, useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { inNumbers, readNumber } from '../../parts/number.ts'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { SettingsLine } from '../../parts/settings.tsx'
import { toast } from '../../parts/toast.tsx'
import { useAnswer, useDrafts, useNotNow, usePrefValue, useSend, useStore } from '../../store/hooks.tsx'
import type { AccountView } from '../../wire/AccountView.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { TellAt } from '../../wire/TellAt.ts'
import { formatMoney, parsePricePerMillion, priceInputValue } from '../keys/money.ts'
import { useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { NumberOf } from './agent-talk.tsx'
import { changedTalk, nearlyLine, typedNumber } from './talk-numbers.ts'
import './account-notices.css'

export const LiveNotices = createContext(false)
const day = 86_400_000
const usual: TellAt[] = [{ used: { percent: 90, allowance: 'day+' } }, { of_limit: { percent: 80 } }]
const types = {
  used: '% used', of_limit: '% of my spending limit used', left: 'or less left',
  spent: 'spent this month', left_credits: 'credits or fewer left', full_again: 'Allowance resets', much_left: '% or more left',
}
type Kind = keyof typeof types
type Row = { kind: Kind; text: string; which: string; days: string; id: number }
const first = { used: '90', of_limit: '80', left: '5.00', spent: '20.00', left_credits: '500', full_again: '', much_left: '30' }
const row = (kind: Kind, id: number, text = first[kind], which = '', days = '1'): Row => ({ kind, text, which, days, id })

function fields(rule: TellAt, id: number): Row {
  if (rule === 'full_again') return row(rule, id)
  if ('used' in rule) return row('used', id, String(rule.used.percent), rule.used.allowance ?? '')
  if ('of_limit' in rule) return row('of_limit', id, String(rule.of_limit.percent))
  if ('left' in rule) return row('left', id, priceInputValue(rule.left.amount.micros))
  if ('spent' in rule) return row('spent', id, priceInputValue(rule.spent.amount.micros))
  if ('left_credits' in rule) return row('left_credits', id, inNumbers(rule.left_credits.credits))
  return row('much_left', id, String(rule.much_left.percent), '', inNumbers(rule.much_left.before / day))
}

function ruleOf({ kind, text, which, days }: Row): TellAt | undefined {
  if (kind === 'full_again') return kind
  if (kind === 'left' || kind === 'spent') {
    const micros = parsePricePerMillion(text)
    if (micros === null) return undefined
    const amount = { currency: 'USD', micros }
    return kind === 'left' ? { left: { amount } } : { spent: { amount } }
  }
  if (kind === 'left_credits') {
    const n = readNumber(text)
    return 'wrong' in n || n.value < 0 ? undefined : { left_credits: { credits: n.value } }
  }
  const percent = typedNumber(text, 100)
  if (percent === undefined) return undefined
  if (kind === 'used') return { used: { percent, allowance: which || null } }
  if (kind === 'of_limit') return { of_limit: { percent } }
  const n = readNumber(days)
  if ('wrong' in n) return undefined
  const before = Math.round(n.value * day)
  if (before <= 0 || !Number.isSafeInteger(before)) return undefined
  return { much_left: { percent, before } }
}

function summary(one: TellAt | undefined) {
  if (!one) return 'Notices off'
  if (one === 'full_again') return 'Notify me when my allowance resets'
  if ('left' in one) return `Notify me when ${formatMoney(one.left.amount.micros)} or less remains`
  if ('spent' in one) return `Notify me when I’ve spent ${formatMoney(one.spent.amount.micros)} this month`
  if ('left_credits' in one) {
    const { credits } = one.left_credits
    return `Notify me when ${inNumbers(credits)} ${credits === 1 ? 'credit or less remains' : 'credits or fewer remain'}`
  }
  if ('much_left' in one) {
    const days = one.much_left.before / day
    return `Notify me if at least ${String(one.much_left.percent)}% remains within ${inNumbers(days)} ${days === 1 ? 'day' : 'days'} of reset`
  }
  return `Notify me at ${String('used' in one ? one.used.percent : one.of_limit.percent)}% usage`
}

function restore(text: string | undefined, fallback: TellAt[]): Row[] {
  if (text) {
    try {
      const rows: unknown = JSON.parse(text)
      if (Array.isArray(rows) && rows.every((r: Row | null) => r !== null && Object.hasOwn(types, r.kind) && typeof r.text === 'string' && typeof r.days === 'string' && typeof r.which === 'string' && Number.isSafeInteger(r.id))) return rows as Row[]
    } catch { /* Keep an unreadable draft until the owner saves a new choice. */ }
  }
  return fallback.map(fields)
}

export function AllNotices({ accounts }: { accounts: readonly AccountView[] }) {
  return use(LiveNotices) && <SettingsLine name="All accounts" setting="tell-at" action={<NoticeButton accounts={accounts} />}>
    <p>By default, you’ll get a notice at 90% usage for allowances lasting a day or longer, and at 80% of an API key’s spending limit.</p>
  </SettingsLine>
}

export function NearlySetting() {
  return use(LiveNotices) && <Nearly />
}

function Nearly() {
  const { answer, problem } = useAnswer({ window: 'crew_talk' }, { parts: ['crew'] })
  const undoing = useUndoing()
  const saving = useSend(undoing.sent)
  const writing = useDrafts('crew')
  const off = useNotNow()
  const from = answer?.settings
  return <li className="notice-nearly" data-setting="nearly">
    {from && <ul><NumberOf line={nearlyLine} value={from.numbers.nearly} writing={writing} saving={saving} off={off}
      onChange={(nearly, then) => {
        const to = changedTalk(from, { numbers: { nearly } })
        saving.send({ window: { set_crew_talk: { from, to } } }, (events) => {
          undoing.changed('Changed when a plan counts as nearly used up.', events ?? [], [])
          then?.()
        })
      }} /></ul>}
    <p>At this point, agents take only small tasks and receive messages only from you.</p>
    <Refused what="Couldn’t show the setting.">{problem}</Refused>
    <Refused what="Not changed.">{saving.refused}</Refused>
  </li>
}

type Target = { plan?: AccountView; api?: KeyRow }

export function AccountNotices(props: Target) {
  return use(LiveNotices) && <NoticeButton {...props} />
}

function NoticeButton({ plan, api, accounts }: Target & { accounts?: readonly AccountView[] }) {
  const name = plan?.label ?? api?.settings.name ?? 'All accounts'
  const account = plan ? planRef(plan.program, plan.id) : api ? `key/${String(api.id)}` : null
  const key = `tell_at.${account ?? 'all'}`
  const own = usePrefValue(key)
  const all = usePrefValue('tell_at.all')
  const follows = account !== null && !Array.isArray(own)
  const custom = Array.isArray(own) ? own as TellAt[] : null
  const rules = custom ?? (Array.isArray(all) ? all as TellAt[] : usual)
  const known = plan?.allowances?.allowances ?? accounts?.flatMap((one) => one.allowances?.allowances ?? []) ?? []
  const names = known.filter(({ left }) => !('not_known' in left) && ('percent' in left || 'requests' in left || ('money' in left && left.money.of !== null))).map((a) => a.name)
  const hasLimit = api && (api.settings.limits.day !== 'no' || api.settings.limits.month !== 'no')
  const balance = api ? api.left_there !== null : known.some((a) => 'money' in a.left)
  const kinds = (Object.keys(types) as Kind[]).filter((kind) => {
    if (account === null) return true
    switch (kind) {
      case 'used': return names.length > 0
      case 'of_limit': return hasLimit
      case 'spent': return !!api
      case 'left': return balance
      case 'left_credits': return known.some((a) => 'credits' in a.left)
      case 'much_left': return hasLimit || known.some((a) => names.includes(a.name) && a.starts_anew !== null)
      case 'full_again': return !!hasLimit || known.some((a) => names.includes(a.name) || (a.starts_anew !== null && !('not_known' in a.left)))
    }
  })
  // With only short allowances, a number for a day or longer can never be passed.
  const lastsLong = account === null || known.some((a) => names.includes(a.name) && (a.window === null || a.window >= 1440))
  const applicable = rules.filter((rule) => kinds.includes(fields(rule, 0).kind) && (lastsLong || rule === 'full_again' || !('used' in rule) || rule.used.allowance !== 'day+'))
  const writing = useDrafts('crew')
  const draft = `usage notices ${account ?? 'all'}`
  const kept = writing.drafts[draft]?.text
  const rows = restore(kept, custom ?? applicable)
  const update = (to: Row[]) => { writing.write(draft, JSON.stringify(to), undefined, 'choice') }
  const next = rows.flatMap((r) => ruleOf(r) ?? [])
  const invalid = next.length !== rows.length
  const [open, setOpen] = useState(false)
  const [linked, link] = useWords('account')
  const anchor = useRef<HTMLSpanElement>(null)
  const list = useNextLine()
  const saving = useSend()
  const store = useStore()
  const off = useNotNow()
  useLayoutEffect(() => {
    if (linked && linked === account) anchor.current?.querySelector('button')?.focus()
  }, [linked, account])
  const change = (show: boolean) => {
    setOpen(show)
    if (linked && linked === account) link('')
  }
  const save = (at: TellAt[] | null, close: () => void) => {
    saving.send({ owner: { tell_at: { account, at } } }, () => {
      if (kept !== undefined) writing.putAway(draft, kept)
      if (store.drafts('crew').drafts[draft]?.text === undefined) close()
      toast({ text: 'Saved account notices.', onlyWayBack: true, action: { name: 'Undo', icon: 'undo', onPress: () => {
        const saved = store.pref(key)
        if (JSON.stringify(Array.isArray(saved) ? (saved as TellAt[]).map(fields) : null) !== JSON.stringify(at?.map(fields) ?? null)) {
          toast({ text: 'Your notice settings changed again. Review them in AI accounts before making more changes.', wrong: true })
          return
        }
        store.call({ owner: { tell_at: { account, at: custom } } }).catch(() => { toast({ text: 'Couldn’t undo. Check AI accounts and try again.', wrong: true }) })
      } } })
    })
  }
  const title = `Notices for ${name}`
  const unaware = kinds.length === 0
  const says = kept ? 'Resume editing' : unaware ? 'Usage not reported' : summary(applicable[0])
  return <span className="account-notices" ref={anchor}>
    <Button look="text" size="snug" label={`${title}. ${says}`} onPress={() => { change(true) }}>{says} <Icon name="chevron" size={12} /></Button>
    {follows && !unaware && <span> · Default from All accounts</span>}
    <FieldAsk title={title} width={450} anchor={anchor} isOpen={open || (!!linked && linked === account)} onOpenChange={change}
      returnTo={() => anchor.current?.querySelector('button')}
      answers={(close) => <>
        <Button look="primary" off={off} isDisabled={invalid || unaware} isPending={saving.isSaving} onPress={() => { save(next, close) }}>Save notices</Button>
        <Button look="quiet" onPress={close}>Cancel</Button>
        {(custom || kept) && <Button look="text" off={off} isPending={saving.isSaving} onPress={() => { save(null, close) }}>{account === null ? 'Restore defaults' : 'Use default'}</Button>}
      </>}>
      {unaware ? <p>This program doesn’t report how much is left.</p> : <>
        <ul ref={list} className="notice-rules">
          {rows.map((r, index) => {
            const changeRow = (patch: Partial<Row>) => { update(rows.map((old) => old === r ? { ...old, ...patch } : old)) }
            const number = String(index + 1)
            return <li key={r.id} data-key={r.id} className="notice-rule">
              {(r.kind === 'left' || r.kind === 'spent') && '$'}
              {r.kind !== 'full_again' && <Field label={`Notice ${number} amount`} hideLabel width={78} value={r.text} inputMode="decimal" onChange={(text) => { changeRow({ text }) }} />}
              <Picker label={`Notice ${number}`} none={types[r.kind]} value={r.kind} choices={kinds.map((id) => ({ id, name: types[id] }))} look="plain" caret
                onChange={(kind) => { changeRow(row(kind, r.id)) }} />
              {r.kind === 'used' && <Picker label="Allowance" none="Any allowance" value={r.which || 'any'} look="plain" caret
                choices={[{ id: 'day+', name: 'A day or longer' }, { id: 'any', name: 'Any allowance' }, ...[...new Set(names)].map((id) => ({ id, name: id }))]}
                onChange={(which) => { changeRow({ which: which === 'any' ? '' : which }) }} />}
              {r.kind === 'much_left' && <><Field label="Days before reset" hideLabel width={58} inputMode="decimal" value={r.days} onChange={(days) => { changeRow({ days }) }} />{r.days === '1' ? 'day' : 'days'} before reset</>}
              <IconButton icon="close" label={`Remove notice ${number}`} onPress={() => { update(rows.filter((old) => old !== r)) }} />
            </li>
          })}
        </ul>
        <Button look="text" onPress={() => {
          const kind = kinds[0]
          if (kind) update([...rows, row(kind, rows.reduce((n, r) => Math.max(n, r.id + 1), 0))])
        }}>Add notice</Button>
        {api && <p>{!balance && 'The provider hasn’t reported a balance. '}Nonlinear counts only spending through this app.</p>}
        {invalid && <p role="alert">Check each amount. Enter percentages from 1 to 100. Days before reset must be greater than zero.</p>}
      </>}
      <Refused what="Not saved.">{saving.refused}</Refused>
    </FieldAsk>
  </span>
}
