import { useRef } from 'react'
import { whileAway } from '../../parts/away.ts'
import { Choices } from '../../parts/choices.tsx'
import { Switch } from '../../parts/tick.tsx'
import { Goes } from './keeps-focus.tsx'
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
          {onRefresh && <Button look="quiet" size="snug" off={off} onPress={() => { close(); onRefresh() }}>Refresh context…</Button>}
          {percent !== null && percent >= 80 && <p>Context is nearly full. The agent may lose track of earlier messages.</p>}
          {rows.map(([part, n]) => <p key={part}>{parts[part]} · {number(n)}</p>)}
          {rows.length > 0 && other > 0 && <p>Other · {number(other)}</p>}
          {!!shortened && <p>Shortened {many(shortened, 'time')}</p>}
          {turn && <>
            <strong>Last reply</strong>
            <p>{added(turn)}</p>
            {!turn.tokens && <p>Total · Unavailable</p>}
            {turn.tokens && <>
              <p>Total · {many(turn.tokens.total, 'token')}</p>
              {turn.tokens.output !== null && <p>Thinking and reply · {number(turn.tokens.output)}</p>}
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

/** Whether the effective long-chat setting refreshes context automatically. */
export function isAutomaticLongChat(raw: JsonValue, parent?: JsonValue): boolean {
  const current = asChoice(raw) ?? asChoice(parent ?? null) ?? first
  return current !== 'off' && 'automatic' in current
}

function inWords(choice: Choice): string {
  if (choice === 'off') return 'Do nothing'
  const auto = 'automatic' in choice
  const at = auto ? choice.automatic : choice
  return `${auto ? 'Refresh context automatically' : 'Remind me'} at ${'percent' in at ? `${number(at.percent)}% full` : many(at.tokens, 'token')}`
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
  // A continued edit has the object we sent. The server can return its keys in another order.
  const differs = (from: string) => from !== JSON.stringify(raw) && from !== JSON.stringify(explicit)
  const changed = draft && differs(draft.from)
  const of = fill?.of
  const equivalent = of && !invalid ? (percent ? many(Math.ceil(n * of / 100), 'token') : `${number(Math.round(n * 100 / of))}% full`) : null
  const choices = [{ id: 'remind', name: 'Remind me' }, { id: 'auto', name: 'Refresh context automatically' }, { id: 'off', name: 'Do nothing' }] as const
  const selection = current === 'off' ? 'off' : auto ? 'auto' : 'remind'
  const times = 'long chat after'
  const pending = writing.drafts[times]
  const ownTiming = auto !== undefined && !inherited
  const showTiming = ownTiming || pending !== undefined
  const timesWhenEnabled = auto && auto.after !== 0 ? auto.after : 2
  const amount = pending?.text ?? number(timesWhenEnabled)
  const count = readNumber(amount)
  const after = 'value' in count ? count.value : 0
  const wrong = !Number.isSafeInteger(after) || after <= 0 || after > 4294967295
  const stale = pending && differs(pending.from)
  const unavailable = program && (fill?.used == null || (percent && !of))
  const apply = () => {
    const level = { [unit]: n }
    const to = auto ? { ...auto, automatic: level } : level
    if (draft && !invalid && !changed && !off) save(to, raw, () => { writing.putAway(name, text, JSON.stringify(to)) })
  }
  const options = useRef<HTMLDivElement>(null)
  const levelField = useRef<HTMLInputElement>(null)
  const timesField = useRef<HTMLInputElement>(null)
  const mode = () => options.current?.querySelector<HTMLElement>('.long-choice [aria-checked="true"]') ?? options.current?.querySelector<HTMLElement>('.long-choice button')
  const opened = useRef(raw)
  const onOpenChange = (open: boolean) => { if (open) opened.current = raw }
  const pick = (id: string) => {
    const active = id === 'auto' ? auto ?? { automatic: at, after: 0, preview: false } : at
    save(id === 'above' || id === 'off' ? id : active, parent ? opened.current : raw)
  }
  const finish = draft || pending ? 'Save the number or cancel your edit first.' : off
  // For all chats it is a section of its page. For a project, an agent or a chat it stands in one.
  const Heading = parent ? 'h3' : 'h2'
  return (
    <section className="long-chat" data-setting="long-chat">
      <Heading>{longLabel}</Heading>
      <div ref={options} className="long-options">
      <div className="long-choice">
        <strong className="long-name">Action</strong>
        {parent
          ? <Picker label={longLabel} choices={[{ id: 'above', name: `Default · ${inWords(asChoice(parent.raw) ?? first)}, from ${parent.source}` }, ...choices]}
              value={inherited ? 'above' : selection} caret off={finish} onOpenChange={onOpenChange} onChange={pick} none="Default" />
          : <Segments label={longLabel} choices={choices} value={selection} off={finish} onChange={pick} />}
        {inherited && <span>{inWords(current)}{current !== 'off' && equivalent && !draft && ` (${equivalent})`}</span>}
      </div>
      {auto && <><p className="long-stays"><StaysHere /></p><p>Writing a handoff takes an extra reply or two. After that, messages usually use fewer tokens.</p></>}
      {((!inherited && current !== 'off') || draft) && (
        <div className="long-at">
          <strong>{auto ? 'Refresh at' : 'Remind me at'}</strong>
          <Field label="Context used" inputRef={levelField} hideLabel look="medium" width={percent ? 58 : 104} inputMode="numeric" value={text} off={whileAway(off)}
            onChange={(next) => { writing.write(name, next, JSON.stringify(raw)) }}
            onKeyDown={(event) => {
              if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); apply() }
            }} />
          <Picker label="Measure by" choices={units} value={unit} none="Choose" off={finish} caret onOpenChange={onOpenChange} onChange={(next) => {
            if (next === unit) return
            const value = of ? (percent ? Math.ceil(saved * of / 100) : Math.round(saved * 100 / of)) : undefined
            writing.write(draftName(next), value === undefined ? '' : number(value), JSON.stringify(opened.current))
          }} />
          {draft && <Goes returnTo={() => levelField.current ?? mode()}>
            <Button size="snug" off={off ?? (invalid || changed ? 'Check the number first.' : undefined)} onPress={apply}>Save</Button>
            <Button size="snug" look="quiet" onPress={() => { writing.throwAway(name) }}>Cancel</Button>
          </Goes>}
          {equivalent && <span>{equivalent}</span>}
          {invalid && <p role="alert">{percent ? 'Enter a whole number from 1 to 100.' : 'Enter a positive whole number of tokens.'}</p>}
          {changed && <p role="alert">The setting changed while you were typing. Cancel to see the current setting.</p>}
        </div>
      )}
      {showTiming && <div className="long-when">
        {ownTiming && <Choices look="lines" hideLabel label="When to refresh" off={finish} value={auto.after ? 'after' : 'now'}
          onChange={(id) => { save({ ...auto, after: id === 'after' ? 2 : 0 }, raw) }}
          choices={[
            { id: 'now', name: 'As soon as it’s that full' },
            { id: 'after', name: 'After the AI shortens the conversation', end: <div className="long-count">
              <Field label="Times the context must be shortened" inputRef={timesField} hideLabel inputMode="numeric" look="medium" width={48} off={whileAway(off)}
                value={amount} onChange={(next) => { writing.write(times, next, JSON.stringify(raw)) }} />
              {after === 1 ? 'time' : 'times'}
            </div> },
          ]} />}
        {pending && <Goes returnTo={() => timesField.current ?? mode()}><div className="long-at">
          {!ownTiming && <span>Times the context must be shortened · <Words>{amount}</Words></span>}
          {ownTiming && <Button size="snug" off={off ?? (wrong || stale ? 'Check the number first.' : undefined)}
            onPress={() => {
              const to = { ...auto, after }
              save(to, raw, () => { writing.putAway(times, amount, JSON.stringify(to)) })
            }}>Save</Button>}
          <Button size="snug" look="quiet" onPress={() => { writing.throwAway(times) }}>Cancel</Button>
          {wrong && <p role="alert">Enter a positive whole number.</p>}
          {stale && <p role="alert">The setting changed in another window. Cancel to see it.</p>}
        </div></Goes>}
        {ownTiming && <Switch label="Show me the handoff first" isSelected={auto.preview} off={finish}
          onChange={(preview) => { save({ ...auto, preview }, raw) }} />}
      </div>}
      {current !== 'off' && !invalid && (percent ? n < 20 : of && n < of / 5) && <p>This low setting may trigger frequent reminders or refreshes.</p>}
      {!!auto?.after && !unavailable && program && reportsShortening === false && <p><Words>{program}</Words> doesn’t report when it shortens the context. Choose “As soon as it’s that full.”</p>}
      {current !== 'off' && unavailable && (fill?.used == null
        ? <p><Words>{program}</Words> hasn’t reported how much context is in use yet.</p>
        : <p><Words>{program}</Words> hasn’t reported the context size. Choose tokens instead.</p>)}
      {current !== 'off' && program && !!fill?.cutoff && <p><Words>{program}</Words> shortens the context at about {many(fill.cutoff, 'token')}.</p>}
      </div>
      <Refused what="Not changed.">{refused}</Refused>
    </section>
  )
}
