import { useEffect, useEffectEvent, useRef, useState, type ComponentProps, type ReactElement, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton, Lead, MayBeOff } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { isDay } from '../../parts/ago.tsx'
import { asTyped } from '../table/typed.ts'
import { read } from '../yours/field-values.ts'
import { useRestsForNewWords } from '../crew/rests.ts'
import { capital } from '../planning/words.ts'
import { isOwn, type OwnBy } from '../issues/view.ts'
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
import { Sentence, triggers, type Trigger, conditionChoices, conditionKind, effectChoices, effectIcon, effectKinds, effectOf, effects, kindOf, notOutside, type EffectKind, type RuleKnown } from './kinds.tsx'
import { defaults, conditionKinds, type Effect, type RuleBy, type RuleCondition, type RuleDraft, type RuleView, type Tried } from './made-of.ts'
import { sentence, triggerField, allHaveToBe, clashOf, clashSaid, effectName, isForOutside, valueName } from './words.ts'

export interface RuleFormProps extends RuleKnown {
  live?: boolean | undefined
  schedule?: ReactNode
  endTrial?: (() => void) | undefined
  hasConflict?: boolean | undefined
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
export function RuleForm({ live, schedule, endTrial, hasConflict, isOpen, draft, onChange, onClose, onCancel, returnTo, gone, said, rules, onSave, isSaving, refused, tried, onTry, off, ...given }: RuleFormProps) {
  const { known } = given
  const close = useRef<HTMLButtonElement>(null)
  const isGone = Boolean(gone)
  const was = draft.id === null ? undefined : rules.find(({ id }) => id === draft.id)
  const { begins, isStill } = useRestsForNewWords(hasConflict && was ? JSON.stringify([was.name, was.on, was.options, was.only_if, was.then]) : '')
  // What is on its way stays as it was sent.
  const set = (change: Partial<RuleDraft>) => {
    if (!isSaving) onChange({ ...draft, ...change })
  }
  // One of which nothing is ticked asks nothing yet.
  const only_if = draft.only_if.filter(({ any }) => any.length > 0)
  const options = draft.options ?? defaults
  const when = options.when
  const trigger = (value: typeof when) => { set({ options: { ...options, when: value } }) }
  const clash = clashOf(rules, live ? { ...draft, options } : draft, known)
  const fields = live ? known.fields ?? [] : []
  const byKinds: RuleBy[] = [...conditionKinds, ...fields.map((f) => `own ${String(f.id)}` as OwnBy)]
  const validLimit = (n: number | null) => n === null || (Number.isInteger(n) && n >= 1 && n <= 4294967295)
  const isWhole = draft.name.trim() !== '' && draft.then.length > 0 && draft.then.every((item) => {
    if ('own' in item) return !item.wrong && item.value !== null && fields.some((field) => field.id === item.own)
    if ('comment' in item) return item.comment.trim() !== ''
    if ('tell' in item) return item.tell.trim() !== ''
    if ('accept' in item) return item.accept.trim() !== ''
    return true
  }) && [options.hour, options.minute].every(validLimit)
  const replaceEffect = (i: number, action: Effect) => { set({ then: draft.then.map((other, index) => index === i ? action : other) }) }
  const isDone = draft.then.some((effect) => 'leave_triage' in effect && given.team.statuses.find(({ name, id }) => effect.leave_triage.id === undefined ? name === effect.leave_triage.to : id === effect.leave_triage.id)?.kind === 'done')
  const outside = isForOutside(draft.only_if)
  const cant = outside ? notOutside : {}
  /** One of those was chosen before the rule was one for what comes from outside. */
  const [whyNot] = draft.then.flatMap((effect) => {
    const its = kindOf(effect)
    if (outside && its?.kind === 'label' && !effectChoices('label', given, true).some(({ id }) => id === its.id)) {
      return ['Choose a label that doesn’t change who reviews outside reports.']
    }
    if (its) return cant[its.kind] ?? []
    return outside && !('comment' in effect || 'tell' in effect) ? ['Remove this action or change the “Who filed it” condition.'] : []
  })
  const title = isGone ? (live ? 'This automation is no longer available' : 'This rule is no longer available') : live ? (draft.id === null ? 'New automation' : 'Edit automation') : draft.id === null ? 'Add triage rule' : 'Edit triage rule'
  const asks = JSON.stringify([when, draft.only_if, draft.then.map((effect) =>
    'comment' in effect ? 'comment' : 'tell' in effect ? 'tell' : 'accept' in effect ? 'accept' : effect)])
  const look = useEffectEvent(() => {
    // The limits have no bearing on which past events match.
    onTry(live ? { ...draft, options: { ...defaults, when } } : draft)
  })
  const stop = useEffectEvent(() => { endTrial?.() })
  useEffect(() => {
    if (!isOpen || isGone) return
    if (!live) { look(); return }
    const timer = window.setTimeout(() => { look() }, 250)
    return () => { window.clearTimeout(timer); stop() }
  }, [isOpen, isGone, asks, live])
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
      {...(live && { close: 'Close' })}
      note={isGone ? undefined : live ? 'Applies to future changes only.' : 'This rule applies only to new arrivals.'}
      actions={isGone ? <Button ref={close} look="primary" onPress={onClose}>Close</Button> : (
        <>
          <Button onPress={onCancel}>Cancel</Button>
          <Button look="primary" isDisabled={!isWhole} isPending={isSaving} off={off ?? whyNot} onPressStart={begins} onPress={() => { if (isStill()) onSave() }}>
            {hasConflict ? was?.on ? 'Replace saved automation' : 'Replace and switch on' : was?.on ? 'Save' : live ? 'Save and switch on' : 'Enable rule'}
          </Button>
        </>
      )}
    >
      <p className="unseen" role="status">{said}</p>
      {isGone ? gone : (
        <div className="rule-form">
          {hasConflict && was && <div role="alert">
            <p>This automation changed in another window. Review the saved version below. If you replace it, your version will be on.</p>
            <strong><Words>{was.name}</Words> · {was.on ? 'On' : 'Off'}</strong>
            <p><Words>{sentence(was, known)}</Words></p>
            {was.then.map((action, index) => 'comment' in action || 'tell' in action
              ? <p key={index}>{'comment' in action ? 'Comment' : 'Inbox message'} · <Words>{effectName(action, known)}</Words></p> : null)}
            <p>Runs per minute · {was.options?.minute ?? 'No limit'} · Runs per issue per hour · {was.options?.hour ?? 'No limit'}</p>
          </div>}
          <div className="rule-form-name">
            <Field label={live ? 'Automation name' : 'Rule name'} autoFocus isReadOnly={isSaving} value={draft.name} onChange={(name) => { set({ name }) }} />
          </div>
          {live && <Part name="When" note={undefined}>
            <div className="automation-triggers">
              {(Object.keys(triggers) as Trigger[]).map((id) => {
                const { name, icon } = triggers[id]
                if (id === 'clock') return draft.id === null && <span key={id}>{schedule}</span>
                if (id === 'becomes') return <Picker key={id} label={name} icon={icon} none="Status changes to…" caret choices={given.team.statuses.filter((one) => !one.hidden)}
                  value={typeof when === 'object' && 'becomes' in when ? when.becomes : null} onChange={(becomes) => { trigger({ becomes }) }} />
                if (id === 'changed') return <Picker key={id} label={name} icon={icon} none="Field changes…" caret choices={(['title', 'description', 'type', 'area', 'project', 'milestone', 'cycle', 'status', 'priority', 'owners', 'labels', 'starts_on', 'due_on', 'estimate', 'proof_level', 'own'] as const).map((id) => ({ id, name: capital(triggerField(id)) }))}
                  value={typeof when === 'object' && 'changed' in when ? when.changed : null} onChange={(changed) => { trigger({ changed }) }} />
                return <Button key={id} icon={icon} aria-pressed={when === id} onPress={() => { trigger(id) }}>{name}</Button>
              })}
            </div>
          </Part>}
          <Part name={live ? 'Only if' : 'If'} note={live ? 'Leave empty to include all issues on this team that trigger the automation.' : allHaveToBe(only_if.length)}>
            {live && only_if.some(({ by }) => isOwn(by) && !fields.some((field) => field.id === Number(by.slice(4)))) &&
              <p>A custom field is unavailable. Remove its condition or restore the field from Trash to run this automation.</p>}
            <Fits
              all={only_if.map((one) => ({
                key: one.by,
                icon: conditionIcon(one, given),
                kind: conditionKind(one.by, known).name,
                does: one.is ? 'is' : 'is not',
                what: listed(one.any.map((value) => valueName(one.by, value, known)), 'or'),
                menu: conditionMenu({ given, draft, set, by: one.by }),
                isNot: false,
                onAway: () => {
                  set({ only_if: draft.only_if.filter(({ by }) => by !== one.by) })
                },
              }))}
              add={byKinds.filter((by) => !only_if.some((one) => one.by === by)).map((by) => (
                <SubMenu key={by} label={conditionKind(by, given.known).name} icon={conditionKind(by, given.known).icon} {...conditionMenu({ given, draft, set, by })} />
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
                  kind: its ? effects[its.kind].name : 'own' in effect ? fields.find((field) => field.id === effect.own)?.name ?? 'Field unavailable' : 'accept' in effect ? 'Mark as met' : 'field' in effect ? 'Change' : 'tell' in effect ? 'Notify me' : 'wake' in effect ? 'Unsnooze' : 'trash' in effect ? 'Move to' : 'Comment',
                  does: its || 'own' in effect ? 'becomes' : 'comment' in effect ? 'says' : '',
                  what: effectName(effect, known),
                  menu: its && effectMenu({ given, draft, set, kind: its.kind }),
                  isNot: its !== null && cant[its.kind] !== undefined,
                  onAway: () => {
                    set({ then: draft.then.filter((one) => one !== effect) })
                  },
                }
              })}
              add={[...effectKinds
                .filter((kind) => cant[kind] === undefined && !draft.then.some((effect) => kindOf(effect)?.kind === kind) && effectChoices(kind, given, outside).length > 0)
                .map((kind) => (
                  <SubMenu key={kind} label={effects[kind].name} icon={effects[kind].icon} {...effectMenu({ given, draft, set, kind })} />
                )),
                ...fields.filter((field) => !outside && !draft.then.some((effect) => 'own' in effect && effect.own === field.id)).map((field) => (
                  <MenuItem key={`own ${String(field.id)}`} onAction={() => { set({ then: [...draft.then, { own: field.id, value: null }] }) }}>Set {field.name}…</MenuItem>
                )),
                ...(live ? [
                  <MenuItem key="comment" onAction={() => { set({ then: [...draft.then, { comment: '' }] }) }}>Add a comment</MenuItem>,
                  <MenuItem key="tell" onAction={() => { set({ then: [...draft.then, { tell: '' }] }) }}>Notify me in Inbox</MenuItem>,
                ] : []),
                ...(live && !outside ? [
                  <MenuItem key="accept" onAction={() => { set({ then: [...draft.then, { accept: '' }] }) }}>Mark a requirement as met without proof</MenuItem>,
                  <MenuItem key="wake" onAction={() => { set({ then: [...draft.then, { wake: true }] }) }}>Unsnooze the issue</MenuItem>,
                ] : []),
                ...(live && !outside && !draft.then.some((effect) => 'trash' in effect) ? [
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
            if ('own' in one) {
              const field = fields.find((f) => f.id === one.own)
              if (!field) return <p key={i}>This field is unavailable. Remove the action or restore the field.</p>
              const { kind, name } = field
              const pick = (value: typeof one.value) => { replaceEffect(i, { own: one.own, value }) }
              const choices = field.choices.filter((c) => !c.retired)
              const props = { label: name, showLabel: true, none: 'Choose a value' }
              if (kind === 'yes_no') return <Picker key={i} {...props} choices={[{ id: 'true', name: 'Yes' }, { id: 'false', name: 'No' }]}
                value={one.value === null ? null : String(one.value)} onChange={(id) => { pick(id === 'true') }} />
              if (kind === 'some_of') return <Picker key={i} {...props} several choices={choices} value={Array.isArray(one.value) ? one.value : []}
                onChange={(ids) => { pick(ids.length ? [...ids].sort((a, b) => a - b) : null) }} />
              if (kind === 'one_of' || kind === 'person') return <Picker key={i} {...props} choices={choices} value={typeof one.value === 'number' ? one.value : null} onChange={pick} />
              const value = one.typed ?? (typeof one.value === 'number' || typeof one.value === 'string' ? asTyped(one.value) : '')
              return <Field key={i} label={name} value={value} error={one.wrong} isReadOnly={isSaving} placeholder={kind === 'date' ? 'YYYY-MM-DD' : undefined}
                onChange={(typed) => {
                  const result = kind === 'date' ? isDay(typed) ? { value: typed } : { wrong: 'Enter a date as YYYY-MM-DD.' } : read(kind, typed)
                  replaceEffect(i, { own: one.own, typed, ...('wrong' in result ? { wrong: result.wrong, value: null } : result) })
                }} />
            }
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
                <Button onPress={() => { set({ before: clash.rule.id }) }}>{live ? 'Move above this automation' : 'Move above this rule'}</Button>
              </div>
            )}
          </div>
          {live && whyNot && <p role="alert">{whyNot}</p>}
          {(!live || draft.then.length > 0) && <WouldHave tried={tried} live={live} preview={live && <Sentence rule={draft} known={known} />} />}
          {live && <MoreOptions count={2} about="Run limits" stays={options.minute === null || options.hour === null ? 'More options stays open while a run limit is off.' : undefined}>
            {(['minute', 'hour'] as const).map((key) => <div className="automation-actions" key={key}>
              <Field label={key === 'minute' ? 'Runs per minute' : 'Runs per issue per hour'} value={options[key] === null ? '' : String(options[key])}
                onChange={(value) => { if (/^\d*$/.test(value) && Number.isFinite(Number(value))) set({ options: { ...options, [key]: value === '' ? null : Number(value) } }) }} />
              <Button onPress={() => { set({ options: { ...options, [key]: options[key] === null ? defaults[key] : null } }) }}>{options[key] === null ? 'Use default limit' : 'No limit'}</Button>
              {options[key] === null && <span>No limit</span>}
              {!validLimit(options[key]) && <p role="alert">Enter a whole number from 1 to 4,294,967,295 or choose No limit.</p>}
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
            <IconButton icon="close" size={26} iconSize={13} label={`Remove ${kind}`} onPress={onAway} />
          </li>
        )
      })}
      {add.length > 0 && (
        <li data-key="add" tabIndex={-1} aria-label="Add another">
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
  return <Lead icon={its?.icon ?? conditionKind(by, given.known).icon} size={15} />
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
  const { name } = conditionKind(by, given.known)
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
          label={`${name} is or is not`}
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
  const choices = effectChoices(kind, given, isForOutside(draft.only_if))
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
function WouldHave({ tried, live, preview }: { tried: Tried | null; live?: boolean | undefined; preview: ReactNode }) {
  const [isAll, setAll] = useState(false)
  const count = tried?.changed.length ?? 0
  const shown = live && !isAll ? [] : isAll ? (tried?.changed ?? []) : (tried?.changed.slice(0, 3) ?? [])
  return (
    <section className="rule-tried" aria-labelledby="rule-tried">
      {live && <><p>“{preview}”</p><span className="unseen">What would this automation have done?</span>
        {tried?.problem && <p role="alert">{tried.problem}</p>}
        {!!tried?.unknown && <p>No result for {tried.unknown} {tried.unknown === 1 ? 'event' : 'events'}. History is incomplete.</p>}</>}
      <header>
        <div role="status">
          <h3 id="rule-tried">
            {live && <>Preview of the last 30 days. Run limits don’t apply. Nothing changed. </>}{live ? tried?.problem ? 'Couldn’t check history' : tried === null ? 'Checking history…' : `${String(count)} ${count === 1 ? 'match' : 'matches'} in ${String(tried.of)} ${tried.of === 1 ? 'event' : 'events'}` : tried === null ? 'Checking recent arrivals…' : tried.of === 0 ? 'No issues in Triage yet' : <>It would have changed <strong>{count === 0 ? 'none' : count} of the last {tried.of}</strong></>}
          </h3>
        </div>
        {count > (live ? 0 : 3) && <Button again look="text" aria-expanded={isAll} onPress={() => { setAll(!isAll) }}>{isAll ? live ? 'Hide matches' : 'Show 3' : count === 1 ? 'Show match' : `Show all ${String(count)}`}</Button>}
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

