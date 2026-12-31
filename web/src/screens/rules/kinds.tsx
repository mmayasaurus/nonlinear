import type { ReactElement } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { PriorityMark, StatusMark } from '../../icons/marks.tsx'
import { choicesFor, filters, kindOf as filterKind, labelChoices, projectChoices, type Choice } from '../issues/choices.tsx'
import { isOwn, type Known, type OwnBy } from '../issues/view.ts'
import { ownChoices } from '../table/columns.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { Face, OWNER, whoName } from '../issues/words.tsx'
import type { TeamView } from '../../wire/TeamView.ts'
import type { Effect, RuleBy } from './made-of.ts'
import type { When } from '../../wire/When.ts'
import { Words } from '../../parts/long-words.tsx'
import { added, automationSaid } from './words.ts'
import { isOfTeam } from '../issues/of-team.ts'

export const triggers = {
  enters_triage: { name: 'Enters Triage', icon: 'triage' },
  filed: { name: 'Issue created', icon: 'plus' },
  becomes: { name: 'Status changes to', icon: 'list' },
  sent_back: { name: 'Sent back twice', icon: 'flag' },
  clock: { name: 'Schedule issue…', icon: 'undo' },
  changed: { name: 'Field changes', icon: 'write' },
  got_stuck: { name: 'Gets stuck', icon: 'blocked' },
  parts_ended: { name: 'Last sub-issue closes', icon: 'check' },
} as const

export type Trigger = keyof typeof triggers
export const triggerOf = (when: When = 'enters_triage'): Trigger =>
  typeof when === 'string' ? when : 'clock' in when ? 'clock' : 'becomes' in when ? 'becomes' : 'changed'

export function Sentence({ rule, known }: { rule: Parameters<typeof automationSaid>[0]; known: Known }) {
  return automationSaid(rule, known).map(({ text, isChosen }, i) =>
    isChosen ? <strong key={i}><Words>{text}</Words></strong> : <Words key={i}>{text}</Words>)
}

/** What the rules of a team can ask and set. */
export interface RuleKnown {
  known: Known
  rows?: readonly IssueRow[] | undefined
  team: TeamView
  types: readonly string[]
  areas: readonly string[]
}

const plain = (names: readonly string[], icon: Choice['icon']): Choice[] => names.map((name) => ({ id: name, values: [name], name, icon }))
const ofTeam = ({ known, team }: RuleKnown): Known => ({
  ...known,
  labels: known.labels.filter((one) => one.team === null || one.team === team.prefix),
  projects: known.projects.filter((one) => isOfTeam(one, team.prefix)),
})
const crewOf = (known: Known, id: (name: string) => string): Choice[] =>
  known.crew.map(({ name }) => ({ id: id(name), values: [id(name)], name, icon: <Face name={name} known={known} size={18} /> }))
/** "No priority" is none that somebody would set. */
const levels = (known: Known) => choicesFor('priority', [], known)

const conditions: Record<Exclude<RuleBy, OwnBy>, { name: string; icon: IconName | ReactElement }> = {
  type: filters.type, label: filters.label, area: filters.area, project: filters.project, priority: filters.priority,
  filed_by: { name: 'Who filed it', icon: 'person' },
}

export const conditionKind = (by: RuleBy, known: Known) => isOwn(by) ? filterKind(by, known) : conditions[by]

/** What a condition can be, one line for each. */
export function conditionChoices(by: RuleBy, given: RuleKnown): Choice[] {
  const known = ofTeam(given)
  if (isOwn(by)) {
    const field = known.fields?.find((one) => one.id === Number(by.slice(4)))
    const options = choicesFor(by, given.rows ?? [], known)
    if (!field) return options
    const none = options.filter((one) => one.values[0] === null)
    if (field.kind === 'yes_no') return [
      { id: 'true', name: 'Yes', icon: 'check', values: ['true'] },
      { id: 'false', name: 'No', icon: 'close', values: ['false'] }, ...none,
    ]
    return field.choices.length ? [...ownChoices(field), ...none] : options
  }
  switch (by) {
    case 'type': return plain(given.types, 'shape')
    case 'area': return plain(given.areas, 'folder')
    case 'label': return labelChoices(known)
    case 'project': return projectChoices(known)
    case 'priority': return levels(known)
    case 'filed_by':
      return [
        { id: 'agents', values: ['agents'], name: 'An agent', icon: 'crew' },
        { id: 'owner', values: ['owner'], name: 'You', icon: <Face name={OWNER} known={known} size={18} /> },
        { id: 'outside', values: ['outside'], name: 'Someone outside the team', icon: 'cloud' },
        ...crewOf(known, (name) => `crew ${name}`),
      ]
  }
}

