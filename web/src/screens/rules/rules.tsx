import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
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
import { toast } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { useSending } from '../panes/sending.tsx'
import { useKept, useSaid } from '../team/kept.ts'
import { MoreOptions, TeamStep, type TeamStepProps } from '../team/step.tsx'
import type { RuleKnown } from './kinds.tsx'
import type { RuleDraft, RuleView, Tried } from './made-of.ts'
import { RuleForm } from './rule-form.tsx'
import { circleSaid, plainly, ruleSaid } from './words.ts'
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
      server's sentence if that says no. The draft says in its `from` what stood there when the
      change began, so that nothing is written over that came meanwhile. A rule that is saved is
      on. */
  onSave: (draft: RuleDraft) => Promise<unknown>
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
const emptyRule: RuleDraft = { id: null, name: '', only_if: [], then: [], before: null, from: null }
const draftOf = (rule: RuleView): RuleDraft => ({ id: rule.id, name: rule.name, only_if: rule.only_if, then: rule.then, before: null, from: rule })
/** The draft of a rule that was only opened, or of a new one. */
const begins = (from: RuleView | null) => (from ? draftOf(from) : emptyRule)
/** Whether two drafts of the same rule say the same. */
const isSame = (a: RuleDraft, b: RuleDraft) => JSON.stringify([a.name, a.only_if, a.then, a.before]) === JSON.stringify([b.name, b.only_if, b.then, b.before])
const GONE = 'a change of a rule that isn’t there any more'

/** The rules of a team for what comes into Triage. */
export function Rules(props: RulesProps) {
  const { team, tabs, rules: given, drafts, onDraft, onSave, onTurn, onMove, tried, onTry, off, known, types, areas } = props
  const { send, stateOf } = useSending()
  const [isOpen, setOpen] = useState(false)
  /** The rule whose dialog is open, and how it was then. The dialog still shows it while it
      fades away. */
  const [{ key, from }, setBegun] = useState<{ key: string; from: RuleView | null }>({ key: NEW, from: null })
  const [turned, setTurned] = useState<Readonly<Record<number, boolean>>>({})
  /** The order that somebody just gave them, until the server has it. */
  const [order, setOrder] = useState<readonly number[] | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const rules = order === null ? given : given.toSorted((a, b) => place(order, a.id) - place(order, b.id))
  const ruleOf = (its: string) => given.find(({ id }) => String(id) === its)
  const rule = ruleOf(key)
  const isGone = key !== NEW && rule === undefined
  const { said, setSaid } = useSaid(isOpen ? rule : undefined, 'The rule ', (id) => given.some((one) => one.id === id))
  const { [key]: begun } = drafts
  const draft = begun ?? begins(isOpen ? from : (rule ?? from))
  /** Which dialog is open when an answer comes. */
  const openNow = useRef<string | null>(null)
  useLayoutEffect(() => {
    openNow.current = isOpen ? key : null
    return () => {
      openNow.current = null
    }
  }, [isOpen, key])

  const kept = useKept({
    // `from` has all of it, for an Undo.
    drafts: Object.fromEntries(Object.entries(drafts).map(([its, one]) => [its, { from: JSON.stringify(one), text: `${one.name}\n${plainly(ruleSaid(one, known))}`.trim() }])),
    write: (its, _, was) => {
      if (drafts[its]) toast({ text: 'Your earlier words didn’t come back.', note: 'You began to change this rule again since, and that stays.', wrong: true })
      else onDraft(its, JSON.parse(was) as RuleDraft)
    },
    throwAway: (its) => {
      onDraft(its, null)
    },
    // The dialog says it by itself.
    gone: (its) => (its === NEW || ruleOf(its) || (isOpen && its === key) ? null : GONE),
  })

  const begin = (its: string) => {
    setBegun({ key: its, from: ruleOf(its) ?? null })
    setOpen(true)
  }
  const cancel = () => {
    setOpen(false)
    // A new one stays, and what is on its way does until the server has it.
    if (key !== NEW && begun && !stateOf(`save ${key}`).isSending) kept.drop(key)
  }
  const save = (its: string, what: RuleDraft) => {
    if (off !== undefined) return
    const now: RuleDraft = { ...what, name: what.name.trim(), only_if: what.only_if.filter(({ any }) => any.length > 0) }
    const wasOn = ruleOf(its)?.on ?? false
    // Until the server has it, also if nothing in it was changed.
    onDraft(its, what)
    send(`save ${its}`, async () => {
      try {
        await onSave(now)
      } catch (why) {
        // In a dialog that is closed nobody reads it.
        if (openNow.current !== its) {
          toast({ text: wasOn ? `Your change of “${now.name}” wasn’t saved.` : `“${now.name}” wasn’t turned on.`, note: why instanceof Error ? why.message : String(why), wrong: true, stays: true })
        }
        throw why
      }
    }, () => {
      onDraft(its, null)
      if (openNow.current === its) setOpen(false)
      setSaid(`The rule “${now.name}” is on.`)
    })
  }
  /** What there is to say of a draft in the list: nothing while it is on its way. */
  const begunOf = (its: string): Begun | undefined => {
    const { [its]: one } = drafts
    const { isSending, problem } = stateOf(`save ${its}`)
    return one && !isSending ? { problem, onAgain: () => { save(its, one) } } : undefined
  }
  const fresh = begunOf(NEW)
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
    <TeamStep team={team} tabs={tabs} name="Triage rules" width={820} said={said} kept={kept}>
      <p className="rules-intro">When something new comes into Triage, these rules look at it from top to bottom. If two of them want to set the same thing, the upper one wins.</p>
      <div ref={box} className="rules-box">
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
                    begun={begunOf(String(rule.id))}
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
        {fresh?.problem !== undefined && !isOpen && (
          <NotIn returnTo={() => box.current?.querySelector<HTMLElement>('.rules-add')}>
            <Refused what="Not turned on.">{fresh.problem}</Refused>
            <Button look="text" off={off} onPress={fresh.onAgain}>Try again</Button>
          </NotIn>
        )}
      </div>
      <Refused what="The order wasn’t changed.">{problem}</Refused>
      <p className="rules-foot">The history of an issue says which rule changed it, and you can undo that. What comes from somebody you don’t know always waits for you.</p>
      <MoreOptions count={1} about="How often an issue may be handed from team to team. You don’t need this.">
        <HandOns {...props} />
      </MoreOptions>
      <RuleForm
        {...{ known, team, types, areas, draft, rules, tried, onTry, off }}
        isOpen={isOpen}
        onChange={(now) => {
          const was = begun ? begun.from : from
          onDraft(key, isSame(now, begins(was)) ? null : { ...now, from: was })
        }}
        onClose={() => {
          setOpen(false)
        }}
        onCancel={cancel}
        returnTo={() => box.current?.querySelector<HTMLElement>(`[data-rule="${key}"] .rule-name`) ?? box.current?.querySelector<HTMLElement>('.rules-add')}
        gone={isGone && (
          begun
            ? <YouWereWriting {...kept} write={() => undefined} gone={(its) => (its === key ? GONE : null)} />
            : <p>Somebody took it away while you were looking at it. Nothing of yours was lost.</p>
        )}
        said={said}
        onSave={() => {
          save(key, draft)
        }}
        isSaving={stateOf(`save ${key}`).isSending}
        refused={stateOf(`save ${key}`).problem}
      />
    </TeamStep>
  )
}

