import { useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { lettersAreShortcuts } from '../../parts/lines.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Segments } from '../../parts/segments.tsx'
import { Switch } from '../../parts/tick.tsx'
import { useBasics } from '../../store/hooks.tsx'
import { same } from '../../store/shown.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { ReviewRule } from '../../wire/ReviewRule.ts'
import type { Reviewer } from '../../wire/Reviewer.ts'
import { useKeyModels, useSharedChatsData } from '../chats/live.tsx'
import { inPicker, modelOf } from '../chats/words.ts'
import { keyPickerSection } from '../keys/chat-keys.ts'
import { PriceHeading, PriceNote } from '../keys/model-price.tsx'
import { formatLimit, formatMoney } from '../keys/money.ts'
import { MoveGrip, useMoving } from '../table/moving.tsx'
import { placeAfterDrop } from './kinds.ts'
import type { ProofProps } from './proof.tsx'
import './reviewers.css'

interface Choice {
  group: string
  name: string
  note: string
  who: Reviewer
  detail?: React.ReactNode
}

function remaining(row: KeyRow) {
  const { month, day } = row.settings.limits
  return ([[day, row.today, 'today'], [month, row.spent, 'this month']] as const).map(([limit, spent, when]) =>
    limit === 'no' ? `No limit ${when}` : `${formatMoney(Math.max(0, limit.cents * 10_000 - spent - row.held))} of ${formatLimit(limit)} left ${when}`,
  ).join(' · ')
}

const byModel = ({ name, place }: ModelView): Reviewer => ({ model: { name, place } })
const first: ReviewRule = { project: null, on: false, count: 1, order: [], take_next: true }

export function ReviewSettings({ team, ofTeam, off, edit }: Pick<ProofProps, 'team' | 'ofTeam' | 'off' | 'edit'>) {
  const [scope, choose] = useState(0)
  const project = scope || null
  const rules = team.reviewers?.rules ?? []
  const own = rules.find((one) => one.project === project)
  const rule = own ?? rules.find((one) => one.project === null) ?? first
  const set = (patch: Partial<ReviewRule> | null, saved?: () => void) => {
    if (off !== undefined) return
    const other = rules.filter((one) => one.project !== project)
    const next = patch ? [...other, { ...rule, ...patch, project }] : other
    edit([{ what: { team: team.prefix }, changes: [{ field: 'reviewers', from: team.reviewers ?? null, to: next.length ? { rules: next } : null }] }])
      .then(() => { saved?.() })
      .catch(() => { /* The store reports the refusal and restores the earlier list. */ })
  }
  const heading = 'Review before pull requests'
  return (
    <section className="before-pulls" aria-label={heading}>
      <div className="review-line">
        <h2>{heading}</h2>
        <Picker label="Review settings for" none="Whole team" caret value={scope} onChange={choose}
          choices={[{ id: 0, name: 'Whole team' }, ...(ofTeam ?? []).map(({ id, name }) => ({ id, name, note: rules.some((one) => one.project === id) ? 'Own settings' : 'Same as team' }))]} />
        <Switch label={heading} isSelected={rule.on} off={off} onChange={(on) => { set({ on }) }}>{''}</Switch>
      </div>
      {project !== null && (own ? <Button look="quiet" off={off} onPress={() => { set(null) }}>Use team settings</Button>
        : <p>This project uses the team’s settings until you change them here.</p>)}
      {rule.on && <List key={scope} rule={rule} set={set} off={off} />}
    </section>
  )
}

function List({ rule, set, off }: { rule: ReviewRule; set: (patch: Partial<ReviewRule>, saved?: () => void) => void; off: string | undefined }) {
  const { crew } = useBasics()
  const { models, accounts, more, companyKeys, keyPrices, modelProblem, isLoading } = useSharedChatsData()
  const { browseKeyModels, keyDialog } = useKeyModels(companyKeys)
  const [editing, pick] = useState<{ at: number; before: Reviewer[] }>()
  const at = editing?.at
  const [custom, type] = useState<string>()
  const [chosen, select] = useState<Reviewer>()
  const { order, count } = rule
  const options: Choice[] = accounts.map(({ account }) => ({
    who: { account: { program: account.program, id: account.id } }, name: 'Agent on shift', group: account.label,
    note: account.signed_in === 'plan' ? 'Included in your plan' : account.signed_in === 'no' ? 'Not signed in' : 'May cost money',
  }))
  for (const group of inPicker(models, accounts, more, '').groups) {
    for (const model of group.models) options.push({ who: byModel(model), name: model.name, group: group.name, note: group.costs ?? (group.account?.account.signed_in === 'plan' ? 'Included in your plan' : 'May cost money') })
  }
  const keys = keyPickerSection(models, companyKeys, keyPrices, '')
  for (const { model, keyName, price, listed, keyRow } of keys.models) {
    options.push({ who: byModel(model), name: model.name, group: keyName, note: price.exact ?? price.main,
      detail: <>{keyRow && <p>{remaining(keyRow)}</p>}<PriceNote words={price.main} company={keyRow?.settings.company} listed={listed ? model.name : undefined} asOf={keyRow?.models_at} /></> })
  }
  for (const agent of crew) options.push({ who: { agent: agent.id }, name: agent.name, group: 'Your agents', note: agent.on_shift ? 'On shift' : 'Off shift' })
  const find = (who: Reviewer) => {
    const now = 'model' in who ? modelOf({ place: who.model.place, model: who.model.name }, models) : undefined
    return options.find((one) => same(one.who, now ? byModel(now) : who))
  }
  const selected = chosen && find(chosen)
  const rows = order.map((who, id) => {
    const one = find(who)
    return { id, key: JSON.stringify(who), name: one ? `${one.name} · ${one.group}` : 'model' in who ? who.model.name : 'Reviewer', note: one?.note ?? 'Not connected', detail: one?.detail }
  })
  const moving = useMoving({
    keys: rows.map(({ key }) => key), nameOf: (key) => rows.find((row) => row.key === key)?.name ?? '', isDisabled: off !== undefined,
    onMove: ([key], target, where) => {
      const place = placeAfterDrop(rows, rows.findIndex((one) => one.key === key), rows.findIndex((one) => one.key === target), where)
      if (!place) return
      const next = order.slice()
      const [who] = next.splice(place.from, 1)
      if (who) { next.splice(place.to, 0, who); set({ order: next }) }
    },
  })
  const open = (index?: number) => { pick(index === undefined ? undefined : { at: index, before: order }); select(undefined) }
  const valid = custom !== undefined && /^[1-9]\d*$/.test(custom) && Number(custom) <= 4_294_967_295
  const stale = editing && !same(editing.before, order)
  const canAdd = !stale && selected && !order.some((who, i) => i !== at && same(who, selected.who))
  return (
    <>
      <div className="review-line">
        <strong>Number of reviews</strong>
        <Segments label="Number of reviews" off={off} value={custom === undefined ? String(count) : 'other'}
          choices={[...[1, 2, 3, ...(count > 3 ? [count] : [])].map((n) => ({ id: String(n), name: String(n) })), { id: 'other', name: 'Custom…' }]}
          onChange={(id) => { if (id === 'other') type(''); else { type(undefined); set({ count: Number(id) }) } }} />
        <span>Each review uses the reviewer’s plan or key.</span>
      </div>
      {custom !== undefined && <Field autoFocus label="Custom number of reviews" inputMode="numeric" value={custom} onChange={type}
        error={custom && !valid ? 'Enter a positive whole number.' : undefined}
        end={<Button off={off} isDisabled={!valid} onPress={() => { set({ count: Number(custom) }, () => { type((now) => now === custom ? undefined : now) }) }}>Save</Button>} />}
      <div className="review-line"><strong>Reviewers</strong><PriceHeading /></div>
      {rows.length > 0 ? <LongList label="Reviewers" rows={rows} keyOf={(row) => row.key}>{(shown) => <GridList className="team-list" aria-label="Reviewers" {...moving} {...lettersAreShortcuts}>
        {shown.map(({ id, key, name, note, detail }) => (
          <GridListItem key={key} id={key} textValue={name} className="team-line">
            <MoveGrip name={name} className="team-grip" />
            <span>{id + 1}.</span>
            <div>
              <Button look="quiet" label={`Edit reviewer ${String(id + 1)}, ${name}`} off={off} onPress={() => { open(id) }}><Words>{name}</Words></Button>
              {detail}
            </div>
            <span><Words>{note}</Words></span>
            <IconButton size={28} icon="close" label={`Remove ${name}`} off={off} onPress={() => { set({ order: order.filter((_, i) => i !== id) }) }} />
          </GridListItem>
        ))}
      </GridList>}</LongList> : <p>No reviewers yet. Add one or pull requests will wait for you.</p>}
      <div className="review-line">
        <Switch label="If one can’t, take the next" isSelected={rule.take_next} off={off} onChange={(take_next) => { set({ take_next }) }} />
        <Button icon="plus" off={off} onPress={() => { open(order.length) }}>Add reviewer…</Button>
      </div>
      <p>Reviewers only read the change. The writer can’t review it.</p>
      {at !== undefined && <Dialog title={at === order.length ? 'Add reviewer' : 'Change reviewer'} isOpen width={602} onClose={() => { open() }}
        actions={<><Button onPress={() => { open() }}>Cancel</Button>
          <Button look="primary" off={off} isDisabled={!canAdd} onPress={() => {
            if (!selected || !canAdd) return
            const next = order.slice()
            next.splice(at, 1, selected.who)
            set({ order: next }, () => { pick((now) => now === editing ? undefined : now) })
          }}>{at === order.length ? 'Add reviewer' : 'Save changes'}</Button></>}>
        <div className="review-pick">
          <PriceHeading />
          <Picker label="Find a reviewer" look="field" search="Find a reviewer" none="Choose an account, model or agent" width={510}
            choices={[...options.map(({ group, name, note, who }) => ({ id: JSON.stringify(who), name, group, note })),
              ...keys.browse.map(({ id, row, companyName }) => ({ id, name: `Choose or type a model for ${row.settings.name}…`, group: companyName, note: remaining(row) }))]}
            value={selected ? JSON.stringify(selected.who) : null} off={off} onChange={(id) => {
              const key = keys.browse.find((entry) => entry.id === id)
              if (key) browseKeyModels(key.row, (model) => { select(byModel(model)) })
              else select(options.find(({ who }) => JSON.stringify(who) === id)?.who)
            }} />
          {isLoading && <p>Looking for your models…</p>}
          {modelProblem && <p role="alert"><Words>{modelProblem}</Words></p>}
          {selected && <p><Words>{selected.group}</Words> · <Words>{selected.note}</Words></p>}
          {selected?.detail}
          {stale && <p role="alert">The list changed. Close this window and choose again.</p>}
          {!stale && selected && !canAdd && <p>This reviewer is already on the list.</p>}
          <p>Reviewers receive the change, the issue and its requirements. Adding a paid reviewer lets it use the key up to its limit.</p>
        </div>
      </Dialog>}
      {keyDialog}
    </>
  )
}
