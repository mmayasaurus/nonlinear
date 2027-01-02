import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Icon } from '../../icons/icon.tsx'
import { Grip, StatusMark } from '../../icons/marks.tsx'
import { Ago, useClock, when, When } from '../../parts/ago.tsx'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { useDragList } from '../../parts/drag.ts'
import { Field } from '../../parts/field.tsx'
import type { TrashItem } from '../../wire/TrashItem.ts'
import type { Draft } from '../../parts/drafts.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Switch } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { useSendingTold } from '../panes/sending.tsx'
import type { FromStore } from '../panes/store.ts'
import { useKept, useSaid } from '../team/kept.ts'
import { addressOf } from '../shell/screen.ts'
import { MoreOptions, TeamStep, type TeamStepProps } from '../team/step.tsx'
import { NotYet, useWritten, type StepWriting } from '../team/written.tsx'
import { madeIdOf, madeRuleId, markMadeMoved, noteMadeRule, saveHandOnsInTurn, saveInTurn } from './in-turn.ts'
import { cleaned, draftOf, isSame, NEW, read, textOf, textOfDraft, wordsOf } from './draft.ts'
import { Sentence, triggerOf, triggers, type Trigger, type RuleKnown } from './kinds.tsx'
import { defaults, type RuleDraft, type RuleView, type RuleWords, type Tried } from './made-of.ts'
import { RuleForm } from './rule-form.tsx'
import { sentence, circleSaid, plainly, ruleSaid } from './words.ts'
import './rules.css'

/** In the store all drafts of the rules of a team are about `rules-1`, with its number: one for each
    rule by its number, `new` for a new one, and `hand on`. A filter that is on the screen can
    become a rule by a draft called `new`, too: `textOfDraft` writes it. */
export interface RulesProps extends RuleKnown, Pick<TeamStepProps, 'tabs'>, Pick<FromStore, 'useDrafts' | 'write'> {
  live?: {
    resumeNew?: boolean
    editFirst?: RuleView | undefined
    historyState?: string | undefined
    returnFrom?: number | undefined
    endTrial: () => void
    runs: readonly import('../../wire/AutomationRun.ts').AutomationRun[]
    scheduleDrafts?: Readonly<Record<string, Draft>>
    onSchedule: (id: number) => void
    kind: Trigger | 'all'
    filter: (kind: Trigger | 'all') => void
    schedule: ReactNode
    onRuns: (id: number) => void
    trash: readonly TrashItem[] | undefined
    restore: (item: TrashItem) => Promise<unknown>
    onTrash: (id: number) => Promise<unknown>
    extra?: ReactNode
  }
  /** In their order. */
  rules: readonly RuleView[]
  /** Where the issues are that a rule has changed. */
  timesHref?: (rule: RuleView) => string
  /** Each of these gives a promise. It is kept once the server has it, and breaks with the
      server's sentence if that says no. The draft says in its `from` what stood there when the
      change began, so that nothing is written over that came meanwhile. A rule that is saved is
      on. It gives the number of the rule. */
  onSave: (draft: RuleDraft) => Promise<number>
  onTurn: (rule: number, on: boolean) => Promise<unknown>
  /** Puts a rule right above another one, or with `null` at the end. */
  onMove: (rule: number, before: number | null) => Promise<unknown>
  /** What the draft that was asked about last would have done. `null` while it is counted. */
  tried: Tried | null
  onTry: (draft: RuleDraft) => void
  /** How many teams may hand an issue on to each other by their rules. */
  handOns?: number
  onHandOns?: (count: number, from: number) => Promise<unknown>
  /** Why nothing can be changed now. */
  off?: string | undefined
}

const kinds = (Object.keys(triggers) as Trigger[]).map((id) => ({
  id, icon: triggers[id].icon, name: id === 'clock' ? 'On a schedule' : id === 'becomes' ? 'Status changes' : triggers[id].name,
}))
const suggestions = [
  ['sent_back', 'An issue was sent back for the second time'],
  ['got_stuck', 'An issue got stuck'],
  ['parts_ended', 'The last sub-issue closed'],
] as const

const HAND_ON = 'hand on'
/** A second change of the same rule: another window wrote it at the same time, or it came back
    while there was one already. */
