import { priorityName } from '../../icons/marks.tsx'
import type { Change } from '../../wire/Change.ts'
import type { InTriage } from './made-of.ts'

// What somebody has chosen for "Take it" and hasn't sent. It is a draft of the issue like the words
// of an answer, so it stays when something else is looked at. A draft is a text, so this is one too.

/** The name of that draft. */
export const TAKE = 'triage take'

/** The fields that can be given in the small window at "Take it". */
export const asked = ['type', 'project', 'priority'] as const
type Asked = (typeof asked)[number]
export type Given = Partial<Pick<InTriage, Asked>>

export interface Taking {
  /** The name of the status that it goes to. `null`: nobody chose one. */
  to: string | null
  given: Given
  /** What stood in those fields when they were chosen. */
  from: Given
}

const nothing: Taking = { to: null, given: {}, from: {} }

function only(some: unknown): Given {
  const all = (typeof some === 'object' && some !== null ? some : {}) as Record<string, unknown>
  return Object.fromEntries(asked.filter((field) => {
    const { [field]: value } = all
    return value === null || typeof value === (field === 'type' ? 'string' : 'number')
  }).map((field) => [field, all[field]]))
}

export function takingIn(text: string | undefined): Taking {
  if (text === undefined) return nothing
  try {
    const one = JSON.parse(text.slice(text.lastIndexOf('\n') + 1)) as Partial<Taking> | null
    return one ? { to: typeof one.to === 'string' ? one.to : null, given: only(one.given), from: only(one.from) } : nothing
  } catch {
    return nothing
  }
}

export const chosenOf = ({ given }: Pick<Taking, 'given'>) => asked.filter((field) => given[field] !== undefined)
export const hasGiven = (taking: Pick<Taking, 'given'>) => chosenOf(taking).length > 0
/** As a draft. Nothing if nobody has chosen anything. */
export const textOfTaking = (taking: Taking): string | null => (taking.to === null && !hasGiven(taking) ? null : JSON.stringify(taking))

const names = { type: 'Type', project: 'Project', priority: 'Priority' } as const
type Projects = readonly { id: number; name: string }[]
function valueSaid(field: Asked, value: string | number | null, projects: Projects): string {
  if (field === 'priority') return typeof value === 'number' ? priorityName(value) : 'nothing'
  return value === null ? 'nothing' : field === 'project' ? (projects.find(({ id }) => id === value)?.name ?? 'another project') : String(value)
}

/** In words, one line for each: "Priority: Low". */
export function takingSaid({ to, given }: Taking, projects: Projects): string {
  return [
    ...asked.flatMap((field) => (given[field] === undefined ? [] : [`${names[field]}: ${valueSaid(field, given[field], projects)}`])),
    ...(to === null ? [] : [`It goes to ${to}`]),
  ].join('\n')
}

/** What came between the choice and now: "Priority is Urgent now. You chose Low before that came." */
export function cameBetween({ given, from }: Taking, issue: InTriage, projects: Projects): string[] {
  return asked.flatMap((field) => {
    const [now, chosen, was] = [issue[field], given[field], from[field]]
    if (chosen === undefined || was === undefined || now === was || now === chosen) return []
    return [`${names[field]} is ${valueSaid(field, now, projects)} now. You chose ${valueSaid(field, chosen, projects)} before that came.`]
  })
}

/** What was given, as changes. `seen`: the issue as it stood when the window opened. */
export const givenChanges = (given: Given, seen: InTriage, now: InTriage): Change[] =>
  asked.flatMap((field): Change[] => {
    const value = given[field]
    return value === undefined || value === now[field] ? [] : [{ field, from: seen[field], to: value }]
  })