export const effectKinds = ['status', 'team', 'project', 'priority', 'label', 'owner', 'type'] as const
export type EffectKind = (typeof effectKinds)[number]

export const effects: Record<EffectKind, { name: string; icon: IconName | ReactElement }> = {
  status: { name: 'Status', icon: <StatusMark kind="todo" size={16} silent /> },
  team: { name: 'Team', icon: 'crew' },
  project: filters.project, priority: filters.priority, label: filters.label, owner: filters.owner, type: filters.type,
}

/** What a rule never sets on something from outside, and why. The core sees to it. */
export const notOutside: Partial<Record<EffectKind, string>> = {
  type: 'Choose a type when you accept the issue.',
  team: 'Outside reports stay in Triage until you accept them.',
  status: 'Rules can’t set the status of outside submissions. They need your approval.',
  project: 'Rules can’t set the project for outside submissions. Choose a project when you accept the issue.',
  owner: 'Rules can’t set the owner for outside submissions. Choose an owner when you accept the issue.',
}

/** What an effect can set, one line for each. Teams are the others: it is in this one already. */
export function effectChoices(kind: EffectKind, given: RuleKnown, outside = false): Choice[] {
  const known = ofTeam(given)
  switch (kind) {
    case 'status':
      return given.team.statuses.filter(({ hidden, kind: its }) => !hidden && its !== 'triage')
        .map(({ name, kind: its }) => ({ id: name, values: [name], name, icon: <StatusMark kind={its} size={16} silent /> }))
    case 'team': return known.teams.filter(({ prefix }) => prefix !== given.team.prefix).map(({ prefix, name }) => ({ id: prefix, values: [prefix], name, icon: 'crew' }))
    case 'project': return projectChoices(known)
    case 'priority': return levels(known).filter(({ values }) => values[0] !== 0)
    case 'label': return labelChoices(known).filter((choice) => !outside || choice.group !== undefined || choice.name.toLowerCase() !== 'i want to see it')
    case 'owner': return [{ id: OWNER, values: [OWNER], name: whoName(OWNER), icon: <Face name={OWNER} known={known} size={18} /> }, ...crewOf(known, (name) => name)]
    case 'type': return plain(given.types, 'shape')
  }
}

export function effectOf(kind: EffectKind, { values: [value = null] }: Choice): Effect {
  switch (kind) {
    case 'status': return { leave_triage: { to: String(value) } }
    case 'team': return { to_team: String(value) }
    case 'label': return { set: { field: 'labels', to: { add: [value], remove: [] } } }
    case 'owner': return { set: { field: 'owners', to: { add: [value], remove: [] } } }
    default: return { set: { field: kind, to: value } }
  }
}

/** Which kind an effect is, and the `id` of the line that it is chosen with. Nothing for a comment:
    a rule can have one, but it isn't chosen from a list. */
export function kindOf(effect: Effect): { kind: EffectKind; id: string } | null {
  if ('leave_triage' in effect) return { kind: 'status', id: effect.leave_triage.to }
  if ('to_team' in effect) return { kind: 'team', id: effect.to_team }
  if (!('set' in effect)) return null
  const { field, to } = effect.set
  return { kind: field === 'labels' ? 'label' : field === 'owners' ? 'owner' : field, id: String(added(to)) }
}

export function effectIcon(effect: Effect, given: RuleKnown): IconName | ReactElement {
  const its = kindOf(effect)
  if ('tell' in effect) return 'inbox'
  if ('trash' in effect) return 'trash'
  if ('comment' in effect) return 'comment'
  if ('wake' in effect) return 'sun'
  if ('accept' in effect) return 'check'
  if (!its) return 'write'
  if (its.kind === 'priority') return <PriorityMark level={Number(its.id)} size={14} silent />
  return effectChoices(its.kind, given).find(({ id }) => id === its.id)?.icon ?? effects[its.kind].icon
}
