import type { SetFor } from '../wire/SetFor.ts'
import type { WhoChecks } from '../wire/WhoChecks.ts'
import type { WhoChecksLine } from '../wire/WhoChecksLine.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'

// "Who checks an agent's work", line by line, as the server keeps it: the team's own line is
// always there, and a project or a type of work can have another choice. An edit names one line.

/** The four choices, in the order of the page, by the words of the page. */
export const whoChoices = [
  { id: 'other_kind', name: 'Different model if available' },
  { id: 'any_other', name: 'Any other agent' },
  { id: 'owner', name: 'Only me' },
  { id: 'nobody', name: 'No review' },
] as const satisfies readonly { id: WhoChecks; name: string }[]

export const whoName = (who: WhoChecks): string => whoChoices.find(({ id }) => id === who)?.name ?? who

/** Which line it is: a project or the whole team, a type of work or every type. */
export interface Place {
  project: number | null
  type: string | null
}

export const isSamePlace = (one: Place, other: Place): boolean => one.project === other.project && one.type === other.type

/** A line as an edit names it. Without `issues` there is no such line. */
export interface WrittenLine extends Place {
  issues: WhoChecks | null
  pulls: WhoChecks | null
}

/** What a team has in a place now, as an edit expects to find it. */
export function lineNow(lines: readonly WhoChecksLine[], place: Place): WrittenLine {
  const there = lines.find((line) => isSamePlace(line, place))
  if (there) return { project: there.project, type: there.type, issues: there.issues, pulls: there.pulls }
  // The team's own line is always there. Without a choice it has the first one.
  const isOwn = place.project === null && place.type === null
  return { ...place, issues: isOwn ? 'other_kind' : null, pulls: null }
}

const isChoice = (value: unknown): value is WhoChecks => whoChoices.some(({ id }) => id === value)

/** Reads what an edit or a refusal says of one line. Nothing if it is no line. */
export function asLine(value: JsonValue | undefined): WrittenLine | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const { project = null, type = null, issues = null, pulls = null } = value
  if (project !== null && typeof project !== 'number') return undefined
  if (type !== null && typeof type !== 'string') return undefined
  if (issues !== null && !isChoice(issues)) return undefined
  if (pulls !== null && !isChoice(pulls)) return undefined
  return { project, type, issues, pulls }
}

/** The lines with one of them set, or taken away, in the order that the server gives them: the
    team, its types by name, then each project by its name with its types. `names` are the
    names of the projects, by their numbers. */
export function withLine(lines: readonly WhoChecksLine[], to: WrittenLine, names: ReadonlyMap<number, string> = new Map()): WhoChecksLine[] {
  const rest = lines.filter((line) => !isSamePlace(line, to))
  const isOwn = to.project === null && to.type === null
  const issues = to.issues ?? (isOwn ? 'other_kind' : null)
  if (issues === null) return rest
  const all = [...rest, { project: to.project, type: to.type, issues, pulls: to.pulls }]
  return all.sort(inOrder(names))
}

/** The team, its types by name, then each project by its name with its types. */
export function inOrder(names: ReadonlyMap<number, string>) {
  const nameOf = (project: number | null) => (project === null ? '' : (names.get(project) ?? '').toLowerCase())
  return (one: Place, other: Place): number =>
    Number(one.project !== null) - Number(other.project !== null)
    || (nameOf(one.project) < nameOf(other.project) ? -1 : Number(nameOf(one.project) > nameOf(other.project)))
    || (one.project ?? 0) - (other.project ?? 0)
    || Number(one.type !== null) - Number(other.type !== null)
    || ((one.type ?? '') < (other.type ?? '') ? -1 : Number((one.type ?? '') > (other.type ?? '')))
}

/** Who checks for a project and a type of work, and which line says so. The nearest counts: the
    type in this project, the project, the type in the team, the team. The core decides this, in
    `proof::who_checks`. This is the same for the page, which shows it before anything is saved. */
export function nearest(lines: readonly WhoChecksLine[], { project, type }: Place): { who: WhoChecks; from: SetFor } {
  const at = (place: Place) => lines.find((line) => isSamePlace(line, place))
  const tries: readonly [SetFor, Place | undefined][] = [
    ['type_in_project', project !== null && type !== null ? { project, type } : undefined],
    ['project', project !== null ? { project, type: null } : undefined],
    ['type', type !== null ? { project: null, type } : undefined],
    ['team', { project: null, type: null }],
  ]
  for (const [from, place] of tries) {
    const line = place && at(place)
    if (line) return { who: line.issues, from }
  }
  return { who: 'other_kind', from: 'team' }
}

/** A line in a few words, for whoever has to decide between two of them: "Only me", or with
    its place "Website: Only me". Nothing of its own: "no line". */
export function lineInWords(line: WrittenLine, names: ReadonlyMap<number, string> = new Map()): string {
  const project = line.project === null ? undefined : (names.get(line.project) ?? 'a project')
  const place = line.type !== null && project !== undefined ? `${line.type} in ${project}: ` : line.type !== null ? `${line.type}: ` : project !== undefined ? `${project}: ` : ''
  if (line.issues === null) return `${place}no line`
  const pulls = line.pulls === null ? '' : `, pull requests: ${whoName(line.pulls)}`
  return `${place}${whoName(line.issues)}${pulls}`
}
