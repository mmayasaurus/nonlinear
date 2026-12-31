import { expect, test } from 'vitest'
import type { LabelView } from '../../wire/LabelView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { crewOf, emptyDraft, intoTeam, isEmpty, oneLine, pastedLines, toNewIssue, withTemplate, type IssueDraft } from './draft.ts'

const status = (id: number, kind: string) => ({ id, name: kind, kind, hidden: false })
const team = (id: number, prefix: string, statuses: TeamView['statuses']): TeamView => ({
  id, prefix, name: prefix, statuses, related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [],
})
const label = (id: number, of: string | null, group: string | null = null): LabelView => ({
  id, team: of, group, pick_one: false, name: `label ${String(id)}`, color: null,
})
const teams = [team(1, 'TST', [status(10, 'backlog'), status(11, 'todo')]), team(2, 'WEB', [status(20, 'todo'), status(21, 'backlog')])]
const labels = [label(1, null), label(2, 'TST'), label(3, 'TST', 'Size')]
const crew = [{ name: 'agent-a', teams: ['TST'], teams_in_trash: [] }, { name: 'agent-b', teams: [], teams_in_trash: [] }, { name: 'agent-c', teams: ['WEB'], teams_in_trash: [] }]
/** The project of the draft below, with one milestone. */
const shop = (milestone: number) => [{ id: 7, milestones: [{ id: milestone, name: 'First' }] }]
const full: IssueDraft = {
  id: 'a', team: 'TST', title: ' Say who has it ', description: 'More\n\nwords', project: 7, parent: 'TST-1', status: 10, priority: 2,
  doneMeans: [{ id: '1', text: ' It is said ' }, { id: '2', text: '  ' }],
  labels: [1, 2], owners: ['agent-a'], startsOn: '2026-12-20', dueOn: '2026-12-31', files: [{ sha: 'abc', name: 'a.csv' }],
}

test('in another team everything that was typed stays, and only what that team doesn’t have goes', () => {
  const moved = intoTeam({ ...full, fields: ['Size=Large'] }, 'WEB', { teams, labels, crew })
  // agent-a only works in TST.
  expect(moved).toEqual({ ...full, fields: ['Size=Large'], team: 'WEB', project: null, status: 21, labels: [1], owners: [] })
  expect(intoTeam(full, 'TST', { teams, labels, crew })).toBe(full)
})

test('a draft is empty only if nobody wrote or attached anything', () => {
  const none = emptyDraft('b', { team: 'TST', project: 7 })
  expect(isEmpty(none)).toBe(true)
  expect(none.project).toBe(7)
  // What was only picked is picked again in a moment. A single letter counts.
  expect(isEmpty({ ...none, priority: 1 })).toBe(true)
  expect(isEmpty({ ...none, title: 'a' })).toBe(false)
  expect(isEmpty({ ...none, description: 'a' })).toBe(false)
  expect(isEmpty({ ...none, doneMeans: [{ id: '1', text: '' }] })).toBe(true)
  expect(isEmpty({ ...none, doneMeans: [{ id: '1', text: 'a' }] })).toBe(false)
  expect(isEmpty({ ...none, files: full.files })).toBe(false)
})

test('the server gets the words without the spaces around them, and labels by their names', () => {
  expect(toNewIssue({ ...full, kind: 'bug', area: 'core', labels: [1, 3], milestone: 5 }, labels, shop(5))).toEqual({
    team: 'TST', title: 'Say who has it', description: 'More\n\nwords', kind: 'bug', area: 'core', priority: 2, project: 7,
    parent: 'TST-1', labels: ['label 1', 'Size › label 3'], done_means: ['It is said'], touches: [], outside: false,
    status: full.status, owners: full.owners, starts_on: full.startsOn, due_on: full.dueOn, files: full.files, milestone: 5,
  })
  // It went to Trash since, and the form doesn’t show it any more.
  expect(toNewIssue({ ...full, milestone: 5 }, labels, shop(6))).not.toHaveProperty('milestone')
})

