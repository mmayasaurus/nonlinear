import { useRef } from 'react'
import { whileAway } from '../../parts/away.ts'
import { Choices } from '../../parts/choices.tsx'
import { Switch } from '../../parts/tick.tsx'
import { MoreOptions } from '../team/step.tsx'
import { StaysHere } from './handoff.tsx'
import { Button } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { number, readNumber } from '../../parts/number.ts'
import { Picker } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { Fill } from '../../wire/Fill.ts'
import type { FillPart } from '../../wire/FillPart.ts'
import type { TurnUse } from '../../wire/TurnUse.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { many } from '../usage/words.ts'
import './fill.css'

const parts: Record<FillPart, string> = {
  instructions: 'Instructions and rules', tools: 'Tools', talk: 'Conversation',
  pictures: 'Pictures', files: 'Files', ours_added: 'Added by Nonlinear',
}

export function added(turn: TurnUse) {
  const lines = [
    [turn.instructions, 'instructions'], [turn.project_text, 'project details'], [turn.earlier, 'earlier messages'],
  ] as const
  const text = lines.filter(([n]) => n > 0).map(([n, what]) => `${what} (${many(n, 'character')})`)
  if (turn.files > 0) {
    const count = many(turn.files, 'file')
    text.push(turn.file_text ? `${count} (${many(turn.file_text, 'character')})` : count)
  }
  return `Added by Nonlinear · ${text.join(', ') || 'No extra text or files'}`
}

export function ContextUsed({ page, off, onRefresh }: { page: ChatPage; off?: string | undefined; onRefresh?: (() => void) | undefined }) {
  const { used, of, parts: rows = [], shortened } = page.fill ?? {}
  if (used == null) return null
  const turn = page.said.findLast((one) => one.by === 'model' && one.state !== 'coming')?.turn_use
  const percent = of ? Math.floor(used * 100 / of) : null
  const label = percent !== null ? `${number(percent)}% context used` : `${many(used, 'token')} used`
  const other = used - rows.reduce((sum, [, count]) => sum + count, 0)
  return (
    <div className="chat-fill">
      <Popup label="Context used" side="top end" button={<Button look="quiet" size="snug">{label}</Button>}>
        {(close) => <div className="fill-details">
          <strong>{of ? `${number(used)} of ${many(of, 'token')}` : label}</strong>
          {'account' in page.chat.place && page.chat.place.account.program === 'claude' && <p>Claude Code estimates what’s in context.</p>}
          {onRefresh && <Button look="quiet" size="snug" off={off} onPress={() => { close(); onRefresh() }}>Refresh context now</Button>}
          {percent !== null && percent >= 80 && <p>Nearly full. It will soon forget the beginning.</p>}
          {rows.map(([part, n]) => <p key={part}>{parts[part]} · {number(n)}</p>)}
          {rows.length > 0 && other > 0 && <p>Not broken down · {number(other)}</p>}
          {!!shortened && <p>Shortened {many(shortened, 'time')}</p>}
          {turn && <>
            <strong>Last answer</strong>
            <p>{added(turn)}</p>
            {!turn.tokens && <p>Total · Not known yet</p>}
            {turn.tokens && <>
              <p>Total · {many(turn.tokens.total, 'token')}</p>
              {turn.tokens.output !== null && <p>Thinking and answer · {number(turn.tokens.output)}</p>}
              {!!turn.tokens.reread && <p>Read again · {number(turn.tokens.reread)}</p>}
              {(turn.tokens.output !== null || turn.tokens.reread !== null) &&
                <p>Other · {number(turn.tokens.total - (turn.tokens.output ?? 0) - (turn.tokens.reread ?? 0))}</p>}
            </>}
          </>}
        </div>}
      </Popup>
    </div>
  )
}

export const longLabel = 'When a conversation gets long'
type At = { percent: number } | { tokens: number }
type Automatic = { automatic: At; after: number; preview: boolean }
type Choice = At | Automatic | 'off'
const first: At = { percent: 80 }
const units = [{ id: 'percent', name: '% full' }, { id: 'tokens', name: 'tokens' }] as const

