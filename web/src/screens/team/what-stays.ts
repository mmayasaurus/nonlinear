import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Known } from '../issues/view.ts'

/** What issues lose on their way to another team, as `move_to_team` of the core does it: a
    project belongs to one team, and so do most labels. One with the same name and the same group
    there takes the place of the old one. Whoever has an issue loses it if they can't work there. */
export function whatStays(rows: readonly IssueRow[], to: string, { projects, labels, crew }: Pick<Known, 'projects' | 'labels' | 'crew'>) {
  const going = rows.filter(({ team }) => team !== to)
  const unique = (all: readonly string[]) => [...new Set(all)]
  const isThere = (id: number) => {
    const label = labels.find((one) => one.id === id)
    return !label || label.team === null || labels.some((one) => one.team === to && one.group === label.group && one.name.toLowerCase() === label.name.toLowerCase())
  }
  return {
    projects: unique(going.flatMap(({ project }) => projects.find(({ id }) => id === project)?.name ?? [])),
    labels: unique(going.flatMap((row) => row.labels.filter((id) => !isThere(id)).flatMap((id) => labels.find((one) => one.id === id)?.name ?? []))),
    /** The names of those whose claims end. */
    ends: unique(going.flatMap(({ claim }) => {
      const who = crew.find(({ name }) => name === claim?.crew)
      const isLimited = who !== undefined && who.teams.length + who.teams_in_trash.length > 0
      return isLimited && !who.teams.includes(to) ? [who.name] : []
    })),
  }
}
