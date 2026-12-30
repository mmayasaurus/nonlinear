import { expect, test } from 'vitest'
import { nothingKnown, type Known } from '../issues/view.ts'
import type { Effect, RuleCondition, RuleDraft, RuleView } from './made-of.ts'
import { circleSaid, clashOf, clashSaid, isForOutside, plainly, ruleSaid } from './words.ts'

const known: Known = {
  ...nothingKnown,
  teams: [{ id: 2, prefix: 'WEB', name: 'Website', statuses: [], proof_rules: {}, agents_check: true, repos: [] }],
  projects: [{ id: 1, team: 'TST', name: 'Phone app', goal: '', color: null, state: 'started', priority: 0, labels: [], lead: null, starts_on: null, due_on: null, health: null, agreement: '', orchestrator: null, shown_name: null }],
  labels: [
    { id: 4, team: null, group: null, pick_one: false, name: 'Import', color: 'prog' },
    { id: 5, team: null, group: 'Kind', pick_one: true, name: 'Bug', color: 'stuck' },
    { id: 6, team: null, group: 'Area', pick_one: false, name: 'Bug', color: 'rev' },
  ],
}
const when = (by: RuleCondition['by'], ...any: RuleCondition['any']): RuleCondition => ({ by, is: true, any })
const not = (by: RuleCondition['by'], ...any: RuleCondition['any']): RuleCondition => ({ by, is: false, any })
const priority = (to: number): Effect => ({ set: { field: 'priority', to } })
const project: Effect = { set: { field: 'project', to: 1 } }
const label: Effect = { set: { field: 'labels', to: { add: [4], remove: [] } } }
const owner: Effect = { set: { field: 'owners', to: { add: ['agent-a'], remove: [] } } }
const goes = (to: string): Effect => ({ leave_triage: { to } })
const said = (only_if: RuleCondition[], ...then: Effect[]) => plainly(ruleSaid({ only_if, then }, known))

test('a rule is said in one sentence', () => {
  expect(said([when('type', 'chore'), when('filed_by', 'agents')], goes('To do'))).toBe('If the type is chore and an agent found it, it goes to To do.')
  expect(said([when('label', 4)], project, priority(2))).toBe('If the label is Import, it goes to Phone app with the priority High.')
  expect(said([when('area', 'web')], { to_team: 'WEB' })).toBe('If the area is web, it goes to the team Website.')
  expect(said([when('type', 'bug', 'docs'), not('priority', 1), when('project', 1)], priority(3), label, owner)).toBe(
    'If the type is bug or docs, the priority isn’t Urgent and the project is Phone app, it gets the priority Medium, the label Import and the owner agent-a.',
  )
  expect(said([when('filed_by', 'owner', 'crew agent-a')], goes('Backlog'), project)).toBe('If you filed it or agent-a found it, it goes to Backlog in Phone app.')
  expect(said([not('filed_by', 'outside')], { comment: 'Thanks' })).toBe('If nobody outside sent it, it gets a comment.')
  expect(said([], goes('To do'))).toBe('Whatever it is, it goes to To do.')
})

test('what somebody chose stands out, and what is gone is said', () => {
  expect(ruleSaid({ only_if: [when('type', 'chore')], then: [goes('To do')] }, known).filter(({ isChosen }) => isChosen).map(({ text }) => text)).toEqual(['chore', 'To do'])
  expect(said([when('label', 99)], { set: { field: 'project', to: 99 } })).toBe('If the label is something that is gone, it goes to something that is gone.')
})

test('a grouped label keeps its group name in both conditions and effects', () => {
  expect(said([when('label', 5)], { set: { field: 'labels', to: { add: [6], remove: [] } } })).toBe(
    'If the label is Kind › Bug, it gets the label Area › Bug.',
  )
})

const rule = (id: number, only_if: RuleCondition[], then: Effect[], on = true): RuleView => ({ id, name: `Rule ${String(id)}`, only_if, then, on, times: 0, switched_off: null })
const draft = (only_if: RuleCondition[], then: Effect[], more: Partial<RuleDraft> = {}): RuleDraft => ({ id: null, name: '', only_if, then, before: null, from: null, ...more })

