import { priorities } from '../../icons/marks.tsx'
import { hasWords } from '../../parts/plain.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { words } from '../issues/arrange.ts'
import { isOfTeam } from '../issues/of-team.ts'
import { isOver } from '../planning/words.ts'
import { states } from '../project/settings.tsx'

export const grouping = [{ id: 'state', name: 'State' }, { id: 'none', name: 'None' }] as const
export const sorting = [
  { id: 'name', name: 'Name' }, { id: 'priority', name: 'Priority' },
  { id: 'due', name: 'End date' }, { id: 'state', name: 'State' },
] as const

export interface View {
  group: typeof grouping[number]['id']
  sort: typeof sorting[number]['id']
  hide: boolean
  state: string
  team: number
  priority: number
}

export const any = { state: '', team: 0, priority: -1 }
export const usual: View = { ...any, group: 'state', sort: 'name', hide: true }

export function viewFrom(kept: JsonValue): View {
  if (!kept || typeof kept !== 'object' || Array.isArray(kept)) return usual
  const { group, sort, hide, state, team, priority } = kept
  return {
    group: grouping.find(({ id }) => id === group)?.id ?? usual.group,
    sort: sorting.find(({ id }) => id === sort)?.id ?? usual.sort,
    hide: typeof hide === 'boolean' ? hide : usual.hide,
    state: states.find(({ id }) => id === state)?.id ?? any.state,
    team: typeof team === 'number' ? team : any.team,
    priority: priorities.find((level) => level === priority) ?? any.priority,
  }
}

export const stateName = (state: string) => states.find(({ id }) => id === state)?.name ?? state
/** What is worked on comes first. */
const inOrder = ['started', 'planned', 'paused', 'completed', 'canceled']
const stateOf = (one: ProjectView) => inOrder.indexOf(one.state)
const priorityOf = (one: ProjectView) => priorities.findIndex((level) => level === one.priority)

export function arrange(projects: readonly ProjectView[], view: View, team: string | undefined, search: string) {
  const matches = projects.filter((one) =>
    (!view.state || view.state === one.state) && (!view.team || (team !== undefined && isOfTeam(one, team))) &&
    (view.priority === any.priority || one.priority === view.priority) && hasWords(one.name, search))
  const shown = view.hide ? matches.filter((project) => !isOver({ project })) : matches
  const by = (a: ProjectView, b: ProjectView) => {
    switch (view.sort) {
      case 'name': return 0
      case 'priority': return priorityOf(a) - priorityOf(b)
      case 'due':
        if (a.due_on === null || b.due_on === null) return Number(a.due_on === null) - Number(b.due_on === null)
        return words.compare(a.due_on, b.due_on)
      case 'state': return stateOf(a) - stateOf(b)
    }
  }
  shown.sort((a, b) => (view.group === 'state' ? stateOf(a) - stateOf(b) : 0) ||
    by(a, b) || words.compare(a.name, b.name) || a.id - b.id)
  const counts = new Map<string, number>()
  for (const { state } of shown) counts.set(state, (counts.get(state) ?? 0) + 1)
  return { shown, counts, hidden: matches.length - shown.length }
}
