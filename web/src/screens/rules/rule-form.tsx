import { useEffect, useEffectEvent, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton, Lead, MayBeOff } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { restKeys, type ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection, SubMenu } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Picker } from '../../parts/picker.tsx'
import { MoreOptions } from '../team/step.tsx'
import { Segments } from '../../parts/segments.tsx'
import { MANY, TickSections } from '../issues/choices.tsx'
import { conditionChoices, conditions, effectChoices, effectIcon, effectKinds, effectOf, effects, kindOf, notOutside, type EffectKind, type RuleKnown } from './kinds.tsx'
import { defaults, conditionKinds, type Effect, type RuleBy, type RuleCondition, type RuleDraft, type RuleView, type Tried } from './made-of.ts'
import { sentence, allHaveToBe, clashOf, clashSaid, effectName, isForOutside, valueName } from './words.ts'

export interface RuleFormProps extends RuleKnown {
  live?: boolean | undefined
  isOpen: boolean
  draft: RuleDraft
  onChange: (draft: RuleDraft) => void
  /** By Esc or a press beside it. The draft stays. */
  onClose: () => void
  /** "Cancel". */
  onCancel: () => void
  /** Where the focus goes if what had it before is gone. */
  returnTo: ReturnTo
  /** Somebody took the rule away meanwhile. This stands there then, with the words that were
      written, and nothing can be saved. */
  gone: ReactNode
  /** What VoiceOver hears of it. The page behind the dialog says nothing. */
  said: string
  /** The others too, in their order. */
  rules: readonly RuleView[]
  /** Saves it, and turns it on. */
  onSave: () => void
  isSaving: boolean
  refused: string | undefined
  /** What it would have done. `null` while that is counted. */
  tried: Tried | null
  onTry: (draft: RuleDraft) => void
  off: string | undefined
}

/** A rule that is made or changed: what it asks, what it does, which other rule is in its way,
    and what it would have done with the last ones. */
