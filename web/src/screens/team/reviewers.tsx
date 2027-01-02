import { useRef, useState } from 'react'
import { whileAway } from '../../parts/away.ts'
import { WhileHere } from '../../parts/while-here.tsx'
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
  runsOn?: string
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

export function ReviewSettings({ team, ofTeam, off, edit, pulls }: Pick<ProofProps, 'team' | 'ofTeam' | 'off' | 'edit'> & { pulls: React.ReactNode }) {
  const { projects } = useBasics()
  const [scope, choose] = useState(0)
  const project = scope || null
  const rules = team.reviewers?.rules ?? []
  const own = rules.find((one) => one.project === project)
  const rule = own ?? rules.find((one) => one.project === null) ?? first
  const missing = rules.flatMap(({ project: id }) => id !== null && ofTeam && !ofTeam.some((one) => one.id === id)
    ? [{ id, name: projects.find((one) => one.id === id)?.name ?? `Project ${String(id)}`, note: 'No longer on this team' }] : [])
  const gone = missing.some((one) => one.id === project)
  const set = (patch: Partial<ReviewRule> | null, saved?: () => void, failed?: () => void) => {
    if (off !== undefined) return
    const other = rules.filter((one) => one.project !== project)
    const next = patch ? [...other, { ...rule, ...patch, project }] : other
    edit([{ what: { team: team.prefix }, changes: [{ field: 'reviewers', from: team.reviewers ?? null, to: next.length ? { rules: next } : null }] }])
      .then(() => { saved?.() })
      .catch(() => { failed?.() })
  }
  const heading = 'Review before pull requests'
  return (
    <>
      {!rule.on && pulls}
      <section className="before-pulls" aria-label={heading}>
        <div className="review-line">
          <h2>{heading}</h2>
          <Picker label="Review settings for" none="Whole team" caret value={scope} onChange={choose}
            choices={[{ id: 0, name: 'Whole team' }, ...(ofTeam ?? []).map(({ id, name }) => ({ id, name, note: rules.some((one) => one.project === id) ? 'Project settings' : 'Team settings' })), ...missing]} />
          {!gone && <Switch label={heading} isSelected={rule.on} off={off} onChange={(on) => { set({ on }) }}>{''}</Switch>}
        </div>
        {project !== null && (own ? <WhileHere returnTo={(area) => area.querySelector('button')}>
          <Button look="quiet" off={off} onPress={() => { set(null, () => { if (gone) choose(0) }) }}>{gone ? 'Remove project settings' : 'Use team settings'}</Button>
        </WhileHere>
          : <p>This project uses the team’s settings until you change them here.</p>)}
        {rule.on && !gone && <List key={scope} rule={rule} set={set} off={off} />}
      </section>
    </>
  )
}

