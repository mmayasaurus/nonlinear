import { daysTo } from '../../parts/days.ts'
import type { PlannedProject } from '../planning/made-of.ts'
import { isOver } from '../planning/words.ts'

/** The projects that this one still waits for. */
export function waitsFor({ waits_for }: PlannedProject, others: readonly PlannedProject[]): PlannedProject[] {
  return others.filter((one) => waits_for.includes(one.project.id) && !isOver(one))
}

/** Two projects that would run at the same time, although this one waits for the other. */
export interface Overlap {
  other: PlannedProject
  starts: string
  ends: string
  /** So far it has to move: until the other one ends. */
  days: number
  /** From which day on both would run: the later of the two starts. */
  from: string
  /** On so many days both would run. It can end before the other one does. */
  together: number
}

/** The one that this project would overlap by the most days. Without days nobody can tell. If this
    project goes on by those, none of the others is in its way either. One that has begun can't begin
    any later, so nothing is said about it. */
export function overlap(planned: PlannedProject, others: readonly PlannedProject[]): Overlap | null {
  const { state, starts_on: starts, due_on } = planned.project
  if (starts === null || state !== 'planned') return null
  const all = waitsFor(planned, others).flatMap((other): Overlap[] => {
    const ends = other.project.due_on
    const days = ends === null ? 0 : daysTo(ends, starts)
    if (ends === null || days <= 0) return []
    const from = other.project.starts_on !== null && other.project.starts_on > starts ? other.project.starts_on : starts
    const to = due_on !== null && due_on > starts && due_on < ends ? due_on : ends
    return [{ other, starts, ends, days, from, together: Math.max(0, daysTo(to, from)) }]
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
