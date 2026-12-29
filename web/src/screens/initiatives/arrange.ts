import type { Initiative, PlannedProject } from '../planning/made-of.ts'

/** One line of the roadmap: a goal, or a project that belongs to the goal above it. */
export interface RoadLine {
  /** Stays the same as long as it is the same thing in the same goal. */
  key: string
  deep: number
  goal: Initiative
  /** The project of this line. Nothing on the line of a goal. */
  project: PlannedProject | undefined
  /** All projects of a goal and of the smaller ones below it. Each stands in here once. */
  projects: readonly PlannedProject[]
  isOpen: boolean
  /** Something stands below it, so it can be folded. */
  hasMore: boolean
}

/** The lines in their order: each goal, its own projects, and the smaller goals below it. */
export function roadmap(goals: readonly Initiative[], projects: readonly PlannedProject[], folded: ReadonlySet<number>): RoadLine[] {
  const sorted = [...goals].sort((one, other) => one.position - other.position || one.id - other.id)
  const known = new Map(projects.map((one) => [one.project.id, one]))
  const own = ({ projects: ids }: Initiative) => ids.flatMap((id) => known.get(id) ?? [])
  const below = new Map<number | null, Initiative[]>()
  const ids = new Set(goals.map(({ id }) => id))
  for (const goal of sorted) {
    // The goal above it can be in the trash. This one isn't, so it stands at the top then.
    const parent = goal.parent !== null && ids.has(goal.parent) ? goal.parent : null
    below.set(parent, [...(below.get(parent) ?? []), goal])
  }
  /** No goal comes twice, also if two should stand below each other. */
  const seen = new Set<number>()
  const from = (goal: Initiative, deep: number): { lines: RoadLine[]; projects: PlannedProject[] } => {
    seen.add(goal.id)
    const smaller = (below.get(goal.id) ?? []).flatMap((one) => (seen.has(one.id) ? [] : [from(one, deep + 1)]))
    const all = [...new Set([...own(goal), ...smaller.flatMap((one) => one.projects)])]
    const hasMore = smaller.length > 0 || own(goal).length > 0
    const isOpen = hasMore && !folded.has(goal.id)
    const line: RoadLine = { key: `goal ${String(goal.id)}`, deep, goal, project: undefined, projects: all, isOpen, hasMore }
    const its = own(goal).map((project): RoadLine => ({ key: `goal ${String(goal.id)} project ${String(project.project.id)}`, deep: deep + 1, goal, project, projects: [project], isOpen: false, hasMore: false }))
    return { lines: [line, ...(isOpen ? [...its, ...smaller.flatMap((one) => one.lines)] : [])], projects: all }
  }
  const lines = (below.get(null) ?? []).flatMap((goal) => from(goal, 0).lines)
  // What only goes in a circle has nothing above it that would lead there.
  return [...lines, ...sorted.flatMap((goal) => (seen.has(goal.id) ? [] : from(goal, 0).lines))]
}

export function summed(projects: readonly Pick<PlannedProject, 'all' | 'done'>[]): { all: number; done: number } {
  return { all: projects.reduce((sum, { all }) => sum + all, 0), done: projects.reduce((sum, { done }) => sum + done, 0) }
}
