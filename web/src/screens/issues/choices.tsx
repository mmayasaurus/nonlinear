import type { ReactElement } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { FlagMark, flagKinds, flagName, LabelDot, PriorityMark, priorities, priorityName, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { STEP, useSoFar, type MayWait } from '../../parts/later.tsx'
import { MenuItem, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { number as inWords } from '../../parts/number.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { ownName, isRecent, statusesOf, valuesOf, words } from './arrange.ts'
import { finishes } from './flags.ts'
import { scalesOf, sizeIn, stepsOf } from '../estimates/scale.ts'
import { typeName } from '../said/said.ts'
import { isOwn } from './view.ts'
import type { Condition, Filter, FilterBy, Known, Value, View } from './view.ts'
import { Face, groupHead, OWNER, whoName } from './words.tsx'

/** Names are never only a space, so this can't be one of them. */
export const NONE = ' '

/** So many lines and more get one to search with. */
export const MANY = 8

/** A line of a menu. It can stand for several values: a status of two teams, for example. */
export interface Choice extends MayWait {
  id: string
  values: readonly Value[]
  icon: IconName | ReactElement
  /** Lines of one group stand together, under this title. */
  group?: string | undefined
}

export const filters: Record<FilterBy, { name: string; icon: IconName | ReactElement }> = {
  flag: { name: 'Flag', icon: 'flag' },
  in_status: { name: 'In this status for more than … days', icon: 'away' },
  status: { name: 'Status', icon: <StatusMark kind="todo" size={16} silent /> },
  who: { name: 'Claimed by', icon: 'crew' },
  priority: { name: 'Priority', icon: <PriorityMark level={2} silent /> },
  label: { name: 'Label', icon: 'tag' },
  due: { name: 'Due', icon: 'calendar' },
  owner: { name: 'Owner', icon: 'person' },
  type: { name: 'Type', icon: 'shape' },
  area: { name: 'Area', icon: 'folder' },
  cycle: { name: 'Cycle', icon: 'cycle' },
  estimate: { name: 'Estimate', icon: 'number' },
  project: { name: 'Project', icon: <ProjectMark color={null} /> },
  milestone: { name: 'Milestone', icon: 'goal' },
}
// These have a list of choices. The window asks for a number of days separately.
export function kindOf(by: FilterBy, known: Known) {
  if (!isOwn(by)) return filters[by]
  const field = known.fields?.find((f) => f.id === Number(by.slice(4)))
  return { icon: 'list' as const, name: field?.name ?? 'Field unavailable' }
}

export const filterKinds = (Object.keys(filters) as FilterBy[]).filter((by) => by !== 'in_status')

const one = (value: string | number, name: string, icon: Choice['icon'], group?: string | null): Choice => ({
  id: String(value), values: [value], name, icon, ...(group && { group }),
})
/** The line for "has none". Its place for a mark stays empty. */
const none = (name: string): Choice => ({ id: NONE, values: [null], name, icon: <span style={{ width: 17 }} /> })

const sorted = (names: Iterable<string>) => [...new Set(names)].sort((a, b) => words.compare(a, b))

/** What an issue can be filtered by, one line for each. What has no list of its own, such as
    areas, comes from the issues. */
export function choicesFor(by: FilterBy, rows: readonly IssueRow[], known: Known): Choice[] {
  if (isOwn(by)) {
    const values = new Set(rows.flatMap((row) => valuesOf(row, by, '')))
    return [...Array.from(values, (value) => one(value, ownName(known, by, value), 'list')), none('No value')]
  }
  const names = (of: (row: IssueRow) => string | null) => sorted(rows.flatMap((row) => of(row) ?? []))
  switch (by) {
    case 'in_status': return []
    case 'flag': return [...flagKinds.map((kind) => one(kind, flagName(kind), <FlagMark kind={kind} size={17} silent />)), none('No flag')]
    case 'status':
      return statusesOf(known).map((of) => ({
        id: `${of.kind} ${of.name ?? ''}`, values: of.statuses, name: groupHead(of, known).title, icon: groupHead(of, known, 16).mark,
      }))
    case 'who':
      return [
        ...sorted([...known.crew.map(({ name }) => name), ...names(({ claim }) => claim?.crew ?? null)])
          .map((name) => one(name, whoName(name), <Face name={name} known={known} />)),
        none('Unclaimed'),
      ]
    case 'owner':
      return [OWNER, ...sorted([...known.crew.map(({ name }) => name), ...rows.flatMap(({ owners }) => owners)]).filter((name) => name !== OWNER)]
        .map((name) => one(name, whoName(name), <Face name={name} known={known} />)).concat(none('No owner'))
    case 'priority': return priorities.map((level) => one(level, priorityName(level), <PriorityMark level={level} silent />))
    case 'label': return [...labelChoices(known), none('No label')]
    case 'cycle': return [...known.teams.flatMap((team) => cycleChoices(team, true).map(({ id, name, text, later }) => {
      const its = known.teams.length > 1 ? `${team.prefix} · ` : ''
      return { ...one(id, its + name, 'cycle'), text: text && its + text, later }
    })), none('No cycle')]
    case 'estimate': {
      const sizes = new Set([...scalesOf(known).flatMap((scale) => stepsOf(scale).map(({ value }) => value)), ...rows.flatMap(({ estimate }) => estimate ?? [])])
      return [...[...sizes].sort((a, b) => a - b).map((size) => one(size, sizeIn(known, size), 'number')), none('No estimate')]
    }
    case 'project': return [...projectChoices(known), none('No project')]
    case 'milestone': {
      const its = known.projects.filter(({ milestones = [] }) => milestones.length > 0)
      // Two projects can each have a "Beta".
      return [...its.flatMap((project) => (project.milestones ?? []).map(({ id, name }) => one(id, name, 'goal', its.length > 1 ? project.name : null))), none('No milestone')]
    }
    case 'due':
      return [
        one('overdue', 'Overdue', 'calendar'), one('today', 'Today', 'calendar'), one('week', 'In the next 7 days', 'calendar'),
        one('later', 'Later', 'calendar'), none('No due date'),
      ]
    case 'type': return [...names(({ type }) => type).map((name) => one(name, typeName(name), 'shape')), none('No type')]
    case 'area': return [...names(({ area }) => area).map((name) => one(name, name, 'folder')), none('No area')]
  }
}

export function labelChoices({ labels }: Known): Choice[] {
  const line = ({ id, name, color, group }: Known['labels'][number]) => one(id, name, <LabelDot color={color} />, group)
  // Those of a group first, each group together.
  const groups = sorted(labels.flatMap(({ group }) => group ?? []))
  return [...groups.flatMap((name) => labels.filter(({ group }) => group === name)), ...labels.filter(({ group }) => group === null)].map(line)
}

/** Every cycle of a team by its name, also the last one of a plan for years: those after the next hundred
    wait. Of the finished ones all with `true`, or only the one with this `id`. */
export function cycleChoices(team: Known['teams'][number] | undefined, finished: boolean | number | null = false) {
  let ahead = 0
  return (team?.cycle_choices ?? []).flatMap(([id, number, over]) => {
    if (over && finished !== true && finished !== id) return []
    if (!over) ahead++
    const name = `Cycle ${String(number)}`
    // Somebody may write "1,204" too.
    return [{ id, name, text: number > 999 ? `${name}, Cycle ${inWords(number)}` : undefined, later: ahead > STEP + 1 }]
  })
}

export function projectChoices({ projects }: Known): Choice[] {
  return projects.map(({ id, name, color }) => one(id, name, <ProjectMark color={color} />))
}

/** How many issues have each value, without any other filter. */
export function counted(by: FilterBy, choices: readonly Choice[], rows: readonly IssueRow[], today: string, finished: View['finished']) {
  const counts = new Map<Value, number>()
  for (const row of rows) {
    if (finishes(row.status_kind) && !isRecent(row, finished, today)) continue
    const has = valuesOf(row, by, today)
    for (const value of has.length > 0 ? has : [null]) counts.set(value, (counts.get(value) ?? 0) + 1)
  }
  return new Map(choices.map(({ id, values }) => [id, values.reduce<number>((all, value) => all + (counts.get(value) ?? 0), 0)]))
}

/** The lines of a menu, each group of them under its title. */
export function lines(choices: readonly Choice[], right?: ReadonlyMap<string, number>, off?: string, some: readonly string[] = []) {
  return choices.map(({ id, name, text = name, icon }) => (
    <MenuItem key={id} id={id} text={text} icon={icon} right={right?.get(id)} off={off} some={some.includes(id)}>
      {name}
    </MenuItem>
  ))
}

/** Lines to choose one from. */
export function OneOfThem({ label, choices, value, onChange, off }: {
  label: string
  choices: readonly Choice[]
  value: string | null
  onChange: (id: string) => void
  off?: string | undefined
}) {
  const { shown, more } = useSoFar(choices, value === null ? [] : [value])
  return <><MenuSection label={label} value={value} onChange={onChange}>{lines(shown, undefined, off)}</MenuSection>{more}</>
}

/** Lines to tick, in sections by their groups. */
export function TickSections({
  label,
  choices,
  value,
  some,
  onChange,
  right,
  off,
}: {
  label: string
  choices: readonly Choice[]
  value: readonly string[]
  /** Those that only a part of the issues has. A press gives them to all. */
  some?: readonly string[]
  /** Which line was ticked, and whether it is on now. */
  onChange: (id: string, isOn: boolean) => void
  right?: ReadonlyMap<string, number>
  off?: string | undefined
}) {
  const { shown, more } = useSoFar(choices, some ? [...value, ...some] : value)
  const named = shown.filter(({ id }) => id !== NONE)
  const groups = [...new Set(named.map(({ group }) => group))]
  const section = (its: readonly Choice[], key: string, called: { label: string } | { title: string }) => {
    const mine = value.filter((id) => its.some((choice) => choice.id === id))
    return (
      <MenuSection
        key={key}
        {...called}
        several
        value={mine}
        onChange={(now) => {
          for (const { id } of its) if (now.includes(id) !== mine.includes(id)) onChange(id, now.includes(id))
        }}
      >
        {lines(its, right, off, some)}
      </MenuSection>
    )
  }
  const last = choices.filter(({ id }) => id === NONE)
  return (
    <>
      {groups.map((group) => section(named.filter((choice) => choice.group === group), group ?? '', group === undefined ? { label } : { title: group }))}
      {more}
      {named.length > 0 && last.length > 0 && <MenuRule />}
      {last.length > 0 && section(last, NONE, { label: last[0]?.name ?? label })}
    </>
  )
}

// ---------- One condition for each kind ----------

export function conditionBy(filter: Filter, by: FilterBy): Condition {
  return filter.find((condition) => condition.by === by) ?? { by, is: true, any: [] }
}

export function withCondition(filter: Filter, now: Condition): Filter {
  // "is not" stays also while nothing is ticked yet, or the first tick would mean "is".
  const isEmpty = now.any.length === 0 && now.is
  if (!filter.some(({ by }) => by === now.by)) return isEmpty ? filter : [...filter, now]
  return filter.flatMap((condition) => (condition.by === now.by ? (isEmpty ? [] : [now]) : [condition]))
}