const OTHER = 'other '
/** A free name for one. */
function another(name: string, isTaken: (its: string) => boolean): string {
  let next = 1
  while (isTaken(`${OTHER}${name} ${String(next)}`)) next++
  return `${OTHER}${name} ${String(next)}`
}
const emptyRule: RuleDraft = { id: null, name: '', only_if: [], then: [], before: null, from: null }
// Status names can change without changing the action. Only the ID is saved.
export function sameAutomation(from: RuleWords, rule: RuleView) {
  const version = (words: RuleWords) => textOf({ ...words, before: null, then: words.then.map((effect) =>
    'leave_triage' in effect && effect.leave_triage.id !== undefined ? { leave_triage: { ...effect.leave_triage, to: '' } } : effect) })
  return version(from) === version(wordsOf(rule))
}

/** What is begun of the rules of this team. */
function useBegun({ team, rules, useDrafts, write }: RulesProps) {
  const about = `rules-${String(team.id)}`
  const writing: StepWriting = {
    ...useDrafts(about),
    writeOver: (name, text, was) => {
      write(about, name, text, was)
    },
  }
  const { drafts, writeOver, throwAway } = writing
  // A new rule that was written on while it was saved belongs to the rule ID that its save returned.
  const { [NEW]: fresh } = drafts
  const madeId = madeRuleId(about, fresh, rules, drafts)
  const joined = Object.keys(drafts).find((name) => read(drafts[name]?.text ?? '').others.length > 0)
  useEffect(() => {
    if (madeId === undefined || !fresh) return
    writeOver(String(madeId), fresh.text, fresh.from)
    throwAway(NEW)
    markMadeMoved(about, fresh.from)
  })
  useEffect(() => {
    const its = joined === undefined ? undefined : drafts[joined]
    if (joined === undefined || !its) return
    const { words, others } = read(its.text)
    const taken = new Set(Object.keys(drafts))
    for (const text of others) {
      const name = another(joined, (one) => taken.has(one))
      taken.add(name)
      writeOver(name, text, its.from)
    }
    if (words) writeOver(joined, textOf(words), its.from)
  })
  return {
    about,
    writing,
    /** The number of the rule that the new one became. */
    madeId,
    /** The name of the draft of a rule, and what is in it. */
    begunOf: (key: string) => {
      const name = madeId !== undefined && key === String(madeId) ? NEW : key
      const { [name]: one } = drafts
      const words = one && read(one.text).words
      if (!one || !words) return undefined
      const from = one.from === '' ? undefined : read(one.from).words
      return { name, text: one.text, draft: draftOf(key, { words, from }), isChanged: !isSame(words, from ?? { ...emptyRule, on: true }) || (words.before !== null && words.before !== from?.before) }
    },
  }
}

