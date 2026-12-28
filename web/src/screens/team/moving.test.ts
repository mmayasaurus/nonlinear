import { expect, test } from 'vitest'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { movedInWords } from './move-team.tsx'
import { whatStays } from './what-stays.ts'

const label = (id: number, team: string | null, name: string, group: string | null = null): LabelView => ({ id, team, group, pick_one: false, name, color: null })
const member = (name: string, teams: string[], teams_in_trash: string[] = []) => ({ name, teams, teams_in_trash }) as unknown as CrewView
const known = {
  projects: [{ id: 1, team: 'TST', name: 'Wool' }] as unknown as ProjectView[],
  labels: [label(1, 'TST', 'Dye'), label(2, 'TST', 'Big', 'Size'), label(3, null, 'Everywhere'), label(4, 'WEB', 'dye'), label(5, 'WEB', 'Big')],
  crew: [member('agent-a', []), member('agent-b', ['TST']), member('agent-c', ['TST', 'WEB']), member('agent-d', [], ['OLD'])],
}
const row = (id: string, more: Partial<IssueRow>) => ({ id, team: id.split('-')[0], project: null, labels: [], claim: null, ...more }) as IssueRow
const had = (crew: string) => ({ claim: { crew } }) as Partial<IssueRow>

test('a project stays behind, and a label stays if the other team has none with its name in the same group', () => {
  expect(whatStays([row('TST-1', { project: 1, labels: [1, 2, 3] }), row('TST-2', { project: 1 })], 'WEB', known)).toEqual({ projects: ['Wool'], labels: ['Big'], ends: [] })
})

test('a claim ends only for whoever can’t work in the other team', () => {
  const rows = ['agent-a', 'agent-b', 'agent-c', 'agent-d'].map((name, i) => row(`TST-${String(i + 1)}`, had(name)))
  expect(whatStays(rows, 'WEB', known).ends).toEqual(['agent-b', 'agent-d'])
})

test('an issue that is there already loses nothing', () => {
  expect(whatStays([row('WEB-1', { project: 1, labels: [1], ...had('agent-b') })], 'WEB', known)).toEqual({ projects: [], labels: [], ends: [] })
})

test('what came of it is said with the new number, and with what was lost', () => {
  const moved = (from: string, to: string, more = {}) => ({ from, to, left_project: null, left_labels: [], hidden_status: null, ...more })
  expect(movedInWords({ events: [], issues: [] }, 'Website')).toEqual({ text: 'Nothing had to be moved to Website.' })
  expect(movedInWords({ events: [1], issues: [moved('TST-1', 'WEB-7')] }, 'Website')).toEqual({ text: 'TST-1 is WEB-7 now, in Website.' })
  expect(movedInWords({ events: [1], issues: [moved('TST-1', 'WEB-7', { left_project: 'Wool', left_labels: ['Big'], hidden_status: 'Ideas' })] }, 'Website').note)
    .toBe('Its label “Big” and its project stayed behind. Website hides the status Ideas, so no board shows it.')
  expect(movedInWords({ events: [1, 2], issues: [moved('TST-1', 'WEB-7', { left_labels: ['Big'] }), moved('TST-2', 'WEB-8', { left_labels: ['Big', 'Dye'] })] }, 'Website'))
    .toEqual({ text: '2 issues are in Website now, with new numbers.', note: 'Their labels “Big” and “Dye” stayed behind.' })
})
