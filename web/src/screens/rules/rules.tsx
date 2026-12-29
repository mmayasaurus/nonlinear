import { useRef, useState, type ReactNode } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { useDragAndDrop } from 'react-aria-components/useDragAndDrop'
import { Icon } from '../../icons/icon.tsx'
import { Grip, StatusMark } from '../../icons/marks.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { lettersAreShortcuts } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import { useSending } from '../panes/sending.tsx'
import { MoreOptions, TeamStep, type TeamStepProps } from '../team/step.tsx'
import type { RuleKnown } from './kinds.tsx'
import type { RuleDraft, RuleView, Tried } from './made-of.ts'
import { RuleForm } from './rule-form.tsx'
import { circleSaid, ruleSaid } from './words.ts'
import './rules.css'

export interface RulesProps extends RuleKnown, Pick<TeamStepProps, 'tabs'> {
  /** In their order. */
  rules: readonly RuleView[]
  /** Where the issues are that a rule has changed. */
  timesHref: (rule: RuleView) => string
  /** What is being made or changed, by the number of its rule, and `new` for a new one. It is kept
      outside of the screen, so it is still there after a look at something else. A filter that is
      on the screen can become a rule this way, too. */
  drafts: Readonly<Record<string, RuleDraft>>
  onDraft: (key: string, draft: RuleDraft | null) => void
  /** Each of these gives a promise. It is kept once the server has it, and breaks with the
      server's sentence if that says no. `seen`: the rule as it was when somebody began to change
      it, so that nothing is written over that came meanwhile. A rule that is saved is on. */
  onSave: (draft: RuleDraft, seen: RuleView | null) => Promise<unknown>
  onTurn: (rule: number, on: boolean) => Promise<unknown>
  /** Puts a rule right above another one, or with `null` at the end. */
  onMove: (rule: number, before: number | null) => Promise<unknown>
  /** What the draft that was asked about last would have done. `null` while it is counted. */
  tried: Tried | null
  onTry: (draft: RuleDraft) => void
  /** How many teams may hand an issue on to each other by their rules. */
  handOns: number
  onHandOns: (count: number) => Promise<unknown>
  /** Why nothing can be changed now. */
  off?: string | undefined
}

const NEW = 'new'
const emptyRule: RuleDraft = { id: null, name: '', only_if: [], then: [], before: null }
const draftOf = ({ id, name, only_if, then }: RuleView): RuleDraft => ({ id, name, only_if, then, before: null })

