import { dayInWords } from '../../parts/ago.tsx'
import { daysTo } from '../../parts/days.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'

/** One week of a project's line from its beginning to its end. */
export interface Band {
  project: ProjectView
  /** Below each other, if several projects go on at the same time. 0 is the first one. */
  lane: number
  /** Its first column, and over how many it goes. */
  at: number
  days: number
  /** It begins, or ends, in this week. */
  begins: boolean
  ends: boolean
  /** What it says there. In most weeks it says nothing. */
  words: string | null
}

/** Where the lines of projects are in some weeks. A project with only one of its two dates has
    a line of one day. */
export function bandsIn(projects: readonly ProjectView[], from: string, weeks: number, today: string): Band[][] {
  const all: Band[][] = Array.from({ length: weeks }, () => [])
  const dated = projects.flatMap((project) => {
    const { starts_on, due_on } = project
    const to = due_on ?? starts_on
    if (to === null) return []
    // An end before the beginning is no line. The end counts.
    const begin = starts_on === null || starts_on > to ? to : starts_on
    return [{ project, begin, to }]
  })
  dated.sort((one, other) => (one.begin === other.begin ? one.project.id - other.project.id : one.begin < other.begin ? -1 : 1))
  for (const { project, begin, to } of dated) {
    const [first, last] = [daysTo(begin, from), daysTo(to, from)]
    const inside = all.flatMap((_, week) => {
      const [at, end] = [Math.max(0, first - week * 7), Math.min(6, last - week * 7)]
      return at > end ? [] : [{ week, at, days: end - at + 1 }]
    })
    // Words need more than the one day that can be left of it in its last week.
    const tail = inside.at(-1)
    const ending = tail?.days === 1 && inside.length > 1 ? inside.at(-2) : tail
    inside.forEach((part, i) => {
      const says = (day: string, how: string) => `${project.name}, ${how} ${dayInWords(day, today, 'plain')}`
      const hasEnd = project.due_on !== null
      const isFirst = i === 0
      let words: string | null = null
      if (hasEnd && part === ending && last < weeks * 7) words = says(to, 'until')
      else if (isFirst) words = first >= 0 || !hasEnd ? says(begin, 'from') : says(to, 'until')
      const lane = freeLane(all[part.week] ?? [], part)
      all[part.week]?.push({
        project, lane, at: part.at, days: part.days, words,
        begins: first >= part.week * 7, ends: last <= part.week * 7 + 6,
      })
    })
  }
  return all
}

/** The first lane in which nothing else stands on these days. */
function freeLane(week: readonly Band[], { at, days }: Pick<Band, 'at' | 'days'>): number {
  for (let lane = 0; ; lane++) {
    if (!week.some((one) => one.lane === lane && one.at < at + days && at < one.at + one.days)) return lane
  }
}