/** The rules of a team for what comes into Triage. */
export function Rules(props: RulesProps) {
  const { live, team, tabs, rules: given, onSave, onTurn, onMove, tried, onTry, off, known, types, areas } = props
  const { send, stateOf } = useSendingTold()
  const { about, writing, madeId, begunOf } = useBegun(props)
  const [isOpen, setOpen] = useState(!!live?.editFirst || !!live?.resumeNew)
  /** The rule whose dialog is open, and how it was then. The dialog still shows it while it
      fades away. */
  const [{ key, from }, setBegun] = useState<{ key: string; from: RuleView | null }>({ key: live?.editFirst ? String(live.editFirst.id) : NEW, from: live?.editFirst ?? null })
  const [turned, setTurned] = useState<Readonly<Record<number, boolean>>>({})
  /** The order that somebody just gave them, until the server has it. */
  const [order, setOrder] = useState<readonly number[] | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const add = useRef<HTMLButtonElement>(null)
  const [returnFrom] = useState(live?.returnFrom)
  // The list draws its lines only in the next picture. And if it gets the focus from outside, its
  // first line takes it, unless another line has it already.
  useEffect(() => {
    if (returnFrom === undefined) return
    const picture = requestAnimationFrame(() => {
      const line = box.current?.querySelector<HTMLElement>(`[data-rule="${String(returnFrom)}"]`)
      const row = line?.closest<HTMLElement>('[role="row"]')
      row?.focus()
      ;(line?.querySelector<HTMLElement>('[data-runs]') ?? row ?? add.current)?.focus()
    })
    return () => { cancelAnimationFrame(picture) }
  }, [returnFrom])
  const rules = order === null ? given : given.toSorted((a, b) => place(order, a.id) - place(order, b.id))
  const visible = live && live.kind !== 'all' ? rules.filter((rule) => triggerOf(rule.options?.when) === live.kind) : rules
  const named = visible.map(({ id }) => String(id)).join('\n')
  const shownLines = useMemo(() => [{ id: 'rules', keys: named === '' ? [] : named.split('\n') }], [named])
  /** Rules moved in this window, until `useLines` has seen the new order. */
  const ownMove = useRef(new Set<string>())
  const ownSave = useRef(new Set<string>())
  useLines({ around: box, shown: shownLines, isOwn: (its) => ownMove.current.has(its) || ownSave.current.has(its) })
  useLayoutEffect(() => {
    ownMove.current.clear()
  })
  useLayoutEffect(() => {
    ownSave.current.clear()
  }, [named])
  const ruleOf = (its: string) => given.find(({ id }) => String(id) === its)
  const rule = ruleOf(key)
  const isGone = key !== NEW && rule === undefined
  const subject = live ? 'The automation' : 'The rule'
  const gone = live ? 'edits to an automation that’s no longer available' : 'edits to a rule that’s no longer available'
  const { said, setSaid } = useSaid(isOpen ? rule : undefined, `${subject} `, (id) => given.some((one) => one.id === id))
  const begun = begunOf(key)
  const shown = isOpen ? from : (rule ?? from)
  const draft = begun?.draft ?? (shown ? draftOf(key, { words: wordsOf(shown), from: wordsOf(shown) }) : emptyRule)
  const hasConflict = !!(isOpen && live && rule && draft.from && !sameAutomation(draft.from, rule))
  if (isOpen && key === NEW && madeId !== undefined) setBegun({ key: String(madeId), from: ruleOf(String(madeId)) ?? null })
  /** The draft that the open dialog had. If it goes, the server has just that. */
  const [had, setHad] = useState<RuleDraft | null>(null)
  const has = isOpen ? (begun?.draft ?? null) : null
  if (has?.id !== had?.id || (has === null) !== (had === null) || has?.name !== had?.name) {
    setHad(has)
    if (isOpen && !has && had && !isGone) {
      setOpen(false)
      setSaid(`${subject} “${had.name.trim()}” is on.`)
    }
  }
  /** Which dialog is open (and still showing the form) when an answer comes. */
  const openNow = useRef<string | null>(null)
  useLayoutEffect(() => {
    openNow.current = isOpen && !isGone ? key : null
    return () => {
      openNow.current = null
    }
  }, [isOpen, key, isGone])

  const isOfRule = (name: string) => name === NEW || /^\d+$/.test(name) || name.startsWith(OTHER)
  const kept = useKept({
    heading: live ? 'Unsent automation draft' : undefined,
    // `from` has all of it, for an Undo.
    drafts: Object.fromEntries(Object.entries(writing.drafts).flatMap(([name, one]) => {
      if (name === HAND_ON) return [[name, { from: JSON.stringify(one), text: one.text }]]
      if (!isOfRule(name)) return []
      const { words } = read(one.text)
      return words ? [[name, { from: JSON.stringify(one), text: `${words.name}\n${live ? sentence(words, known) : plainly(ruleSaid(words, known))}`.trim() }]] : []
    })),
    write: (name, _, was) => {
      if (writing.drafts[name]) {
        toast({
          text: 'Couldn’t restore your earlier draft.',
          note: 'Your newer edit to this limit is still here.',
          wrong: true,
        })
      } else {
        const one = JSON.parse(was) as Draft
        writing.writeOver(name, one.text, one.from)
      }
    },
    throwAway: writing.throwAway,
    // Each change of a rule comes back whole, so two of them can't stand in one place.
    placeAgain: (name, taken) => {
      const isTaken = (one: string) => taken.includes(one) || writing.drafts[one] !== undefined
      return name === HAND_ON || !isTaken(name) ? name : another(name, isTaken)
    },
    // The dialog says it by itself.
    gone: (name) => (name.startsWith(OTHER) ? (live ? 'Saved automation edits' : 'Saved rule edits') : name === NEW || name === HAND_ON || ruleOf(name) || (isOpen && name === key) ? null : gone),
  })

  const begin = (its: string) => {
    setBegun({ key: its, from: ruleOf(its) ?? null })
    setOpen(true)
  }
  const isSaving = stateOf(`save ${key}`).isSending
  /** By Esc. What says the same as the rule is no change. */
  const close = () => {
    setOpen(false)
    if (begun && !begun.isChanged && !isSaving) writing.throwAway(begun.name)
  }
  const cancel = () => {
    // A new one stays, and what is on its way does until the server has it.
    if (key === NEW || !begun?.isChanged || isSaving) {
      close()
      return
    }
    setOpen(false)
    kept.drop(begun.name)
  }
  const save = (its: string, what: RuleDraft, name = its, text = textOfDraft(what)) => {
    if (off !== undefined) return
    const now = cleaned(what)
    const madeIdNow = name === NEW ? madeIdOf(about, writing.drafts[NEW]) : undefined
    const turnKey = madeIdNow === undefined ? its : String(madeIdNow)
    const toSave = madeIdNow === undefined ? now : { ...now, id: madeIdNow }
    let saved: number | undefined
    const at = toSave.id === null ? -1 : rules.findIndex((one) => one.id === toSave.id)
    const moves = toSave.id !== null && toSave.before !== null && rules[at + 1]?.id !== toSave.before
    if (moves && toSave.id !== null) ownSave.current.add(String(toSave.id))
    // Until the server has it, also if nothing in it was changed.
    writing.writeOver(name, text, what.from ? textOf(what.from) : '')
    send(`save ${its}`, {
      no: ruleOf(its)?.on ? `Your changes to “${now.name}” weren’t saved.` : `“${now.name}” wasn’t turned on.`,
      // In a dialog that is closed nobody reads it.
      isSeen: () => openNow.current === its,
    }, async () => {
      try {
        saved = await saveInTurn(about, turnKey, toSave, onSave)
      } catch (why) {
        if (moves && toSave.id !== null) ownSave.current.delete(String(toSave.id))
        throw why
      }
    }, () => {
      setSaid(`${subject} “${now.name}” is on.`)
      if (name === NEW && saved !== undefined) {
        // A new rule that was written on is a change of that rule by now.
        if (noteMadeRule(about, text, saved)) writing.putAway(name, text)
        writing.putAway(String(saved), text)
      } else {
        writing.putAway(name, text)
      }
    })
  }
  /** What there is to say of a draft in the list: nothing while it is on its way. */
  const lineOf = (its: string): Begun | undefined => {
    const one = begunOf(its)
    const { isSending, problem } = stateOf(`save ${its}`)
    if (!one || isSending || (!one.isChanged && problem === undefined)) return undefined
    return { problem, isChanged: one.isChanged }
  }
  const again = (its: string) => {
    const one = begunOf(its)
    const latest = ruleOf(its)
    if (live && latest && one?.draft.from && !sameAutomation(one.draft.from, latest)) begin(its)
    else if (one) save(its, one.draft, one.name, one.text)
  }
  const fresh = begunOf(NEW)
  const freshLine = lineOf(NEW)
  const turn = ({ id, name }: RuleView, on: boolean) => {
    if (off !== undefined) return
    setTurned((all) => ({ ...all, [id]: on }))
    send(`turn ${String(id)}`, {
      no: `“${name}” wasn’t turned ${on ? 'on' : 'off'}.`,
      isSeen: () => dragNow.current.rules.some((one) => one.id === id),
    }, () => onTurn(id, on), undefined, true)
  }
  const move = (id: number, before: number | null) => {
    const others = rules.map((rule) => rule.id).filter((one) => one !== id)
    const at = before === null ? others.length : others.indexOf(before)
    const next = [...others.slice(0, at), id, ...others.slice(at)]
    ownMove.current.add(String(id))
    setOrder(next)
    send('move', { no: `“${ruleOf(String(id))?.name ?? ''}” wasn’t moved.`, isOfItsOwn: true }, async () => {
      try {
        await onMove(id, before)
      } finally {
        // Unless it was moved once more meanwhile.
        setOrder((now) => (now === next ? null : now))
      }
    }, undefined, true)
  }
  /** The rule currently held by a drag, with its name and neighbors right before it might vanish. */
  const held = useRef<{ id: number; name: string; next: readonly number[] } | null>(null)
  /** Latest list and connection state for a drag that ends during unmount cleanup. */
  const dragNow = useRef({ rules: visible, off })
  /** A keyboard move that ended because the held rule went away (or dragging was turned off). */
  const [stopped, setStopped] = useState<{ id: number; name: string; next: readonly number[] } | null>(null)
  useLayoutEffect(() => {
    dragNow.current = { rules: visible, off }
    const current = held.current && visible.find((one) => one.id === held.current?.id)
    if (current) held.current = { id: current.id, name: current.name, next: neighborsOf(visible, current.id) }
  })
  useEffect(() => {
    if (!stopped) return
    const { rules: current } = dragNow.current
    const still = current.some((one) => one.id === stopped.id)
    const targetId = still ? stopped.id : (stopped.next.find((id) => current.some((one) => one.id === id)) ?? current[0]?.id)
    const row = targetId === undefined ? null : box.current?.querySelector<HTMLElement>(`[data-rule="${String(targetId)}"]`)?.closest<HTMLElement>('[role="row"]')
    ;(row ?? add.current ?? box.current?.querySelector<HTMLElement>('.rules-add'))?.focus()
  }, [stopped])
  const { dragAndDropHooks } = useDragList({
    // The hooks stay, or the list would forget where it is.
    isDisabled: off !== undefined,
    pointerDragSource: 'handle',
    getItems: (keys) => [...keys].map((id) => ({ 'nonlinear-rule': String(id) })),
    onDragStart: ({ keys }) => {
      const [id] = keys
      const one = id === undefined ? undefined : rules.find((rule) => rule.id === Number(id))
      if (!one) return
      setSaid('')
      held.current = { id: one.id, name: one.name, next: neighborsOf(visible, one.id) }
    },
    onReorder: ({ keys, target }) => {
      const [id] = keys
      if (id === undefined || off !== undefined) return
      const others = rules.filter((rule) => rule.id !== id)
      const at = others.findIndex((rule) => rule.id === target.key)
      const before = target.dropPosition === 'before' ? target.key : (others[at + 1]?.id ?? null)
      move(Number(id), before === null ? null : Number(before))
    },
    onDragEnd: (_event, wasCutShort) => {
      const was = held.current
      held.current = null
      if (!was || !wasCutShort) return
      const { rules: current, off: whyOff } = dragNow.current
      const still = current.some((one) => one.id === was.id)
      if (!still) setSaid(`${subject} “${was.name}” is no longer available. Nothing moved.`)
      else if (whyOff !== undefined) setSaid(`${whyOff}, so nothing was moved.`)
      setStopped(was)
    },
  })
  const { problem } = stateOf('move')
  const newButton = live && <Button compactIcon ref={add} look="primary" off={off} icon="plus" onPress={() => { begin(NEW) }}>
    {fresh?.isChanged ? 'Resume editing automation' : 'New automation'}
  </Button>
  return (
    <TeamStep team={team} tabs={tabs} page={live ? 'automations' : undefined} name={live ? 'Automations' : 'Triage rules'} width={live ? 860 : 820} said={said} kept={kept}>
      {live ? <>
        {live.extra}
        {rules.length === 0 && !fresh ? <WhileHere returnTo={() => add.current}>
          <div className="automation-empty">
            <div className="automation-symbol"><Icon name="filter" color="acc" size={22} /></div>
            <h2>No automations yet</h2>
            <p>Preview a suggestion before you use it. Nothing runs until you switch it on.</p>
            <header><h3>Suggested automations</h3><span>All off</span></header>
            <div className="rules-box">
              {suggestions.map(([when, name]) => {
                const idea = { ...emptyRule, name, options: { ...defaults, when }, then: [{ tell: name }] }
                return <div key={when} className="automation-idea">
                  <Icon name={triggers[when].icon} size={16} color="mut" />
                  <div><Sentence rule={idea} known={known} /><p>Inbox message · “{name}”</p></div>
                  <Button look="quiet" size="small" onPress={() => {
                    writing.writeOver(NEW, textOfDraft(idea), '')
                    begin(NEW)
                  }}>Test on the last 30 days</Button>
                  <Switch label={name} isSelected={false} off={off} onChange={() => { save(NEW, idea) }}>{''}</Switch>
                </div>
              })}
            </div>
          </div>
        </WhileHere> : <p className="rules-intro">Automations run from top to bottom. The first to set a field wins, except that several can add labels.</p>}
        <div className="automation-actions automation-tools" data-empty={!rules.length || undefined}>
          {rules.length > 0 && <Picker<Trigger | 'all'> label="Filter by kind" none="All kinds" caret
            choices={[{ id: 'all', name: 'All kinds' }, ...kinds]} value={live.kind} onChange={live.filter} />}
          {(live.scheduleDrafts?.new || fresh) && live.schedule}
          {newButton}
        </div>
        {rules.length > 0 && !visible.length && <p role="status">No automations of this kind.</p>}
      </> : <p className="rules-intro">Rules run from top to bottom on new arrivals in Triage. If two rules set the same field, the first one wins.</p>}
      <div ref={box} className={live && !visible.length ? undefined : live ? 'rules-box automation-list' : 'rules-box'}>
        {visible.length > 0 && (
          <WhileHere returnTo={() => add.current ?? box.current?.querySelector<HTMLElement>('.rules-add')}>
          <GridList
            {...lettersAreShortcuts}
            dragAndDropHooks={dragAndDropHooks}
            aria-label={live ? 'Automations' : 'Triage rules'}
            className="rules-list"
            keyboardNavigationBehavior="tab"
            items={visible}
            dependencies={[turned, off, known, stateOf, writing.drafts, live]}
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
                    begun={live?.scheduleDrafts?.[String(rule.id)] ? { isChanged: true, problem: undefined } : lineOf(String(rule.id))}
                    onAgain={() => {
                      again(String(rule.id))
                    }}
                    onTurn={(on) => {
                      turn(rule, on)
                    }}
                    onChange={() => {
                      if (live && typeof rule.options?.when === 'object' && 'clock' in rule.options.when) live.onSchedule(rule.id)
                      else begin(String(rule.id))
                    }}
                  />
                </GridListItem>
              )
            }}
          </GridList>
          </WhileHere>
        )}
        {!live && <MayBeOff className="rules-add" off={off} onPress={() => { begin(NEW) }}>
          <Icon name="plus" size={16} />
          {fresh?.isChanged && !stateOf(`save ${NEW}`).isSending ? <Words>{fresh.draft.name.trim() === '' ? 'Resume new rule' : `Resume editing “${fresh.draft.name.trim()}”`}</Words> : 'Add triage rule'}
        </MayBeOff>}
        {freshLine?.problem !== undefined && !isOpen && (
          <NotIn returnTo={() => add.current ?? box.current?.querySelector<HTMLElement>('.rules-add')}>
            <Refused what="Not turned on.">{freshLine.problem}</Refused>
            <Button look="text" off={off} onPress={() => { again(NEW) }}>Try again</Button>
          </NotIn>
        )}
      </div>
      <Refused what="The order wasn’t changed.">{problem}</Refused>
      {live ? <p className="rules-foot">Issue history shows which automations ran. Automations can’t move outside reports out of Triage. To change run limits, edit the automation and open More options.</p> : <>
      <p className="rules-foot">Issue history shows which rule made a change and lets you undo it. Submissions from people you don’t know always need your approval.</p>
      <MoreOptions count={1} about="Limit how often rules can move an issue between teams. This setting is optional." isBegun={writing.drafts[HAND_ON] !== undefined}>
        {props.onHandOns && <HandOns {...props} handOns={props.handOns ?? 0} onHandOns={props.onHandOns} about={about} writing={writing} onDrop={() => { kept.drop(HAND_ON) }} />}
      </MoreOptions></>}
      <RuleForm
        live={!!live}
        schedule={live?.schedule}
        endTrial={live?.endTrial}
        hasConflict={hasConflict}
        {...{ known, team, types, areas, rows: props.rows, draft, rules, tried, onTry, off }}
        isOpen={isOpen}
        onChange={(now) => {
          const original = draft.from ?? (from && wordsOf(from))
          writing.writeOver(begun?.name ?? key, textOfDraft(now), original ? textOf(original) : '')
        }}
        onClose={close}
        onCancel={cancel}
        returnTo={() => box.current?.querySelector<HTMLElement>(`[data-rule="${key}"] .rule-name`) ?? add.current ?? box.current?.querySelector<HTMLElement>('.rules-add')}
        gone={isGone && (
          begun
            ? <YouWereWriting {...kept} write={() => undefined} gone={(name) => (name === key ? gone : null)} />
            : <p>{live ? 'This automation is in Trash or was removed.' : 'This rule was removed while you were viewing it. Your changes are safe.'}</p>
        )}
        said={said}
        onSave={() => {
          save(key, hasConflict ? { ...draft, from: wordsOf(rule) } : draft, begun?.name, begun?.text)
        }}
        isSaving={isSaving}
        refused={stateOf(`save ${key}`).problem}
      />
    </TeamStep>
  )
}

