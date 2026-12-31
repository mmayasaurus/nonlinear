import type { CrewView } from '../../wire/CrewView.ts'
import type { Flag } from '../../wire/Flag.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { Known } from '../issues/view.ts'
import type { Choices, CrewNow } from './props.ts'

/** The issue of this page as the one row of a list, and what its numbers mean. The question
    before a status ends a claim is the one of the list and the board, and that takes rows. */
export function asRow(issue: IssueView, flags: readonly Flag[], choices: Choices, crew: readonly CrewNow[]): { row: IssueRow; known: Known } {
  const inGroup = ({ group, name }: { group: string | null; name: string }) => (group === null ? name : `${group} › ${name}`)
  const subs = issue.links.filter(({ kind }) => kind === 'child')
  const row: IssueRow = {
    id: issue.id,
    team: issue.team,
    title: issue.title,
    status: choices.statuses.find(({ name }) => name === issue.status)?.id ?? 0,
    status_kind: issue.status_kind,
    status_since: issue.status_since,
    priority: issue.priority,
    type: issue.type,
    area: issue.area,
    project: issue.project,
    ...(issue.milestone && { milestone: issue.milestone.id }),
    parent: issue.parent,
    labels: choices.labels.filter((label) => issue.labels.includes(inGroup(label))).map(({ id }) => id),
    owners: issue.owners,
    claim: issue.claim,
    flags: [...flags],
    done_means: [issue.done_means.filter(({ met_at }) => met_at !== null).length, issue.done_means.length],
    children: [subs.filter(({ open }) => !open).length, subs.length],
    files: issue.attachments.length,
    comments: issue.comments.length,
    pulls: issue.pulls.map(({ repo, number, state, from_outside, status }) => ({ repo, number, state, from_outside, ...(status && { status }) })),
    pulls_in_all: issue.pulls.length,
    starts_on: issue.starts_on,
    began_at: issue.began_at,
    blocked_by: issue.links.filter(({ kind }) => kind === 'blocked_by').map(({ issue }) => issue),
    due_on: issue.due_on,
    order: 0,
    outside: issue.outside,
    created_by: issue.created_by,
    created_at: issue.created_at,
    updated_at: issue.updated_at,
    finished_at: issue.finished_at,
  }
  // Of its team only what the question asks about: the statuses.
  const team: TeamView = { id: 0, prefix: issue.team, name: issue.team, statuses: [...choices.statuses], related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: issue.who_checks.who, pulls: null }], repos: [] }
  const known: Known = {
    teams: [team],
    projects: [...choices.projects],
    labels: [...choices.labels],
    crew: crew.map(({ name, portrait, onShift }, id): CrewView => ({ id, name, family: '', portrait, strengths: '', account: null, teams: [issue.team], teams_in_trash: [], on_shift: onShift })),
  }
  return { row, known }
}
