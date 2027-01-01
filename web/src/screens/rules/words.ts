import { labelName, priorities, priorityName } from '../../icons/marks.tsx'
import { repeatWords } from '../repeats/words.ts'
import { isOwn, type OwnBy, type Known } from '../issues/view.ts'
import { ownName } from '../issues/arrange.ts'
import { wordsOf } from '../yours/field-values.ts'
import { whoName } from '../issues/words.tsx'
import type { Effect, RuleBy, RuleCondition, RuleDraft, RuleValue, RuleView } from './made-of.ts'

/** Words of a sentence. What somebody chose stands out in it. */
export interface Piece {
  text: string
  isChosen?: boolean
}

const chosen = (text: string): Piece => ({ text, isChosen: true })
const GONE = 'an unavailable item'

/** The first owner or label in what a change of one adds. */
export function added(to: unknown): unknown {
  return typeof to === 'object' && to !== null && 'add' in to && Array.isArray(to.add) ? to.add[0] : to
}

/** What a value of a condition is called. */
export function valueName(by: RuleBy, value: RuleValue, known: Known): string {
  if (value === null) return 'nothing'
  if (isOwn(by)) return ownName(known, by, value)
  if (by === 'label') {
    const label = known.labels.find(({ id }) => id === value)
    return label ? labelName(label) : GONE
  }
  if (by === 'project') return known.projects.find(({ id }) => id === value)?.name ?? GONE
  if (by === 'priority') return typeof value === 'number' ? priorityName(value) : GONE
  if (by !== 'filed_by') return String(value)
  if (value === 'owner') return 'You'
  if (value === 'agents') return 'An agent'
  if (value === 'outside') return 'Someone outside the team'
  return String(value).replace(/^crew /, '')
}

/** What an effect sets, by which two rules can be in each other's way. A label is only added, and
    a comment too, so those never are. */
export type Sets = OwnBy | 'where' | 'type' | 'project' | 'priority' | 'owners'
export function setsOf(effect: Effect): Sets | null {
  if ('own' in effect) return `own ${String(effect.own)}` as OwnBy
  if ('leave_triage' in effect || 'to_team' in effect) return 'where'
  if ('set' in effect && effect.set.field !== 'labels') return effect.set.field
  return null
}

/** What it is after that: "Urgent", "To do", the name of a team. */
export function effectName(effect: Effect, known: Known): string {
  if ('own' in effect) {
    const field = known.fields?.find((f) => f.id === effect.own)
    return !field ? 'Field unavailable' : effect.value === null ? 'Choose a value' : wordsOf(field, effect.value)
  }
  if ('leave_triage' in effect) return known.teams.flatMap((team) => team.statuses).find((status) => status.id === effect.leave_triage.id)?.name ?? effect.leave_triage.to
  if ('to_team' in effect) return known.teams.find(({ prefix }) => prefix === effect.to_team)?.name ?? GONE
  if ('comment' in effect) return effect.comment
  if ('tell' in effect) return effect.tell
  if ('accept' in effect) return effect.accept
  if ('field' in effect) return effect.field.set.field.replaceAll('_', ' ')
  if ('wake' in effect) return 'the issue'
  if ('trash' in effect) return 'Trash'
  const { field } = effect.set
  const to = added(effect.set.to)
  if (to === null) return 'nothing'
  if (field === 'labels') {
    const label = known.labels.find(({ id }) => id === to)
    return label ? labelName(label) : GONE
  }
  if (field === 'project') return known.projects.find(({ id }) => id === to)?.name ?? GONE
  if (field === 'priority') return typeof to === 'number' ? priorityName(to) : GONE
  return typeof to !== 'string' ? GONE : field === 'owners' ? whoName(to) : to
}

/** Who filed it is said by what they did. */
function filedSaid(value: RuleValue, is: boolean, known: Known): Piece[] {
  if (value === 'owner') return [{ text: is ? 'you filed it' : 'you didn’t file it' }]
  if (value === 'agents') return [{ text: is ? 'an agent found it' : 'no agent found it' }]
  if (value === 'outside') return [{ text: is ? 'it came from outside the team' : 'it came from the team' }]
  return [chosen(valueName('filed_by', value, known)), { text: is ? ' found it' : ' didn’t find it' }]
}