test('switching templates replaces only untouched defaults and keeps the author’s work', () => {
  const known = { labels, crew: [], projects: [] }
  const one = { id: 1, name: 'First', team: 'TST', shape: {
    title: 'Default', description: 'Steps', kind: 'Defect', priority: 2, project: null, owner: 'owner',
    labels: ['label 2'], done_means: ['First check'], default_for: 'both' as const,
  } }
  const first = withTemplate({ ...full, description: '' }, one, known)
  const edited = { ...first.after, description: 'Steps I wrote' }
  const next = withTemplate(edited, { ...one, id: 2, shape: { ...one.shape, kind: 'Fix', done_means: ['Second check'] } }, known, first)
  expect(next.after).toMatchObject({ title: full.title, description: edited.description, kind: 'Fix', files: full.files, owners: full.owners })
  expect(toNewIssue(next.after, labels, []).done_means).toEqual(['It is said', 'Second check'])
  // Another team can share the project.
  const theirs = { ...known, projects: [{ id: 9, team: 'WEB', partner_teams: ['TST'] }] }
  expect(withTemplate({ ...full, project: null }, { ...one, shape: { ...one.shape, project: 9 } }, theirs as unknown as typeof known).after.project).toBe(9)
  // A milestone picked after the first template belongs to its project.
  const other = withTemplate({ ...edited, milestone: 8 }, one, known, { ...first, before: { ...first.before, project: null } })
  expect(other.after.project).toBeNull()
  expect(other.after.milestone).toBeUndefined()
})

test('a draft with two labels of a pick-one group sends the last choice, in either order', () => {
  const sizes = [...labels, label(4, 'TST', 'Size')].map((one) => ({ ...one, pick_one: one.group === 'Size' }))
  for (const [first, last] of [[3, 4], [4, 3]] as const) {
    const draft = { ...full, labels: [first, 1, last] }
    expect(toNewIssue(draft, sizes, []).labels).toEqual(['label 1', `Size › label ${String(last)}`])
  }
  // The shared label comes first in the menu, but was picked last.
  const mixed = [label(5, null, 'size'), ...sizes]
  expect(toNewIssue({ ...full, labels: [3, 5] }, mixed, []).labels).toEqual(['size › label 5'])
  const bothShared = [...mixed, label(6, null, 'size')]
  expect(toNewIssue({ ...full, labels: [6, 5] }, bothShared, []).labels).toEqual(['size › label 5'])
  expect(toNewIssue({ ...full, team: 'OTH', labels: [6, 5] }, bothShared, []).labels).toHaveLength(2)
})

test('a title is one line, whatever is pasted', () => {
  expect(oneLine('Two\nlines')).toBe('Two lines')
  expect(oneLine('Two \r\n lines\n')).toBe('Two lines ')
  expect(oneLine('one ')).toBe('one ')
  expect(oneLine('two  spaces, \t\n\n  and a line\rmore')).toBe('two  spaces, and a line more')
})

test('a title with a hundred thousand spaces is read at once', () => {
  const spaces = ' '.repeat(100_000)
  const began = performance.now()
  expect(oneLine(`a${spaces}b`)).toBe(`a${spaces}b`)
  expect(oneLine(`a${spaces}\n${spaces}b`)).toBe('a b')
  expect(performance.now() - began).toBeLessThan(200)
})


test('the next draft is in the same team and project, as urgent, and a part of the same issue', () => {
  expect(emptyDraft('b', { team: 'WEB', project: 3, priority: 2 })).toMatchObject({ id: 'b', team: 'WEB', project: 3, priority: 2, title: '', owners: [] })
  expect(emptyDraft('b', { team: 'WEB', project: null }).priority).toBe(0)
  // The draft that was sent can be handed in as it is. Nothing else of it is taken along.
  expect(emptyDraft('b', full)).toEqual(emptyDraft('b', { team: 'TST', project: 7, priority: 2, parent: 'TST-1' }))
})

test('an owner who doesn’t work in the new team is taken off, and whoever sits here stays', () => {
  const draft = { ...full, owners: ['owner', 'agent-a', 'agent-b'] }
  expect(intoTeam(draft, 'WEB', { teams, labels, crew }).owners).toEqual(['owner', 'agent-b'])
  expect(intoTeam(draft, 'TST', { teams, labels, crew }).owners).toEqual(['owner', 'agent-a', 'agent-b'])
  expect(crewOf(crew, 'WEB').map(({ name }) => name)).toEqual(['agent-b', 'agent-c'])
})

test('an agent whose only team is in the trash can’t own an issue in another team', () => {
  const limited = { name: 'agent-a', teams: [], teams_in_trash: ['TST'] }
  expect(crewOf([limited], 'WEB')).toEqual([])
  expect(intoTeam(full, 'WEB', { teams, labels, crew: [limited] }).owners).toEqual([])
})

test('pasted lines are lines, without the signs of a list', () => {
  expect(pastedLines('- One\r\n* Two\n\n3. Three\n- [ ] Four\n[x] Five\n  plain  ')).toEqual(['One', 'Two', 'Three', 'Four', 'Five', 'plain'])
  expect(pastedLines('one line')).toEqual(['one line'])
  expect(pastedLines('1.5 seconds at most\n-5 is too cold')).toEqual(['1.5 seconds at most', '-5 is too cold'])
})