export function RuleForm({ live, isOpen, draft, onChange, onClose, onCancel, returnTo, gone, said, rules, onSave, isSaving, refused, tried, onTry, off, ...given }: RuleFormProps) {
  const { known } = given
  const close = useRef<HTMLButtonElement>(null)
  const isGone = Boolean(gone)
  const was = draft.id === null ? undefined : rules.find(({ id }) => id === draft.id)
  // What is on its way stays as it was sent.
  const set = (change: Partial<RuleDraft>) => {
    if (!isSaving) onChange({ ...draft, ...change })
  }
  // One of which nothing is ticked asks nothing yet.
  const only_if = draft.only_if.filter(({ any }) => any.length > 0)
  const options = draft.options ?? defaults
  const when = options.when
  const trigger = (value: typeof when) => { set({ options: { ...options, when: value } }) }
  const clash = clashOf(rules, live ? { ...draft, options } : draft)
  const isWhole = draft.name.trim() !== '' && draft.then.length > 0 && draft.then.every((item) => {
    if ('comment' in item) return item.comment.trim() !== ''
    if ('tell' in item) return item.tell.trim() !== ''
    if ('accept' in item) return item.accept.trim() !== ''
    if ('answer' in item) return item.answer.question.trim() !== '' && item.answer.text.trim() !== ''
    return true
  }) && [options.hour, options.minute].every((n) => n === null || (Number.isInteger(n) && n > 0))
  const replaceEffect = (i: number, action: Effect) => { set({ then: draft.then.map((other, index) => index === i ? action : other) }) }
  const isDone = draft.then.some((effect) => 'leave_triage' in effect && given.team.statuses.find(({ name }) => name === effect.leave_triage.to)?.kind === 'done')
  const cant = isForOutside(draft.only_if) ? notOutside : {}
  /** One of those was chosen before the rule was one for what comes from outside. */
  const [whyNot] = draft.then.flatMap((effect) => cant[kindOf(effect)?.kind ?? 'type'] ?? [])
  const title = isGone ? 'This rule is no longer available' : live ? (draft.id === null ? 'New automation' : 'Edit automation') : draft.id === null ? 'Add triage rule' : 'Edit triage rule'
  const asks = JSON.stringify([when, draft.only_if, draft.then])
  const look = useEffectEvent(() => {
    onTry(draft)
  })
  useEffect(() => {
    if (isOpen && !isGone) look()
  }, [isOpen, isGone, asks])
  // What had the focus went with the rule. Whoever was in the middle of a word presses nothing by it.
  useEffect(() => {
    if (!isOpen || !isGone) return
    close.current?.focus()
    restKeys()
  }, [isOpen, isGone])
  return (
    <Dialog
      isOpen={isOpen}
      onClose={onClose}
      returnTo={returnTo}
      title={title}
      width={live ? 730 : 680}
      note={isGone ? undefined : live ? 'Applies to future changes only.' : 'This rule applies only to new arrivals.'}
      actions={isGone ? <Button ref={close} look="primary" onPress={onClose}>Close</Button> : (
        <>
          <Button onPress={onCancel}>Cancel</Button>
          <Button look="primary" isDisabled={!isWhole} isPending={isSaving} off={off ?? whyNot} onPress={onSave}>
            {was?.on ? 'Save' : live ? 'Save and switch on' : 'Enable rule'}
          </Button>
        </>
      )}
    >
      <p className="unseen" role="status">{said}</p>
      {isGone ? gone : (
        <div className="rule-form">
          <div className="rule-form-name">
            <Field label={live ? 'Automation name' : 'Rule name'} autoFocus isReadOnly={isSaving} value={draft.name} onChange={(name) => { set({ name }) }} />
          </div>
          {live && <Part name="When" note={undefined}>
            <div className="automation-actions">
              {([['enters_triage', 'Enters Triage'], ['filed', 'Issue filed'], ['got_stuck', 'Gets stuck'], ['sent_back', 'Sent back twice'], ['parts_ended', 'Last sub-issue closes']] as const).map(([id, name]) =>
                <Button key={id} aria-pressed={when === id} look={when === id ? 'primary' : 'plain'} onPress={() => { trigger(id) }}>{name}</Button>)}
              <Picker label="Status changes to" none="Status changes to…" caret choices={given.team.statuses.filter((one) => !one.hidden)}
                value={typeof when === 'object' && 'becomes' in when ? when.becomes : null} onChange={(becomes) => { trigger({ becomes }) }} />
              <Picker label="Field changes" none="Field changes…" caret choices={(['title', 'description', 'type', 'area', 'project', 'status', 'priority', 'owners', 'labels', 'due_on', 'estimate', 'proof_level'] as const).map((id) => ({ id, name: id.replaceAll('_', ' ') }))}
                value={typeof when === 'object' && 'changed' in when ? when.changed : null} onChange={(changed) => { trigger({ changed }) }} />
            </div>
          </Part>}
          <Part name={live ? 'Only if' : 'If'} note={live ? 'Leave empty to match every issue on this team.' : allHaveToBe(only_if.length)}>
            <Fits
              all={only_if.map((one) => ({
                key: one.by,
                icon: conditionIcon(one, given),
                kind: conditions[one.by].name,
                does: one.is ? 'is' : 'is not',
                what: listed(one.any.map((value) => valueName(one.by, value, known)), 'or'),
                menu: conditionMenu({ given, draft, set, by: one.by }),
                isNot: false,
                onAway: () => {
                  set({ only_if: draft.only_if.filter(({ by }) => by !== one.by) })
                },
              }))}
              add={conditionKinds.filter((by) => !only_if.some((one) => one.by === by)).map((by) => (
                <SubMenu key={by} label={conditions[by].name} icon={conditions[by].icon} {...conditionMenu({ given, draft, set, by })} />
              ))}
            />
          </Part>
          <Part name="Then" note={isDone ? 'The issue skips review.' : undefined}>
            <Fits
              all={draft.then.map((effect, at) => {
                const its = kindOf(effect)
                return {
                  key: its?.kind ?? `comment ${String(at)}`,
                  icon: <Lead icon={effectIcon(effect, given)} size={15} />,
                  kind: its ? effects[its.kind].name : 'accept' in effect ? 'Accept' : 'answer' in effect ? 'Answer' : 'field' in effect ? 'Change' : 'tell' in effect ? 'Notify me' : 'trash' in effect ? 'Move to' : 'Comment',
                  does: its ? 'becomes' : 'comment' in effect ? 'says' : '',
                  what: effectName(effect, known),
                  menu: its && effectMenu({ given, draft, set, kind: its.kind }),
                  isNot: its !== null && cant[its.kind] !== undefined,
                  onAway: () => {
                    set({ then: draft.then.filter((one) => one !== effect) })
                  },
                }
              })}
              add={[...effectKinds
                .filter((kind) => cant[kind] === undefined && !draft.then.some((effect) => kindOf(effect)?.kind === kind) && effectChoices(kind, given).length > 0)
                .map((kind) => (
                  <SubMenu key={kind} label={effects[kind].name} icon={effects[kind].icon} {...effectMenu({ given, draft, set, kind })} />
                )),
                ...(live ? [
                  <MenuItem key="comment" onAction={() => { set({ then: [...draft.then, { comment: '' }] }) }}>Add a comment</MenuItem>,
                  <MenuItem key="tell" onAction={() => { set({ then: [...draft.then, { tell: '' }] }) }}>Notify me in Inbox</MenuItem>,
                  <MenuItem key="accept" onAction={() => { set({ then: [...draft.then, { accept: '' }] }) }}>Accept a requirement without proof</MenuItem>,
                  <MenuItem key="answer" onAction={() => { set({ then: [...draft.then, { answer: { question: '', text: '' } }] }) }}>Answer a question</MenuItem>,
                  <MenuItem key="trash" onAction={() => { set({ then: [...draft.then, { trash: true }] }) }}>Move to Trash</MenuItem>,
                ] : []),
              ]}
              cant={effectKinds.flatMap((kind) => {
                const why = cant[kind]
                return why === undefined ? [] : [{ name: effects[kind].name, why }]
              })}
            />
          </Part>
          {live && draft.then.map((one, i) => {
            if ('answer' in one) return <div key={i}>
              <Field label="Exact question" value={one.answer.question} isReadOnly={isSaving} onChange={(question) => { replaceEffect(i, { answer: { ...one.answer, question } }) }} />
              <Field label="Your answer" value={one.answer.text} isReadOnly={isSaving} onChange={(text) => { replaceEffect(i, { answer: { ...one.answer, text } }) }} />
              <p>The agent will see which automation answered the question, and you won’t be able to undo the answer.</p>
            </div>
            if ('accept' in one) return <div key={i}>
              <Field label="Exact requirement from Done means" value={one.accept} isReadOnly={isSaving} onChange={(accept) => { replaceEffect(i, { accept }) }} />
              <p>This marks the matching requirement as met without proof.</p>
            </div>
            if ('comment' in one || 'tell' in one) return <Field key={i} label={'comment' in one ? 'Comment text' : 'Inbox message'} value={'comment' in one ? one.comment : one.tell} isReadOnly={isSaving}
              onChange={(text) => { replaceEffect(i, 'comment' in one ? { comment: text } : { tell: text }) }} />
            return null
          })}
          {draft.then.some((effect) => 'trash' in effect) && <p>You can restore the issue until you empty Trash.</p>}
          <div role="status">
            {clash && (
              <div className="rule-clash">
                <Icon name="same" size={19} color="acc" />
                <div>
                  <strong><Words>{clashSaid(clash, known).what}</Words></strong>
                  <p><Words>{clashSaid(clash, known).why}</Words></p>
                </div>
                <Button onPress={() => { set({ before: clash.rule.id }) }}>Move this rule above it</Button>
              </div>
            )}
          </div>
          {live && draft.then.length > 0 && <p><Words>{sentence(draft, known)}</Words></p>}
          {(!live || draft.then.length > 0) && <WouldHave tried={tried} live={live} />}
          {live && <MoreOptions count={2} about="How often this automation can run">
            {(['minute', 'hour'] as const).map((key) => <div className="automation-actions" key={key}>
              <Field label={key === 'minute' ? 'Runs per minute' : 'Runs per hour on one issue'} value={options[key] === null ? '' : String(options[key])}
                onChange={(value) => { if (/^\d*$/.test(value)) set({ options: { ...options, [key]: value === '' ? null : Number(value) } }) }} />
              <Button onPress={() => { set({ options: { ...options, [key]: options[key] === null ? defaults[key] : null } }) }}>{options[key] === null ? 'Use default limit' : 'No limit'}</Button>
              {options[key] === null && <span>No limit</span>}
            </div>)}
          </MoreOptions>}
          <Refused what="Not saved." isKept>{refused}</Refused>
        </div>
      )}
    </Dialog>
  )
}