const between = (all: readonly Piece[][], last: string): Piece[] =>
  all.flatMap((one, i) => (i === 0 ? one : [{ text: i === all.length - 1 ? ` ${last} ` : ', ' }, ...one]))

function conditionSaid({ by, is, any }: RuleCondition, known: Known): Piece[] {
  if (by === 'filed_by') return between(any.map((value) => filedSaid(value, is, known)), is ? 'or' : 'and')
  const subject = isOwn(by) ? known.fields?.find((field) => field.id === Number(by.slice(4)))?.name ?? 'Field unavailable' : `the ${by}`
  return [{ text: `${subject} ${is ? 'is' : 'isn’t'} ` }, ...between(any.map((value) => [chosen(valueName(by, value, known))]), 'or')]
}

/** "If the label is Import, it goes to Phone app with the priority High." */
export function ruleSaid({ only_if: conditions, then: effects }: Pick<RuleView, 'only_if' | 'then'>, known: Known): Piece[] {
  const asks = conditions.filter(({ any }) => any.length > 0).map((one) => conditionSaid(one, known))
  const name = (effect: Effect) => chosen(effectName(effect, known))
  const isProject = (effect: Effect) => 'set' in effect && effect.set.field === 'project'
  const where = effects.filter((effect) => setsOf(effect) === 'where')
  const project = effects.filter(isProject)
  const goes = where.map((effect): Piece[] => [{ text: 'to_team' in effect ? 'the team ' : '' }, name(effect)])
  const gets = effects.flatMap((effect): Piece[][] => {
    if ('tell' in effect) return [[{ text: 'an Inbox notification' }]]
    if ('trash' in effect) return [[{ text: 'moved to Trash' }]]
    if ('comment' in effect) return [[{ text: 'a comment' }]]
    if (!('set' in effect) || isProject(effect)) return []
    const { field } = effect.set
    return [[{ text: `the ${field === 'labels' ? 'label' : field === 'owners' ? 'owner' : field} ` }, name(effect)]]
  })
  const goesTo: Piece[] =
    goes.length > 0
      ? [{ text: 'goes to ' }, ...between(goes, 'and'), ...project.flatMap((effect): Piece[] => [{ text: ' in ' }, name(effect)])]
      : project.flatMap((effect): Piece[] => [{ text: 'goes to ' }, name(effect)])
  const does: Piece[] = [
    ...goesTo,
    ...(gets.length > 0 ? [{ text: goesTo.length > 0 ? ' with ' : 'gets ' }, ...between(gets, 'and')] : []),
  ]
  return [
    ...(asks.length === 0 ? [{ text: 'Every issue ' }] : [{ text: 'If ' }, ...between(asks, 'and'), { text: ', it ' }]),
    ...(does.length === 0 ? [{ text: 'stays unchanged' }] : does), { text: '.' },
  ].filter(({ text }) => text !== '')
}

export const plainly = (pieces: readonly Piece[]) => pieces.map(({ text }) => text).join('')

/** Any agent not named in either rule. */
const OTHER_AGENT = Symbol('other agent')

/** Whether an atomic filer (`'owner'`, `'outside'`, a named `'crew …'`, or another agent) matches a
    `filed_by` value. */
function matchesFiler(filer: string | typeof OTHER_AGENT, value: RuleValue): boolean {
  if (value === 'agents') return filer !== 'owner' && filer !== 'outside'
  return filer === value
}