test('a rule is one for what comes from outside if it names that, or leaves nobody else', () => {
  expect(isForOutside([when('filed_by', 'outside')])).toBe(true)
  expect(isForOutside([when('type', 'bug'), { by: 'filed_by', is: true, any: ['agents', 'outside'] }])).toBe(true)
  expect(isForOutside([{ by: 'filed_by', is: false, any: ['owner', 'agents'] }])).toBe(true)
  for (const only_if of [[], [when('filed_by', 'agents')], [{ by: 'filed_by' as const, is: false, any: ['outside'] }], [{ by: 'filed_by' as const, is: false, any: ['owner'] }], [when('type', 'outside')]]) {
    expect(isForOutside(only_if)).toBe(false)
  }
})

test('the rule above wins over the same thing, and it is named', () => {
  const rules = [rule(1, [], [label]), rule(2, [when('label', 4)], [project, priority(2)])]
  const now = draft([when('type', 'bug')], [priority(1), owner])
  const clash = clashOf(rules, now)
  expect(clash?.rule.id).toBe(2)
  expect(clash && clashSaid(clash, known)).toEqual({ what: '“Rule 2” sets the priority, too', why: 'It stands above this one, so it wins: High, not Urgent.' })
  // Once it stands above that one, it wins itself.
  expect(clashOf(rules, { ...now, before: 2 })).toBeNull()
  // One that is changed goes by its own place.
  expect(clashOf([...rules, rule(3, [], [])], { ...now, id: 3 })?.rule.id).toBe(2)
  expect(clashOf([rule(3, [], []), ...rules], { ...now, id: 3 })).toBeNull()
})

test('a team and a status are both a place to go to', () => {
  const clash = clashOf([rule(1, [], [{ to_team: 'WEB' }])], draft([], [goes('To do')]))
  expect(clash && clashSaid(clash, known)).toEqual({ what: '“Rule 1” says where it goes, too', why: 'It stands above this one, so it wins: Website, not To do.' })
})

test('nothing is said about rules that are never in each other’s way', () => {
  const bugs = [when('type', 'bug')]
  expect(clashOf([rule(1, bugs, [priority(2)], false)], draft(bugs, [priority(1)]))).toBeNull()
  expect(clashOf([rule(1, bugs, [priority(1)])], draft(bugs, [priority(1)]))).toBeNull()
  expect(clashOf([rule(1, bugs, [label])], draft(bugs, [label]))).toBeNull()
  expect(clashOf([rule(1, bugs, [priority(2)])], draft([when('type', 'docs')], [priority(1)]))).toBeNull()
  expect(clashOf([rule(1, [when('filed_by', 'crew agent-a')], [priority(2)])], draft([when('filed_by', 'outside')], [priority(1)]))).toBeNull()
  // These can both be meant.
  expect(clashOf([rule(1, [when('filed_by', 'crew agent-a')], [priority(2)])], draft([when('filed_by', 'agents')], [priority(1)]))).not.toBeNull()
  expect(clashOf([rule(1, [when('label', 4)], [priority(2)])], draft([when('label', 5)], [priority(1)]))).not.toBeNull()
  expect(clashOf([rule(1, [not('type', 'bug')], [priority(2)])], draft(bugs, [priority(1)]))).not.toBeNull()
})

test('a circle says which issue, which rule, and after how many times', () => {
  expect(circleSaid({ issue: 'TST-46', team: 'Website', rule: 'Not ours', times: 3 })).toBe(
    'It moved TST-46 to the team Website, and their rule “Not ours” moved it back. After the third time Nonlinear turned both rules off. TST-46 stayed in Triage for you.',
  )
  expect(circleSaid({ issue: 'TST-46', team: 'Website', rule: 'Not ours', times: 25 })).toContain('After 25 times Nonlinear')
})
