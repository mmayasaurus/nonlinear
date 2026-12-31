import type { ProjectView } from '../../wire/ProjectView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { Condition } from '../issues/view.ts'
import type { Which } from '../planning/made-of.ts'

const begun = ['progress', 'review', 'needs_check']
const over = ['canceled', 'duplicate']
const byWhich: Record<Which, { kinds: string[]; is: boolean }> = {
  all: { kinds: over, is: false },
  begun: { kinds: begun, is: true },
  done: { kinds: ['done'], is: true },
  not_begun: { kinds: ['done', ...over, ...begun], is: false },
  open: { kinds: ['done', ...over], is: false },
}

/** The filter that a number of a project goes by, in the statuses of all of its teams. */
export function statusesBehind(which: Which, project: ProjectView, teams: readonly TeamView[]): Condition[] {
  const { kinds, is } = byWhich[which]
  const its = [project.team, ...(project.partner_teams ?? [])]
  const any = teams.flatMap((team) => (its.includes(team.prefix) ? team.statuses.filter(({ kind }) => kinds.includes(kind)).map(({ id }) => id) : []))
  return any.length > 0 ? [{ by: 'status', is, any }] : []
}
