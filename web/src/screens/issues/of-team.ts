import type { ProjectView } from '../../wire/ProjectView.ts'

/** Whether issues of this team can be in a project: its own team’s, and those of the teams that share it. */
export const isOfTeam = ({ team, partner_teams = [] }: Pick<ProjectView, 'team' | 'partner_teams'>, prefix: string) => team === prefix || partner_teams.includes(prefix)