/** Rules that came meanwhile stand at the end. */
const place = (order: readonly number[], id: number) => (order.includes(id) ? order.indexOf(id) : order.length)

/** A change that was begun and isn't saved. */
interface Begun {
  /** Why the server said no. */
  problem: string | undefined
  onAgain: () => void
}

/** Below what it belongs to: that something isn't saved, and what can be done. It goes with a
    press on that. */
function NotIn({ returnTo, children }: { returnTo: () => HTMLElement | null | undefined; children: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return <div ref={box} className="rules-new-refused">{children}</div>
}

function StillChanging({ begun: { problem, onAgain }, isOn, off, returnTo, onChange }: { begun: Begun; isOn: boolean; returnTo: () => HTMLElement | null | undefined } & Pick<RuleProps, 'off' | 'onChange'>) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div ref={box}>
      <p className="rule-begun">You were changing this. <Button look="text" off={off} onPress={onChange}>Go on changing it</Button></p>
      {problem !== undefined && (
        <div className="rule-begun">
          <Refused what={isOn ? 'Not saved.' : 'Not turned on.'}>{problem}</Refused>
          <Button look="text" off={off} onPress={onAgain}>Try again</Button>
        </div>
      )}
    </div>
  )
}

interface RuleProps extends Pick<RulesProps, 'known' | 'timesHref' | 'off'> {
  rule: RuleView
  isOn: boolean
  problem: string | undefined
  begun: Begun | undefined
  onTurn: (on: boolean) => void
  onChange: () => void
}

function Rule({ rule, known, timesHref, off, isOn, problem, begun, onTurn, onChange }: RuleProps) {
  const { name, times, switched_off: why } = rule
  const right = useRef<HTMLDivElement>(null)
  return (
    <>
      {off === undefined ? (
        <Pressed slot="drag" className="rule-grip"><Grip /></Pressed>
      ) : (
        <MayBeOff off={off} aria-label={`Move “${name}”`} className="rule-grip"><Grip /></MayBeOff>
      )}
      <div className="rule-words" data-rule={rule.id}>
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
        {begun && <StillChanging {...{ begun, off, onChange }} isOn={rule.on} returnTo={() => right.current?.querySelector<HTMLElement>('input')} />}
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