function Part({ name, note, children }: { name: string; note: string | undefined; children: ReactNode }) {
  return (
    <div className="rule-part" role="group" aria-label={name}>
      <strong>{name}</strong>
      <div>
        {children}
        {note !== undefined && <p>{note}</p>}
      </div>
    </div>
  )
}

interface Fit {
  key: string
  icon: ReactElement
  kind: string
  does: string
  what: string
  /** The lines to change it with. Nothing: it can only be taken away. */
  menu: Omit<ComponentProps<typeof SubMenu>, 'label'> | null
  /** The rule can't have it. */
  isNot: boolean
  onAway: () => void
}

/** The conditions or the changes that are there, and a button for one more. If one goes, the focus
    is on the one that comes after it. `cant`: what such a rule can't have. Each says why with the
    pointer or the keyboard on it. */
function Fits({ all, add, cant = [] }: { all: readonly Fit[]; add: ReactNode[]; cant?: readonly { name: string; why: string }[] }) {
  const list = useNextLine()
  return (
    <ul ref={list} className="rule-fits">
      {all.map(({ key, icon, kind, does, what, menu, isNot, onAway }) => {
        const words = <span><span className="rule-fit-kind">{kind} {does}</span> <strong><Words>{what}</Words></strong></span>
        return (
          <li key={key} data-key={key} tabIndex={-1} aria-label={`${kind} ${does} ${what}`} className="rule-fit" data-not={isNot || undefined}>
            {menu ? <Menu {...menu} label={kind} side="bottom start" button={<Button look="plain" size="small" icon={icon}>{words}</Button>} /> : <span className="rule-fit-still">{icon}{words}</span>}
            <IconButton icon="close" size={26} iconSize={13} label={`Take ${kind} away`} onPress={onAway} />
          </li>
        )
      })}
      {add.length > 0 && (
        <li data-key="add" tabIndex={-1} aria-label="One more">
          <Menu label="Add" side="bottom start" width={220} button={<Button look="quiet" icon="plus">Add</Button>}>{add}</Menu>
        </li>
      )}
      {cant.map(({ name, why }) => (
        <li key={`not ${name}`} data-key={`not ${name}`} tabIndex={-1} aria-label={name}>
          <MayBeOff off={why} className="rule-cant">{name}<span className="rule-cant-why" aria-hidden="true">i</span></MayBeOff>
        </li>
      ))}
    </ul>
  )
}