/** Rules that came meanwhile stand at the end. */
const place = (order: readonly number[], id: number) => (order.includes(id) ? order.indexOf(id) : order.length)

/** Which rules come after this one if it goes: those below it, then those above it. */
function neighborsOf(rules: readonly RuleView[], id: number): number[] {
  const ids = rules.map((one) => one.id)
  const i = ids.indexOf(id)
  return i < 0 ? [] : [...ids.slice(i + 1), ...ids.slice(0, i).reverse()]
}

/** A change that was begun and isn't saved. */
interface Begun {
  isChanged: boolean
  /** Why the server said no. */
  problem: string | undefined
}

/** Below what it belongs to: that something isn't saved, and what can be done. It goes with a
    press on that. */
function NotIn({ returnTo, children }: { returnTo: () => HTMLElement | null | undefined; children: ReactNode }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return <div ref={box} className="rules-new-refused">{children}</div>
}

function StillChanging({ begun: { problem, isChanged }, isOn, off, returnTo, onChange, onAgain }: { begun: Begun; isOn: boolean; returnTo: () => HTMLElement | null | undefined } & Pick<RuleProps, 'off' | 'onChange' | 'onAgain'>) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div ref={box}>
      {isChanged && <p className="rule-begun">You have unsaved edits. <Button look="text" off={off} onPress={onChange}>Resume editing</Button></p>}
      {problem !== undefined && (
        <div className="rule-begun">
          <Refused what={isOn ? 'Not saved.' : 'Not turned on.'}>{problem}</Refused>
          <Button look="text" off={off} onPress={onAgain}>Try again</Button>
        </div>
      )}
    </div>
  )
}