/** Whether one issue can satisfy every non-empty condition on the same field `by`. */
function canHoldTogether(by: RuleBy, conditions: readonly RuleCondition[]): boolean {
  if (by === 'priority') {
    return priorities.some((level) => conditions.every(({ is, any }) => any.includes(level) === is))
  }
  if (by === 'filed_by') {
    const filers: (string | typeof OTHER_AGENT)[] = [
      'owner',
      'outside',
      OTHER_AGENT,
      ...new Set(conditions.flatMap(({ any }) => any).filter((value): value is string => typeof value === 'string' && value.startsWith('crew '))),
    ]
    return filers.some((filer) => conditions.every(({ is, any }) => any.some((value) => matchesFiler(filer, value)) === is))
  }
  const forbidden = new Set(conditions.filter(({ is }) => !is).flatMap(({ any }) => any))
  const pos = conditions.filter(({ is }) => is)
  if (by === 'label') {
    const emptyWorks = pos.every(({ any }) => any.includes(null)) && !forbidden.has(null)
    const someWorks = pos.every(({ any }) => any.some((value) => value !== null && !forbidden.has(value)))
    return emptyWorks || someWorks
  }
  const [first, ...rest] = pos
  if (!first) return true
  return first.any.some((value) => !forbidden.has(value) && rest.every(({ any }) => any.includes(value)))
}

/** Whether one issue can be meant by both. An issue has one type, one project, one priority,
    one area and one who filed it, and any number of labels. */
function canBothHold(one: RuleView['only_if'], other: RuleView['only_if'], known?: Known): boolean {
  const all = [...one, ...other].filter(({ any }) => any.length > 0)
  return [...new Set(all.map(({ by }) => by))].every((by) => {
    const its = all.filter((condition) => condition.by === by)
    const several = isOwn(by) && known?.fields?.some((f) => f.id === Number(by.slice(4)) && f.kind === 'some_of')
    return canHoldTogether(several ? 'label' : by, its)
  })
}

/** Those that stand above it, in their order. */
function above(rules: readonly RuleView[], { id, before }: Pick<RuleDraft, 'id' | 'before'>): readonly RuleView[] {
  const others = rules.filter((rule) => rule.id !== id)
  const at = before !== null ? others.findIndex((rule) => rule.id === before) : rules.findIndex((rule) => rule.id === id)
  return at < 0 ? others : others.slice(0, at)
}

export interface Clash {
  rule: RuleView
  sets: Sets
  /** What the other one sets, which counts, and what this one would have set. */
  theirs: Effect
  ours: Effect
}

/** The first rule above this one that sets the same thing to something else, and so wins. */
export function clashOf(rules: readonly RuleView[], draft: RuleDraft, known?: Known): Clash | null {
  /** What a rule without any condition has set already: no rule below it gets to that. */
  const settled = new Set<Sets>()
  for (const rule of above(rules, draft)) {
    if (!rule.on || JSON.stringify(rule.options?.when) !== JSON.stringify(draft.options?.when) || !canBothHold(rule.only_if, draft.only_if, known)) continue
    for (const ours of draft.then) {
      const sets = setsOf(ours)
      if (sets && settled.has(sets)) continue
      const theirs = rule.then.find((effect) => sets !== null && setsOf(effect) === sets)
      if (sets && theirs) {
        const same = 'own' in theirs && 'own' in ours
          ? JSON.stringify(theirs.value) === JSON.stringify(ours.value)
          : JSON.stringify(theirs) === JSON.stringify(ours)
        if (!same) return { rule, sets, theirs, ours }
      }
    }
    if (rule.only_if.every(({ any }) => any.length === 0)) {
      for (const sets of rule.then.map(setsOf)) if (sets) settled.add(sets)
    }
  }
  return null
}

const wins: Record<Exclude<Sets, OwnBy>, string> = { where: 'sets the destination', type: 'sets the type', project: 'sets the project', priority: 'sets the priority', owners: 'sets the owner' }

export function clashSaid({ rule, sets, theirs, ours }: Clash, known: Known): { what: string; why: string } {
  return {
    what: `“${rule.name}” ${isOwn(sets) ? 'sets this custom field' : wins[sets]}, too`,
    why: `When both match, it runs first and sets “${effectName(theirs, known)}” instead of “${effectName(ours, known)}”.`,
  }
}

const times = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']