function conditionIcon({ by, any }: RuleCondition, given: RuleKnown): ReactElement {
  const its = conditionChoices(by, given).find(({ values }) => any.length === 1 && values.some((value) => any.includes(value)))
  return <Lead icon={its?.icon ?? conditions[by].icon} size={15} />
}

interface OneProps {
  given: RuleKnown
  draft: RuleDraft
  set: (change: Partial<RuleDraft>) => void
}

/** What a condition can be, as lines to tick, and "is" or "is not" above them. */
function conditionMenu({ given, draft, set, by }: OneProps & { by: RuleBy }) {
  const one = draft.only_if.find((condition) => condition.by === by) ?? { by, is: true, any: [] }
  const choices = conditionChoices(by, given)
  const { name } = conditions[by]
  const change = (now: RuleCondition) => {
    const isThere = draft.only_if.some((condition) => condition.by === by)
    set({ only_if: isThere ? draft.only_if.map((condition) => (condition.by === by ? now : condition)) : [...draft.only_if, now] })
  }
  return {
    width: 246,
    ...(choices.length >= MANY && { search: `Find: ${name.toLowerCase()}` }),
    head: (
      <>
        {name}
        <Segments
          label={`${name}: is, or is not`}
          value={one.is ? 'is' : 'not'}
          onChange={(now) => {
            change({ ...one, is: now === 'is' })
          }}
          choices={[{ id: 'is', name: 'is' }, { id: 'not', name: 'is not' }]}
        />
      </>
    ),
    children: (
      <TickSections
        label={name}
        choices={choices}
        value={choices.filter(({ values }) => values.some((value) => one.any.includes(value))).map(({ id }) => id)}
        onChange={(id, isOn) => {
          const values = choices.find((choice) => choice.id === id)?.values ?? []
          const others = one.any.filter((value) => !values.includes(value))
          change({ ...one, any: isOn ? [...others, ...values] : others })
        }}
      />
    ),
  }
}