interface RuleProps extends Pick<RulesProps, 'known' | 'timesHref' | 'off' | 'live'> {
  rule: RuleView
  isOn: boolean
  problem: string | undefined
  begun: Begun | undefined
  /** Sends that change once more. */
  onAgain: () => void
  onTurn: (on: boolean) => void
  onChange: () => void
}

function Rule({ live, rule, known, timesHref, off, isOn, problem, begun, onAgain, onTurn, onChange }: RuleProps) {
  const { name, times, switched_off: why } = rule
  const last = live?.runs.find((run) => run.automation === rule.id)
  const { send, stateOf } = useSendingTold()
  const trigger = rule.options?.when
  const missing = why && live?.trash?.find(({ kind, id }) => {
    if (kind === 'template' && typeof trigger === 'object' && 'clock' in trigger) return String(trigger.clock.template) === id
    return rule.then.some((effect) => {
      if (!('set' in effect)) return false
      const { field, to } = effect.set
      if (field === 'project' && kind === 'project') return to === Number(id)
      return field === 'labels' && kind === 'label' && to && typeof to === 'object' && 'add' in to && Array.isArray(to.add) && to.add.includes(Number(id))
    })
  })
  const trash = live && <Button look="text" isPending={stateOf('trash').isSending} off={off} onPress={() => {
    send('trash', { no: 'Couldn’t move the automation to Trash.' }, () => live.onTrash(rule.id))
  }}>Move to Trash</Button>
  const kind = triggerOf(trigger)
  const grip = live ? <>
    {why ? <StatusMark kind="stuck" size={16} silent /> : <Icon name={triggers[kind].icon} size={16} color={kind === 'clock' && isOn ? 'acc' : 'mut'} />}
    <Grip />
  </> : <Grip />
  const right = useRef<HTMLDivElement>(null)
  return (
    <>
      {off === undefined ? (
        <Pressed slot="drag" className="rule-grip">{grip}</Pressed>
      ) : (
        <MayBeOff off={off} aria-label={`Move “${name}”`} className="rule-grip">{grip}</MayBeOff>
      )}
      <div className="rule-words" data-rule={rule.id} data-off={!isOn && !why || undefined}>
        {live ? <>
          <MayBeOff className="rule-name" data-runs onPress={kind === 'clock' ? onChange : () => { live.onRuns(rule.id) }}>
            <span className="unseen">{kind === 'clock' ? 'Edit automation' : 'View runs for'} <Words>{name}</Words>. </span>
            <Sentence rule={rule} known={known} />
            {(!why || isOn) && <span className="automation-meta">
              <Words>{name}</Words> · {live.historyState ?? (last ? <>
                {last.failed ? 'Couldn’t run' : 'Last ran'} <Ago at={last.at} />{times > 0 && <> · {times} in 30 days</>}
              </> : 'No runs in 30 days')}
              {isOn && rule.nextAt != null && <> · Next <When at={rule.nextAt} form="line" /></>}
              {!isOn && ' · Off'}
            </span>}
          </MayBeOff>
          <Refused what="Couldn’t update the automation.">{stateOf('trash').problem}</Refused>
        </> : <><h3>
          <MayBeOff off={off} className="rule-name" aria-description="Edit rule" onPress={onChange}><Words>{name}</Words></MayBeOff>
        </h3>
        <p>
          {ruleSaid(rule, known).map(({ text, isChosen }, i) => (isChosen ? <strong key={i}><Words>{text}</Words></strong> : text))}
        </p></>}
        {!isOn && why && (
          <WhyItIsOff why={why} returnTo={() => right.current?.querySelector<HTMLElement>('input')}>
            {live && missing && <p>“<Words>{missing.title}</Words>” is in Trash.</p>}
            {live && last?.failed && last.issue && last.title !== null && <p>The automation left <TextLink href={addressOf('/issue/:issue', { issue: last.issue })}>{last.issue}</TextLink> unchanged.</p>}
            <Button off={off} onPress={onChange}>{live ? 'Edit automation…' : 'Edit triage rule…'}</Button>
            {live && missing ? <Button off={off} isPending={stateOf('restore').isSending} onPress={() => {
              send('restore', { no: 'Couldn’t restore this item.' }, () => live.restore(missing))
            }}>Restore from Trash</Button> : <Button off={off} onPress={() => { onTurn(true) }}>{live ? 'Switch on' : 'Re-enable rule'}</Button>}
            <Refused what="Couldn’t restore this item.">{stateOf('restore').problem}</Refused>
            {trash}
            {missing && <p className="rule-repair">Restore it or edit the automation before you switch it back on.</p>}
          </WhyItIsOff>
        )}
        <Refused what="Not changed.">{problem}</Refused>
        {begun && <StillChanging {...{ begun, off, onChange, onAgain }} isOn={rule.on} returnTo={() => right.current?.querySelector<HTMLElement>('input')} />}
      </div>
      <div ref={right} className="rule-right">
        {!live && timesHref && times > 0 && <TextLink href={timesHref(rule)}>{times === 1 ? 'Once' : `${String(times)} times`}</TextLink>}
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
        <strong>{`Turned off ${day === 'today' || day === 'yesterday' ? day : `on ${day}`}${isCircle ? ' because it triggered a loop' : ''}`}</strong>
      </p>
      <p><Words>{isCircle ? circleSaid(why.circle) : why.said}</Words></p>
      <div>{children}</div>
    </div>
  )
}

