import { daysTo } from '../../parts/days.ts'
import type { PlannedProject } from '../planning/made-of.ts'

/** One that is over holds nobody back any more. */
const isOver = ({ project: { state } }: PlannedProject) => state === 'completed' || state === 'canceled'

/** The projects that this one still waits for. */
export function waitsFor({ waits_for }: PlannedProject, others: readonly PlannedProject[]): PlannedProject[] {
  return others.filter((one) => waits_for.includes(one.project.id) && !isOver(one))
}

/** Two projects that would run at the same time, although this one waits for the other. */
export interface Overlap {
  other: PlannedProject
  starts: string
  ends: string
  days: number
}

/** The one that this project would overlap by the most days. Without days nobody can tell. If this
    project goes on by those, none of the others is in its way either. */
export function overlap(planned: PlannedProject, others: readonly PlannedProject[]): Overlap | null {
  const starts = planned.project.starts_on
  if (starts === null || isOver(planned)) return null
  const all = waitsFor(planned, others).flatMap((other): Overlap[] => {
    const ends = other.project.due_on
    const days = ends === null ? 0 : daysTo(ends, starts)
    return ends !== null && days > 0 ? [{ other, starts, ends, days }] : []
  })
  return all.sort((one, two) => two.days - one.days)[0] ?? null
}

/** The months between two days, each with its first day there. */
export function monthsIn(from: string, to: string): string[] {
  const all = [from]
  for (;;) {
    const [year = 0, month = 0] = (all.at(-1) ?? from).split('-').map(Number)
    const next = month === 12 ? `${String(year + 1)}-01-01` : `${String(year)}-${String(month + 1).padStart(2, '0')}-01`
    if (next > to) return all
    all.push(next)
  }
}