/** The rules of a team for what comes into Triage. */
export function Rules(props: RulesProps) {
  const { team, tabs, rules: given, drafts, onDraft, onSave, onTurn, onMove, tried, onTry, off, known, types, areas } = props
  const { send, stateOf } = useSending()
  /** The rule whose dialog is open. */
  const [open, setOpen] = useState<string | null>(null)
  /** What was open last: the dialog still shows it while it fades away. */
  const [last, setLast] = useState<string>(NEW)
  const [seen, setSeen] = useState<RuleView | null>(null)
  const [turned, setTurned] = useState<Readonly<Record<number, boolean>>>({})
  /** The order that somebody just gave them, until the server has it. */
  const [order, setOrder] = useState<readonly number[] | null>(null)
  const [said, setSaid] = useState('')
  const rules = order === null ? given : given.toSorted((a, b) => place(order, a.id) - place(order, b.id))
  const key = open ?? last
  const ruleOf = (its: string) => given.find(({ id }) => String(id) === its)
  const draft = drafts[key] ?? (ruleOf(key) ? draftOf(ruleOf(key) as RuleView) : emptyRule)

  const begin = (its: string) => {
    setSeen(ruleOf(its) ?? null)
    setOpen(its)
    setLast(its)
  }
  const save = () => {
    const now: RuleDraft = { ...draft, name: draft.name.trim(), only_if: draft.only_if.filter(({ any }) => any.length > 0) }
    send(`save ${key}`, async () => {
      await onSave(now, seen)
    }, () => {
      onDraft(key, null)
      setOpen((its) => (its === key ? null : its))
      setSaid(`The rule “${now.name}” is on.`)
    })
  }
  const turn = ({ id }: RuleView, on: boolean) => {
    if (off !== undefined) return
    setTurned((all) => ({ ...all, [id]: on }))
    send(`turn ${String(id)}`, async () => {
      await onTurn(id, on)
    }, undefined, true)
  }
  const move = (id: number, before: number | null) => {
    const others = rules.map((rule) => rule.id).filter((one) => one !== id)
    const at = before === null ? others.length : others.indexOf(before)
    const next = [...others.slice(0, at), id, ...others.slice(at)]
    setOrder(next)
    send('move', async () => {
      try {
        await onMove(id, before)
      } finally {
        // Unless it was moved once more meanwhile.
        setOrder((now) => (now === next ? null : now))
      }
    }, undefined, true)
  }
  const { dragAndDropHooks } = useDragAndDrop({
    // The hooks stay, or the list would forget where it is.
    isDisabled: off !== undefined,
    pointerDragSource: 'handle',
    getItems: (keys) => [...keys].map((id) => ({ 'nonlinear-rule': String(id) })),
    onReorder: ({ keys, target }) => {
      const [id] = keys
      if (id === undefined || off !== undefined) return
      const others = rules.filter((rule) => rule.id !== id)
      const at = others.findIndex((rule) => rule.id === target.key)
      const before = target.dropPosition === 'before' ? target.key : (others[at + 1]?.id ?? null)
      move(Number(id), before === null ? null : Number(before))
    },
  })
  const { problem } = stateOf('move')
  return (
    <TeamStep team={team} tabs={tabs} name="Triage rules" width={820}>
      <p className="unseen" role="status">{said}</p>
      <p className="rules-intro">When something new comes into Triage, these rules look at it from top to bottom. If two of them want to set the same thing, the upper one wins.</p>
      <div className="rules-box">
        {rules.length > 0 && (
          <GridList
            {...lettersAreShortcuts}
            dragAndDropHooks={dragAndDropHooks}
            aria-label="Triage rules"
            className="rules-list"
            keyboardNavigationBehavior="tab"
            items={rules}
            dependencies={[turned, off, known, stateOf, drafts]}
          >
            {(rule) => {
              const { isSending, problem: no } = stateOf(`turn ${String(rule.id)}`)
              return (
                <GridListItem textValue={rule.name} className="rule">
                  <Rule
                    {...props}
                    rule={rule}
                    isOn={isSending ? (turned[rule.id] ?? rule.on) : rule.on}
                    problem={no}
                    onTurn={(on) => {
                      turn(rule, on)
                    }}
                    onChange={() => {
                      begin(String(rule.id))
                    }}
                  />
                </GridListItem>
              )
            }}
          </GridList>
        )}
        <MayBeOff className="rules-add" off={off} onPress={() => { begin(NEW) }}>
          <Icon name="plus" size={16} />
          {drafts[NEW] ? <Words>{drafts[NEW].name.trim() === '' ? 'Go on with the new rule' : `Go on with “${drafts[NEW].name.trim()}”`}</Words> : 'Add a rule'}
        </MayBeOff>
      </div>
      <Refused what="The order wasn’t changed.">{problem}</Refused>
      <p className="rules-foot">The history of an issue says which rule changed it, and you can undo that. What comes from somebody you don’t know always waits for you.</p>
      <MoreOptions count={1} about="How often an issue may be handed from team to team. You don’t need this.">
        <HandOns {...props} />
      </MoreOptions>
      <RuleForm
        {...{ known, team, types, areas, draft, rules, tried, onTry, off }}
        isOpen={open !== null}
        onChange={(now) => {
          onDraft(key, now)
        }}
        onClose={() => {
          setOpen(null)
        }}
        onSave={save}
        isSaving={stateOf(`save ${key}`).isSending}
        refused={stateOf(`save ${key}`).problem}
      />
    </TeamStep>
  )
}