const isCount = (text: string) => Number.isSafeInteger(Number(text)) && Number(text) >= 1

function HandOns({ about, handOns, onHandOns, off, writing, onDrop }: Required<Pick<RulesProps, 'handOns' | 'onHandOns'>> & Pick<RulesProps, 'off'> & { about: string; writing: StepWriting; onDrop: () => void }) {
  const { send, stateOf } = useSendingTold()
  const { isSending, problem } = stateOf(HAND_ON)
  const box = useRef<HTMLDivElement>(null)
  const hasDraft = useRef(false)
  const { draft, shown, write, save } = useWritten({
    name: HAND_ON, text: String(handOns), writing, isSending, off, isWhole: isCount, inTurn: `${about} ${HAND_ON}`,
    clean: (text) => text.trim(),
    onSave: (from, to, then) => {
      send(HAND_ON, {
        no: 'The team transfer limit hasn’t changed.',
        isSeen: () => hasDraft.current,
      }, () => saveHandOnsInTurn(`${about} ${HAND_ON}`, Number(to), Number(from), onHandOns), then, true)
    },
  })
  useLayoutEffect(() => {
    hasDraft.current = draft !== undefined
  }, [draft])
  return (
    <div
      ref={box}
      onKeyDown={(event) => {
        if (event.key === 'Enter') save()
      }}
      onBlur={({ currentTarget, relatedTarget }) => {
        // The buttons below belong to it.
        if (!currentTarget.contains(relatedTarget)) save()
      }}
    >
      <Field
        label="Team transfer limit"
        look="medium"
        width={260}
        inputMode="numeric"
        off={off}
        value={shown}
        onChange={write}
        error={draft !== undefined && !isCount(draft.text) && 'Enter a whole number greater than zero.'}
        hint="The default is 3. A higher limit lets a routing loop continue longer."
      />
      <Refused what="Not changed." isKept>{draft && problem}</Refused>
      {draft && problem !== undefined && !isSending && off === undefined && (
        <NotYet returnTo={() => box.current?.querySelector('input')} onSave={save} onDrop={onDrop} />
      )}
    </div>
  )
}