function asChoice(value: JsonValue): Choice | undefined {
  if (value === 'off') return value
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (typeof value['after'] === 'number' && typeof value['preview'] === 'boolean') {
      const level = asChoice(value['automatic'] ?? null)
      if (level && level !== 'off' && !('automatic' in level)) return { automatic: level, after: value['after'], preview: value['preview'] }
    }
    if (typeof value['percent'] === 'number') return { percent: value['percent'] }
    if (typeof value['tokens'] === 'number') return { tokens: value['tokens'] }
  }
  return undefined
}

interface ReminderProps {
  raw: JsonValue
  parent?: { raw: JsonValue; source: string } | undefined
  writing: Drafting
  save: (value: JsonValue, from: JsonValue, then?: () => void) => void
  off?: string | undefined
  refused?: string | undefined
  fill?: Fill | undefined
  reportsShortening?: boolean | undefined
  program?: string | undefined
}

export function Reminder({ raw, parent, writing, save, off, refused, fill, program, reportsShortening }: ReminderProps) {
  const explicit = asChoice(raw)
  const current = explicit ?? asChoice(parent?.raw ?? null) ?? first
  const auto = current !== 'off' && 'automatic' in current ? current : undefined
  const at = current === 'off' ? first : 'automatic' in current ? current.automatic : current
  const savedUnit = 'percent' in at ? 'percent' : 'tokens'
  const saved = 'percent' in at ? at.percent : at.tokens
  const inherited = parent !== undefined && !explicit
  const draftName = (unit: string) => `long chat ${unit}`
  const unit = units.find(({ id }) => writing.drafts[draftName(id)])?.id ?? savedUnit
  const name = draftName(unit)
  const draft = writing.drafts[name]
  const text = draft?.text ?? number(saved)
  const typed = readNumber(text)
  const n = 'value' in typed ? typed.value : 0
  const percent = unit === 'percent'
  const invalid = !Number.isSafeInteger(n) || n <= 0 || (percent && n > 100)
  const changed = draft && draft.from !== JSON.stringify(raw)
  const of = fill?.of
  const equivalent = of && !invalid ? (percent ? many(Math.ceil(n * of / 100), 'token') : `${number(Math.round(n * 100 / of))}% full`) : null
  const choices = [{ id: 'remind', name: 'Remind me' }, { id: 'auto', name: 'Refresh context automatically' }, { id: 'off', name: 'Do nothing' }] as const
  const selection = current === 'off' ? 'off' : auto ? 'auto' : 'remind'
  const times = 'long chat after'
  const pending = writing.drafts[times]
  const amount = pending?.text ?? number(auto?.after || 2)
  const count = readNumber(amount)
  const after = 'value' in count ? count.value : 0
  const wrong = !Number.isSafeInteger(after) || after <= 0 || after > 4294967295
  const stale = pending && pending.from !== JSON.stringify(raw)
  const unavailable = program && (fill?.used == null || (percent && !of))
  const apply = () => {
    const level = { [unit]: n }
    const to = auto ? { ...auto, automatic: level } : level
    if (draft && !invalid && !changed && !off) save(to, raw, () => { writing.putAway(name, text, JSON.stringify(to)) })
  }
  const opened = useRef(raw)
  const onOpenChange = (open: boolean) => { if (open) opened.current = raw }
  const pick = (id: string) => {
    const active = id === 'auto' ? auto ?? { automatic: at, after: 0, preview: false } : at
    save(id === 'above' || id === 'off' ? id : active, parent ? opened.current : raw)
  }
  const finish = draft || pending ? 'Save the number or cancel your edit first.' : off
  return (
    <section className="long-chat" data-setting="long-chat">
      <h3>{longLabel}</h3>
      <div className="long-options">
      <div className="long-choice">
        {parent
          ? <Picker label={longLabel} choices={[{ id: 'above', name: `Default from ${parent.source}` }, ...choices]}
              value={inherited ? 'above' : selection} caret off={finish} onOpenChange={onOpenChange} onChange={pick} none="Default" />
          : <Segments label={longLabel} choices={choices} value={selection} off={finish} onChange={pick} />}
        {inherited && <span>{current === 'off' ? 'Do nothing' : `${auto ? 'Refresh context automatically' : 'Remind me'} at ${savedUnit === 'percent' ? `${number(saved)}% full` : many(saved, 'token')}`}
          {current !== 'off' && equivalent && !draft && ` (${equivalent})`}</span>}
      </div>
      {auto && <><p><StaysHere /></p><p>Writing a handoff uses one more answer. After that, each message is smaller.</p></>}
      {((!inherited && current !== 'off') || draft) && (
        <div className="long-at">
          <strong>At</strong>
          <Field label="At" hideLabel look="medium" width={104} inputMode="numeric" value={text} off={whileAway(off)}
            onChange={(next) => { writing.write(name, next, JSON.stringify(raw)) }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); apply() }
            }} />
          <Picker label="Measure by" choices={units} value={unit} none="Choose" off={finish} caret onOpenChange={onOpenChange} onChange={(next) => {
            if (next === unit) return
            const value = of ? (percent ? Math.ceil(saved * of / 100) : Math.round(saved * 100 / of)) : undefined
            writing.write(draftName(next), value === undefined ? '' : number(value), JSON.stringify(opened.current))
          }} />
          {draft && <>
            <Button size="snug" off={off ?? (invalid || changed ? 'Check the number first.' : undefined)} onPress={apply}>Save</Button>
            <Button size="snug" look="quiet" onPress={() => { writing.throwAway(name) }}>Cancel</Button>
          </>}
          {equivalent && <span>{equivalent}</span>}
          {invalid && <p role="alert">{percent ? 'Enter a whole number from 1 to 100.' : 'Enter a positive whole number of tokens.'}</p>}
          {changed && <p role="alert">The setting changed while you were typing. Cancel to see the current setting.</p>}
        </div>
      )}
      {auto && !inherited && <div className="long-when">
        <Choices look="lines" hideLabel label="When to refresh" off={finish} value={auto.after ? 'after' : 'now'}
          onChange={(id) => { save({ ...auto, after: id === 'after' ? 2 : 0 }, raw) }}
          choices={[
            { id: 'now', name: 'When it gets there' },
            { id: 'after', name: 'After it was shortened', end: <div className="long-count">
              <Field label="Number of shortenings" hideLabel inputMode="numeric" look="medium" width={68} off={whileAway(off)}
                value={amount} onChange={(next) => { writing.write(times, next, JSON.stringify(raw)) }} />
              times
            </div> },
          ]} />
        {pending && <div className="long-at">
          <Button size="snug" off={off ?? (wrong || stale ? 'Check the number first.' : undefined)}
            onPress={() => { save({ ...auto, after }, raw, () => { writing.putAway(times, amount) }) }}>Save</Button>
          <Button size="snug" look="quiet" onPress={() => { writing.throwAway(times) }}>Cancel</Button>
          {wrong && <p role="alert">Enter a positive whole number.</p>}
          {stale && <p role="alert">The setting changed in another window. Cancel to see it.</p>}
        </div>}
        <MoreOptions count={1} about="">
          <Switch label="Show me the handoff first" isSelected={auto.preview} off={finish}
            onChange={(preview) => { save({ ...auto, preview }, raw) }} />
        </MoreOptions>
      </div>}
      {current !== 'off' && !invalid && (percent ? n < 20 : of && n < of / 5) && <p>This will happen often.</p>}
      {!!auto?.after && !unavailable && program && reportsShortening === false && <p>“After it was shortened” isn’t available with <Words>{program}</Words>. Choose “When it gets there”.</p>}
      {current !== 'off' && unavailable && (fill?.used == null
        ? <p>Context used · Not known yet. <Words>{program}</Words> hasn’t reported it.</p>
        : <p><Words>{program}</Words> hasn’t reported the context size. Choose tokens instead.</p>)}
      {current !== 'off' && program && !!fill?.cutoff && <p><Words>{program}</Words> shortens at about {many(fill.cutoff, 'token')}.</p>}
      </div>
      <Refused what="Not changed.">{refused}</Refused>
    </section>
  )
}