function List({ rule, set, off }: { rule: ReviewRule; set: (patch: Partial<ReviewRule>, saved?: () => void, failed?: () => void) => void; off: string | undefined }) {
  const { crew, retired } = useBasics()
  const add = useRef<HTMLButtonElement>(null)
  const [saving, proposed] = useState<Reviewer[]>()
  const [picked, remember] = useState<ModelView>()
  const { models, accounts, more, companyKeys, keyPrices, modelProblem, isLoading } = useSharedChatsData()
  const { browseKeyModels, keyDialog } = useKeyModels(companyKeys)
  const [editing, pick] = useState<{ at: number; before: Reviewer[] }>()
  const at = editing?.at
  const [custom, type] = useState<string>()
  const [chosen, select] = useState<Reviewer>()
  const { order, count } = rule
  const options: Choice[] = accounts.map(({ account }) => ({
    who: { account: { program: account.program, id: account.id } }, name: 'Any agent on shift', group: account.label,
    note: account.signed_in === 'plan' ? 'Included in your plan' : account.signed_in === 'no' ? 'Not signed in' : 'May cost money',
  }))
  for (const group of inPicker(models, accounts, more, '').groups) {
    for (const model of group.models) options.push({ who: byModel(model), name: model.name, group: group.name, note: group.costs ?? (group.account?.account.signed_in === 'plan' ? 'Included in your plan' : 'May cost money') })
  }
  const available = picked && !models.some((model) => same(byModel(model), byModel(picked)))
    && 'key' in picked.place && companyKeys?.keys.some((row) => 'key' in picked.place && row.id === picked.place.key.id && row.state === 'saved')
    ? [...models, picked] : models
  const keys = keyPickerSection(available, companyKeys, keyPrices, '')
  for (const { model, keyName, price, listed, keyRow } of keys.models) {
    options.push({ who: byModel(model), name: model.name, group: keyName, note: price.exact ?? price.main,
      detail: <>{keyRow && <p>{remaining(keyRow)}</p>}<PriceNote words={price.main} company={keyRow?.settings.company} listed={listed ? model.name : undefined} asOf={keyRow?.models_at} /></> })
  }
  for (const agent of crew) options.push({ who: { agent: agent.id }, name: agent.name, group: 'Your agents', runsOn: agent.account || agent.family, note: agent.on_shift ? 'On shift' : 'Not on shift' })
  const find = (who: Reviewer) => {
    const now = 'model' in who ? modelOf({ place: who.model.place, model: who.model.name }, models) : undefined
    return options.find((one) => same(one.who, now ? byModel(now) : who))
  }
  const selected = chosen && find(chosen)
  const rows = order.map((who, id) => {
    const one = find(who)
    const past = 'agent' in who && retired.find(({ id }) => id === who.agent)
    if (past) return { id, key: JSON.stringify(who), name: past.name, group: past.family, note: 'Retired', detail: undefined }
    return { id, key: JSON.stringify(who), name: one?.name ?? ('model' in who ? who.model.name : 'Reviewer'), group: one?.runsOn ?? one?.group, note: one?.note ?? (isLoading ? 'Loading…' : modelProblem ? 'Couldn’t check' : 'Not connected'), detail: one?.detail }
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
  const open = (index?: number) => { proposed(undefined); pick(index === undefined ? undefined : { at: index, before: order }); select(undefined) }
  const valid = custom !== undefined && /^[1-9]\d*$/.test(custom) && Number(custom) < 4_294_967_295
  const saveCount = () => {
    if (valid && off === undefined) set({ count: Number(custom) }, () => { type((now) => now === custom ? undefined : now) })
  }
  const stale = editing && !same(editing.before, order) && !same(saving, order)
  const canAdd = !stale && selected && !order.some((who, i) => i !== at && same(who, selected.who))
  return (
    <>
      <div className="review-line">
        <strong>Number of reviews</strong>
        <Segments label="Number of reviews" off={off} value={custom === undefined ? String(count) : 'other'}
          choices={[...[1, 2, 3, ...(count > 3 ? [count] : [])].map((n) => ({ id: String(n), name: String(n) })), { id: 'other', name: 'Custom…' }]}
          onChange={(id) => { if (id === 'other') type(''); else { type(undefined); set({ count: Number(id) }) } }} />
        <span>Reviews can use your AI plan or a paid key.</span>
      </div>
      {custom !== undefined && <WhileHere returnTo={(area) => area.querySelector<HTMLElement>('.segment[data-selected]')}>
        <div data-keeps-escape="" onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return
          event.stopPropagation()
          event.preventDefault()
          if (event.key === 'Escape') type(undefined)
          else saveCount()
        }}>
          <Field autoFocus off={whileAway(off)} label="Custom number of reviews" inputMode="numeric" value={custom} onChange={type}
            error={custom && !valid ? 'Enter a whole number, 1 or more.' : undefined}
            end={<Button off={off} isDisabled={!valid} onPress={saveCount}>Save</Button>} />
        </div>
      </WhileHere>}
      <div className="review-line"><strong>Reviewers</strong><PriceHeading /></div>
      {isLoading && <p role="status">Looking for your models…</p>}
      {modelProblem && <p role="alert"><Words>{modelProblem}</Words></p>}
      {rows.length > 0 ? <WhileHere returnTo={() => add.current}><LongList label="Reviewers" rows={rows} keyOf={(row) => row.key}>{(shown) => <GridList className="team-list" aria-label="Reviewers" {...moving} {...lettersAreShortcuts}>
        {shown.map(({ id, key, name, group, note, detail }) => {
          const label = group ? `${name} · ${group}` : name
          return (
            <GridListItem key={key} id={key} textValue={label} className="team-line">
              <MoveGrip name={label} className="team-grip" />
              <span className="review-number">{id + 1}.</span>
              <Button look="quiet" label={`Edit reviewer ${String(id + 1)}, ${label}`} off={off} onPress={() => { open(id) }}>
                <span><strong><Words>{name}</Words></strong>{group && <> <Words>{group}</Words></>}</span>
              </Button>
              <span className="review-price"><Words>{note}</Words></span>
              <IconButton size={28} icon="close" label={`Remove ${label}`} off={off} onPress={() => { set({ order: order.filter((_, i) => i !== id) }) }} />
              {detail && <div className="review-detail">{detail}</div>}
            </GridListItem>
          )
        })}
      </GridList>}</LongList></WhileHere> : <p>No reviewers yet. Add a reviewer or you’ll need to skip the review for each commit.</p>}
      <div className="review-line">
        <Switch label="Ask the next reviewer if one is unavailable" isSelected={rule.take_next} off={off} onChange={(take_next) => { set({ take_next }) }} />
        <Button ref={add} icon="plus" off={off} onPress={() => { open(order.length) }}>Add reviewer…</Button>
      </div>
      <p>Reviewers are asked in order. They can’t edit the change. The writer can’t review it.</p>
      {at !== undefined && <Dialog title={at === editing?.before.length ? 'Add reviewer' : 'Change reviewer'} isOpen width={602} onClose={() => { open() }}
        actions={<><Button onPress={() => { open() }}>Cancel</Button>
          <Button look="primary" off={off} isDisabled={!canAdd} onPress={() => {
            if (!selected || !canAdd || saving) return
            const next = order.slice()
            next.splice(at, 1, selected.who)
            proposed(next)
            set({ order: next }, () => { pick((now) => now === editing ? undefined : now) }, () => { proposed(undefined) })
          }}>{at === editing?.before.length ? 'Add reviewer' : 'Save changes'}</Button></>}>
        <div className="review-pick">
          <PriceHeading />
          <Picker label="Find a reviewer" look="field" search="Find a reviewer" none="Choose an account, model or agent" width={510}
            choices={[...options.map(({ group, name, note, who }) => ({ id: JSON.stringify(who), name, group, note })),
              ...keys.browse.map(({ id, row, companyName }) => ({ id, name: `Choose or type a model for ${row.settings.name}…`, group: companyName, note: remaining(row) }))]}
            value={selected ? JSON.stringify(selected.who) : null} off={off} onChange={(id) => {
              const key = keys.browse.find((entry) => entry.id === id)
              if (key) browseKeyModels(key.row, (model) => { remember(model); select(byModel(model)) })
              else select(options.find(({ who }) => JSON.stringify(who) === id)?.who)
            }} />
          {isLoading && <p>Looking for your models…</p>}
          {modelProblem && <p role="alert"><Words>{modelProblem}</Words></p>}
          {selected && <p><Words>{selected.group}</Words> · <Words>{selected.note}</Words></p>}
          {selected?.detail}
          {stale && <p role="alert">The reviewer list changed. Close this dialog and choose again.</p>}
          {!stale && selected && !canAdd && <p>This reviewer is already on the list.</p>}
          <p>Reviewers receive the change, the issue and its requirements. If you add a paid reviewer, you’ll pay for reviews up to the key’s spending limits.</p>
        </div>
      </Dialog>}
      {keyDialog}
    </>
  )
}
