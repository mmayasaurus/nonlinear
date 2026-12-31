import type { ReactElement } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { ProjectMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import type { PickerChoice } from '../../parts/picker.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { HouseRule } from '../../wire/HouseRule.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { RetiredView } from '../../wire/RetiredView.ts'
import type { RuleFor } from '../../wire/RuleFor.ts'
import type { TeamView } from '../../wire/TeamView.ts'

// Whom a rule can be for. A choice goes by a word of its own, such as `crew-3`, because a list and
// an address take nothing else.

export const EVERY = 'every'

export interface RulesKnown {
  crew: readonly CrewView[]
  retired: readonly Pick<RetiredView, 'id' | 'name' | 'portrait'>[]
  projects: readonly ProjectView[]
  teams: readonly TeamView[]
  /** The models that agents have worked with, as their programs call them. */
  models: readonly string[]
}

export function keyOf(whom: RuleFor): string {
  if (whom === 'everybody') return EVERY
  const [[kind, value] = ['', '']] = Object.entries(whom)
  return `${kind}-${String(value)}`
}

export function whomOf(key: string): RuleFor {
  const [kind = '', ...rest] = key.split('-')
  const value = rest.join('-')
  switch (kind) {
    case 'family': return { family: value }
    case 'model': return { model: value }
    case 'team': return { team: Number(value) }
    case 'project': return { project: Number(value) }
    case 'crew': return { crew: Number(value) }
    default: return 'everybody'
  }
}

export const WHOM = 'whom'

export function readWhom(text: string): string[] {
  if (!text) return []
  try {
    const keys: unknown = JSON.parse(text)
    if (Array.isArray(keys) && keys.every((key: unknown) => typeof key === 'string' && keyOf(whomOf(key)) === key)) return keys as string[]
  } catch {
    // An unreadable choice must never turn a rule into one for everybody.
  }
  return []
}

/** One choice, even when several agents are picked. Keep what stood there at the first pick. */
export function ruleScope(writing: Drafting, current: RuleFor[], saving: boolean) {
  const draft = writing.drafts[WHOM]
  const shown = current.map(keyOf)
  const whom = draft ? readWhom(draft.text) : shown
  const base = draft ? readWhom(draft.from) : shown
  // The server puts the choices in its own order.
  const matches = (keys: readonly string[]) => keys.length === shown.length && keys.every((key) => shown.includes(key))
  return {
    whom,
    from: matches(whom) || matches(base) ? current : base.map(whomOf),
    onWhom: (keys: readonly string[]) => {
      if (saving || !matches(keys)) writing.write(WHOM, JSON.stringify(keys), JSON.stringify(shown), 'choice')
      else if (draft) writing.throwAway(WHOM)
    },
    saved: () => { writing.putAway(WHOM, JSON.stringify(whom)) },
  }
}

/** Capitals make no other type of agent and no other model. The server says so too. */
const asOne = (key: string) => {
  const whom = whomOf(key)
  if (whom === 'everybody') return key
  if ('family' in whom) return `family-${whom.family.trim().toLowerCase()}`
  return 'model' in whom ? `model-${whom.model.trim().toLowerCase()}` : key
}
export const isSameFor = (one: string, other: string) => asOne(one) === asOne(other)

/** Those of the rules that are for exactly this. */
export const rulesFor = (key: string, rules: readonly HouseRule[]) => rules.filter(({ is_for }) => is_for.some((one) => isSameFor(keyOf(one), key)))

export interface Named {
  name: string
  icon: IconName | ReactElement
}

/** What it is called. What is in the trash or has retired says so. */
export function namedOf(key: string, { crew, retired, projects, teams }: Omit<RulesKnown, 'models'>): Named {
  const whom = whomOf(key)
  if (whom === 'everybody') return { name: 'Every agent', icon: 'crew' }
  if ('family' in whom) return { name: `Every ${whom.family} agent`, icon: 'cloud' }
  if ('model' in whom) return { name: whom.model, icon: 'cloud' }
  if ('team' in whom) return { name: teams.find(({ id }) => id === whom.team)?.name ?? 'A team in Trash', icon: 'board' }
  if ('project' in whom) {
    const project = projects.find(({ id }) => id === whom.project)
    return { name: project?.name ?? 'A project in Trash', icon: <ProjectMark color={project?.color ?? null} /> }
  }
  const there = crew.find(({ id }) => id === whom.crew)
  const agent = there ?? retired.find(({ id }) => id === whom.crew)
  const name = agent?.name ?? 'A former agent'
  return { name: agent && !there ? `${name} (retired)` : name, icon: <Portrait name={name} face={agent?.portrait} size={18} silent /> }
}

export const countOf = (count: number) => count === 1 ? '1 rule' : `${String(count)} rules`

/** All that can be chosen, in groups. What a rule is for and isn't there any more comes along, so
    that the rule can still be found. */
export function choicesOf(known: RulesKnown, rules: readonly HouseRule[]): PickerChoice<string>[] {
  const families = new Map(known.crew.map(({ family }) => [family.trim().toLowerCase(), family.trim()]))
  families.delete('')
  const groups: [string, string[]][] = [
    ['Your agents', known.crew.map(({ id }) => `crew-${String(id)}`)],
    ['Types of agents', [...families.values()].map((name) => `family-${name}`)],
    ['Models', known.models.map((name) => `model-${name}`)],
    ['Projects', known.projects.map(({ id }) => `project-${String(id)}`)],
    ['Teams', known.teams.map(({ id }) => `team-${String(id)}`)],
  ]
  const there = new Set(groups.flatMap(([, keys]) => keys.map(asOne)))
  const others = new Map(rules.flatMap(({ is_for }) => is_for.map(keyOf)).filter((key) => key !== EVERY && !there.has(asOne(key))).map((key) => [asOne(key), key]))
  groups.push(['Not available anymore', [...others.values()]])
  return groups.flatMap(([group, keys]) => keys.map((id) => {
    const has = rulesFor(id, rules).length
    return { id, ...namedOf(id, known), group, ...(has > 0 && { right: countOf(has) }) }
  }))
}

export const Mark = ({ icon, size = 15 }: { icon: Named['icon']; size?: number }) => typeof icon === 'string' ? <Icon name={icon} size={size} /> : icon