/** What happened when two rules handed an issue back and forth. */
export function circleSaid({ issue, team, rule, times: count }: { issue: string; team: string; rule: string; times: number }): string {
  const after = times[count] === undefined || count < 1 ? `After ${String(count)} times` : `After the ${times[count] ?? ''} time`
  return `This rule moved ${issue} to ${team}. The other team’s rule “${rule}” moved it back. ${after}, Nonlinear turned off both rules. ${issue} stayed in Triage for your review.`
}

/** Whether it is there for what comes from outside, alone or with something else. */
export const isForOutside = (only_if: readonly RuleCondition[]) =>
  only_if.some(({ by, is, any }) => by === 'filed_by' && (is ? any.includes('outside') : any.includes('owner') && any.includes('agents')))

/** "Both have to be so." Nothing for one. */
export function allHaveToBe(count: number): string | undefined {
  if (count === 0) return 'With no conditions, this rule applies to every issue entering Triage.'
  return count === 1 ? undefined : count === 2 ? 'Both conditions must match.' : 'All conditions must match.'
}


export const triggerField = (field: string) => field === 'own' ? 'any custom field' : field === 'due_on' ? 'due date' : field === 'starts_on' ? 'start date' : field.replaceAll('_', ' ')

type SentenceRule = Pick<RuleView, 'options' | 'only_if' | 'then' | 'name'>

export function sentence(rule: SentenceRule, known: Known): string {
  return plainly(automationSaid(rule, known))
}

export function automationSaid(rule: SentenceRule, known: Known): Piece[] {
  const trigger = rule.options?.when ?? 'enters_triage'
  if (typeof trigger === 'object' && 'clock' in trigger) return [
    chosen(repeatWords({ ...trigger.clock, each: 1 })), { text: ', file an issue from “' }, chosen(rule.name), { text: '”.' },
  ]
  const start: Piece[] = typeof trigger === 'string' ? {
    enters_triage: [{ text: 'an issue enters ' }, chosen('Triage')],
    filed: [{ text: 'an issue is ' }, chosen('created')],
    got_stuck: [{ text: 'an issue ' }, chosen('gets stuck')],
    sent_back: [{ text: 'an issue is ' }, chosen('sent back for the second time')],
    parts_ended: [chosen('the last sub-issue'), { text: ' closes' }],
  }[trigger] : 'changed' in trigger
    ? [{ text: trigger.changed === 'own' ? 'a ' : 'the ' }, chosen(trigger.changed === 'own' ? 'custom field' : triggerField(trigger.changed)), { text: trigger.changed === 'owners' || trigger.changed === 'labels' ? ' change' : ' changes' }]
    : [{ text: 'the status changes to ' }, chosen(known.teams.flatMap((one) => one.statuses).find((one) => one.id === trigger.becomes)?.name ?? GONE)]
  const conditions = between(rule.only_if.filter((one) => one.any.length).map((one) => conditionSaid(one, known)), 'and')
  const actions = rule.then.map((effect): Piece[] => {
    const name = chosen(effectName(effect, known))
    if ('own' in effect) return [{ text: `set ${known.fields?.find((f) => f.id === effect.own)?.name ?? 'an unavailable field'} to ` }, name]
    if ('accept' in effect) return [{ text: 'mark “' }, name, { text: '” as met without proof' }]
    if ('field' in effect) return [{ text: 'change the ' }, name]
    if ('tell' in effect) return [{ text: 'notify me in Inbox' }]
    if ('comment' in effect) return [{ text: 'add a comment' }]
    if ('wake' in effect) return [{ text: 'unsnooze it' }]
    if ('trash' in effect) return [{ text: 'move it to Trash' }]
    if ('leave_triage' in effect || 'to_team' in effect) return [{ text: 'move it to ' }, name]
    if (effect.set.field === 'labels') return [{ text: 'add the label ' }, name]
    if (effect.set.field === 'owners') return [{ text: 'assign it to ' }, name]
    return [{ text: `set the ${effect.set.field} to ` }, name]
  })
  return [{ text: 'When ' }, ...start, ...(conditions.length ? [{ text: ' and ' }, ...conditions] : []),
    { text: ', ' }, ...between(actions, 'and'), { text: '.' }]
}
