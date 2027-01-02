import type { ReviewNumber } from '../wire/ReviewNumber.ts'
import type { Reviewers } from '../wire/Reviewers.ts'
import type { TeamView } from '../wire/TeamView.ts'
import type { WhoChecksLine } from '../wire/WhoChecksLine.ts'
import { inOrder, isSamePlace, type Place } from './who-checks.ts'

// How many reviews a change goes through before its pull request, for a project or a type of work.
// The core decides this, in `Reviewers::for_issue`. This is the same for the page, which shows it
// before anything is saved. Who reviews stands in the team's list, or in the project's own.

export const reviewsName = (count: number) => (count === 0 ? 'No review' : count === 1 ? '1 review' : `${String(count)} reviews`)

type Lists = Pick<TeamView, 'reviewers'>
type OfTeam = Pick<TeamView, 'reviewers' | 'who_checks'>

const ruleOf = ({ reviewers }: Lists, project: number | null) => reviewers?.rules.find((one) => one.project === project)
const asks = (rule: { on: boolean; count: number } | undefined) => (rule?.on ? rule.count : 0)

/** Whether anything is reviewed before its pull request here. With reviews off, no number counts. */
export const areOn = (team: OfTeam, project: number | null): boolean =>
  (ruleOf(team, null)?.on ?? false) || (project !== null && (ruleOf(team, project)?.on ?? false))

/** Whether a project has a list of its own. Its number stands there then. */
export const hasOwnList = (team: Lists, { project, type }: Place): boolean => project !== null && type === null && ruleOf(team, project) !== undefined

const written = ({ reviewers }: OfTeam, place: Place) => reviewers?.numbers?.find((one) => isSamePlace(one, place))?.count

/** The number that is set in a place itself. Nothing if it goes by what is above it. */
export function numberAt(team: OfTeam, place: Place): number | undefined {
  if (!areOn(team, place.project)) return undefined
  const own = hasOwnList(team, place) ? asks(ruleOf(team, place.project)) : undefined
  // "No review" for pull requests, chosen before there were numbers, still means none.
  return written(team, place) ?? own ?? (isLine(place) && team.who_checks.some((one) => isSamePlace(one, place) && one.pulls === 'nobody') ? 0 : undefined)
}

const isLine = ({ project, type }: Place) => project !== null || type !== null

/** The number that a place would have without one of its own. */
export function numberAbove(team: OfTeam, { project, type }: Place) {
  if (!areOn(team, project)) return { count: 0, from: 'the team' }
  if (project !== null && type !== null) {
    const byProject = numberAt(team, { project, type: null })
    if (byProject !== undefined) return { count: byProject, from: 'the project' }
    const byType = numberAt(team, { project: null, type })
    if (byType !== undefined) return { count: byType, from: 'the type of work' }
  }
  return { count: asks(ruleOf(team, null)), from: 'the team' }
}

/** The setting with another number in one place, or with none of its own there. */
export function withNumber(team: Lists, { project, type }: Place, count: number | undefined): Reviewers | null {
  const { rules, numbers = [] } = team.reviewers ?? { rules: [] }
  const rest = numbers.filter((one) => !isSamePlace(one, { project, type }))
  if (count !== undefined && hasOwnList(team, { project, type })) {
    return asSaved(rules.map((rule) => (rule.project === project ? { ...rule, on: count > 0, count: count || rule.count } : rule)), rest)
  }
  return asSaved(rules, count === undefined ? rest : [...rest, { project, type, count }])
}

const asSaved = (rules: Reviewers['rules'], numbers: ReviewNumber[]): Reviewers | null =>
  rules.length || numbers.length ? { rules, ...(numbers.length > 0 && { numbers }) } : null

/** An exception as the page shows it: a line of who checks, a number of reviews, or both. */
export type Exception = Place & { issues: WhoChecksLine['issues'] | null; pulls: WhoChecksLine['pulls'] }

/** Every project and type of work that differs from its team, in the order of who checks. */
export function exceptionsOf(team: OfTeam, names: ReadonlyMap<number, string>): Exception[] {
  const lines: Exception[] = team.who_checks.filter(isLine)
  const more = (team.reviewers?.numbers ?? [])
    .filter((one) => (one.project === null || names.has(one.project)) && !lines.some((line) => isSamePlace(line, one)))
    .map(({ project, type }) => ({ project, type, issues: null, pulls: null }))
  return more.length ? [...lines, ...more].sort(inOrder(names)) : lines
}