/** What can be set, as lines to choose one from. */
function effectMenu({ given, draft, set, kind }: OneProps & { kind: EffectKind }) {
  const at = draft.then.findIndex((effect) => kindOf(effect)?.kind === kind)
  const now = draft.then[at]
  const choices = effectChoices(kind, given)
  const value = (now && kindOf(now)?.id) ?? null
  const groups = [...new Set(choices.map(({ group }) => group))]
  const pick = (id: string) => {
    const choice = choices.find((one) => one.id === id)
    if (!choice) return
    const effect: Effect = effectOf(kind, choice)
    set({ then: at < 0 ? [...draft.then, effect] : draft.then.map((one, i) => (i === at ? effect : one)) })
  }
  const children = groups.map((group) => {
    const its = choices.filter((choice) => choice.group === group)
    return (
      <MenuSection
        key={group === undefined ? '' : `group ${group}`}
        {...(group === undefined ? { label: effects[kind].name } : { title: group })}
        value={its.some((choice) => choice.id === value) ? value : null}
        onChange={pick}
      >
        {its.map(({ id, name, icon }) => <MenuItem key={id} id={id} text={name} icon={icon}>{name}</MenuItem>)}
      </MenuSection>
    )
  })
  return { width: 246, ...(choices.length >= MANY && { search: `Find: ${effects[kind].name.toLowerCase()}` }), children }
}

/** What it would have done with the last ones that came in. */
function WouldHave({ tried, live }: { tried: Tried | null; live?: boolean | undefined }) {
  const [isAll, setAll] = useState(false)
  const count = tried?.changed.length ?? 0
  const shown = isAll ? (tried?.changed ?? []) : (tried?.changed.slice(0, 3) ?? [])
  return (
    <section className="rule-tried" aria-labelledby="rule-tried">
      {live && <><strong>What would it have done?</strong><p>Last 30 days · Nothing was changed.</p>
        {tried?.problem && <p role="alert">{tried.problem}</p>}
        {!!tried?.unknown && <p>History doesn’t have enough detail for {tried.unknown} more events.</p>}</>}
      <header>
        <div role="status">
          <h3 id="rule-tried">
            {live ? tried === null ? 'Checking history…' : `${String(count)} matches in ${String(tried.of)} events` : tried === null ? 'Checking recent arrivals…' : tried.of === 0 ? 'No issues in Triage yet' : <>It would have changed <strong>{count === 0 ? 'none' : count} of the last {tried.of}</strong></>}
          </h3>
        </div>
        {count > 3 && <Button again look="text" onPress={() => { setAll(!isAll) }}>{isAll ? 'Show 3' : `Show all ${String(count)}`}</Button>}
      </header>
      {shown.length > 0 && (
        <ul>
          {shown.map(({ id, title }, i) => (
            <li key={`${id}-${String(i)}`}><span>{id}</span><span><Words>{title}</Words></span></li>
          ))}
        </ul>
      )}
    </section>
  )
}