/** Rules that came meanwhile stand at the end. */
const place = (order: readonly number[], id: number) => (order.includes(id) ? order.indexOf(id) : order.length)

interface RuleProps extends Pick<RulesProps, 'known' | 'timesHref' | 'off'> {
  rule: RuleView
  isOn: boolean
  problem: string | undefined
  onTurn: (on: boolean) => void
  onChange: () => void
}

function Rule({ rule, known, timesHref, off, isOn, problem, onTurn, onChange }: RuleProps) {
  const { name, times, switched_off: why } = rule
  const right = useRef<HTMLDivElement>(null)
  return (
    <>
      {off === undefined ? (
        <Pressed slot="drag" className="rule-grip"><Grip /></Pressed>
      ) : (
        <MayBeOff off={off} aria-label={`Move “${name}”`} className="rule-grip"><Grip /></MayBeOff>
      )}
      <div className="rule-words">
        <h3>
          <MayBeOff off={off} className="rule-name" aria-description="Press to change it" onPress={onChange}><Words>{name}</Words></MayBeOff>
        </h3>
        <p>
          {ruleSaid(rule, known).map(({ text, isChosen }, i) => (isChosen ? <strong key={i}><Words>{text}</Words></strong> : text))}
        </p>
        {!isOn && why && (
          <WhyItIsOff why={why} returnTo={() => right.current?.querySelector<HTMLElement>('input')}>
            <Button off={off} onPress={onChange}>Change it…</Button>
            <Button off={off} onPress={() => { onTurn(true) }}>Turn it on again</Button>
          </WhyItIsOff>
        )}
        <Refused what="Not changed.">{problem}</Refused>
      </div>
      <div ref={right} className="rule-right">
        {times > 0 && <TextLink href={timesHref(rule)}>{times === 1 ? 'Once' : `${String(times)} times`}</TextLink>}
        <Switch label={name} off={off} isSelected={isOn} onChange={onTurn}>{''}</Switch>
      </div>
    </>
  )
}

/** Nonlinear switched it off by itself: when, why, and what can be done. */
function WhyItIsOff({ why: { at, why }, returnTo, children }: { why: NonNullable<RuleView['switched_off']>; returnTo: () => HTMLElement | null | undefined; children: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  const day = useClock((now) => when(at, now, 'on'))
  const isCircle = 'circle' in why
  return (
    <div ref={box} className="rule-why-off" role="status">
      <p>
        <StatusMark kind="stuck" size={18} silent />
        <strong>{`Turned off ${day === 'today' || day === 'yesterday' ? day : `on ${day}`}${isCircle ? ', because it went in a circle' : ''}`}</strong>
      </p>
      <p><Words>{isCircle ? circleSaid(why.circle) : why.said}</Words></p>
      <div>{children}</div>
    </div>
  )
}

function HandOns({ handOns, onHandOns, off }: Pick<RulesProps, 'handOns' | 'onHandOns' | 'off'>) {
  const { send, stateOf } = useSending()
  const [typed, setTyped] = useState<string | null>(null)
  const count = Number(typed)
  const isOdd = typed !== null && !(Number.isSafeInteger(count) && count >= 1)
  const save = () => {
    if (typed === null || isOdd || off !== undefined) return
    if (count === handOns) {
      setTyped(null)
      return
    }
    send('hand-ons', async () => {
      await onHandOns(count)
    }, () => {
      setTyped((now) => (now === typed ? null : now))
    }, true)
  }
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === 'Enter') save()
      }}
      onBlur={save}
    >
      <Field
        label="How many teams may hand it on"
        look="medium"
        width={260}
        inputMode="numeric"
        off={off}
        value={typed ?? String(handOns)}
        onChange={setTyped}
        error={isOdd && 'Write a whole number, 1 or more.'}
        hint="At first 3. With more, a mistake that goes round in circles stops later."
      />
      <Refused what="Not changed." isKept>{stateOf('hand-ons').problem}</Refused>
    </div>
  )
}
