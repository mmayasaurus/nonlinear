import { expect, test } from 'vitest'
import { nothingKnown, type Known } from '../issues/view.ts'
import type { Effect, RuleCondition, RuleDraft, RuleView } from './made-of.ts'
import { circleSaid, clashOf, clashSaid, isForOutside, plainly, ruleSaid } from './words.ts'

const known: Known = {
  ...nothingKnown,
  teams: [{ id: 2, prefix: 'WEB', name: 'Website', statuses: [], related_by_name: false, proof_rules: {}, who_checks: [], repos: [] }],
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
  expect(said([not('filed_by', 'outside')], { comment: 'Thanks' })).toBe('If it came from the team, it gets a comment.')
  expect(said([], goes('To do'))).toBe('Every issue goes to To do.')
})

test('what somebody chose stands out, and what is gone is said', () => {
  expect(ruleSaid({ only_if: [when('type', 'chore')], then: [goes('To do')] }, known).filter(({ isChosen }) => isChosen).map(({ text }) => text)).toEqual(['chore', 'To do'])
  expect(said([when('label', 99)], { set: { field: 'project', to: 99 } })).toBe('If the label is an unavailable item, it goes to an unavailable item.')
})

test('a grouped label keeps its group name in both conditions and effects', () => {
  expect(said([when('label', 5)], { set: { field: 'labels', to: { add: [6], remove: [] } } })).toBe(
    'If the label is Kind › Bug, it gets the label Area › Bug.',
  )
})

const rule = (id: number, only_if: readonly RuleCondition[], then: Effect[], on = true): RuleView => ({ id, name: `Rule ${String(id)}`, only_if, then, on, times: 0, switched_off: null })
const draft = (only_if: readonly RuleCondition[], then: Effect[], more: Partial<RuleDraft> = {}): RuleDraft => ({ id: null, name: '', only_if, then, before: null, from: null, ...more })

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
  expect(clash && clashSaid(clash, known)).toEqual({ what: '“Rule 2” sets the priority, too', why: 'When both match, it runs first and sets “High” instead of “Urgent”.' })
  // Once it stands above that one, it wins itself.
  expect(clashOf(rules, { ...now, before: 2 })).toBeNull()
  // One that is changed goes by its own place.
  expect(clashOf([...rules, rule(3, [], [])], { ...now, id: 3 })?.rule.id).toBe(2)
  expect(clashOf([rule(3, [], []), ...rules], { ...now, id: 3 })).toBeNull()
  // What the first one sets for every issue, the second one never changes.
  expect(clashOf([rule(3, [], [priority(1)]), ...rules], now)).toBeNull()
})

test('a team and a status are both a place to go to', () => {
  const clash = clashOf([rule(1, [], [{ to_team: 'WEB' }])], draft([], [goes('To do')]))
  expect(clash && clashSaid(clash, known)).toEqual({ what: '“Rule 1” sets the destination, too', why: 'When both match, it runs first and sets “Website” instead of “To do”.' })
})

test('nothing is said about rules that are never in each other’s way', () => {
  const bugs = [when('type', 'bug')]
  expect(clashOf([rule(1, bugs, [priority(2)], false)], draft(bugs, [priority(1)]))).toBeNull()
  expect(clashOf([rule(1, bugs, [priority(1)])], draft(bugs, [priority(1)]))).toBeNull()
  expect(clashOf([rule(1, bugs, [label])], draft(bugs, [label]))).toBeNull()
  expect(clashOf([rule(1, bugs, [priority(2)])], draft([when('type', 'docs')], [priority(1)]))).toBeNull()
  expect(clashOf([rule(1, [not('type', 'bug')], [priority(2)])], draft(bugs, [priority(1)]))).toBeNull()
  expect(clashOf([rule(1, [when('filed_by', 'crew agent-a')], [priority(2)])], draft([when('filed_by', 'outside')], [priority(1)]))).toBeNull()
  // These can both be meant.
  expect(clashOf([rule(1, [when('filed_by', 'crew agent-a')], [priority(2)])], draft([when('filed_by', 'agents')], [priority(1)]))).not.toBeNull()
  expect(clashOf([rule(1, [when('label', 4)], [priority(2)])], draft([when('label', 5)], [priority(1)]))).not.toBeNull()
  expect(clashOf([rule(1, [not('type', 'docs')], [priority(2)])], draft(bugs, [priority(1)]))).not.toBeNull()
})

test('two rules clash only if one issue can match every condition of both', () => {
  const table: readonly [string, readonly RuleCondition[], readonly RuleCondition[], boolean][] = [
    // Single-valued open-domain fields: type, area, project.
    ...([
      ['type', 'bug', 'docs', 'chore'],
      ['area', 'core', 'web', 'api'],
      ['project', 1, 2, 3],
    ] as const).flatMap(([by, a, b, c]): [string, readonly RuleCondition[], readonly RuleCondition[], boolean][] => [
      [`${by}: is [a] vs is [a]`, [when(by, a)], [when(by, a)], true],
      [`${by}: is [a] vs is [b]`, [when(by, a)], [when(by, b)], false],
      [`${by}: is [a, b] vs is [b, c]`, [when(by, a, b)], [when(by, b, c)], true],
      [`${by}: is [a, b] vs is [c]`, [when(by, a, b)], [when(by, c)], false],
      [`${by}: is [a] vs isn’t [a]`, [when(by, a)], [not(by, a)], false],
      [`${by}: is [a] vs isn’t [b]`, [when(by, a)], [not(by, b)], true],
      [`${by}: is [a, b] vs isn’t [a]`, [when(by, a, b)], [not(by, a)], true],
      [`${by}: is [a, b] vs isn’t [a, b]`, [when(by, a, b)], [not(by, a, b)], false],
      [`${by}: is [a, b] vs isn’t [a, b, c]`, [when(by, a, b)], [not(by, a, b, c)], false],
      [`${by}: isn’t [a] vs isn’t [a]`, [not(by, a)], [not(by, a)], true],
      [`${by}: isn’t [a] vs isn’t [b]`, [not(by, a)], [not(by, b)], true],
      [`${by}: isn’t [a, b] vs isn’t [c]`, [not(by, a, b)], [not(by, c)], true],
    ]),

    // Priority: single-valued closed 5-element domain {0, 1, 2, 3, 4}.
    ['priority: is [1] vs is [1]', [when('priority', 1)], [when('priority', 1)], true],
    ['priority: is [1] vs is [2]', [when('priority', 1)], [when('priority', 2)], false],
    ['priority: is [1, 2] vs is [2, 3]', [when('priority', 1, 2)], [when('priority', 2, 3)], true],
    ['priority: is [1, 2] vs is [3, 4]', [when('priority', 1, 2)], [when('priority', 3, 4)], false],
    ['priority: is [1] vs isn’t [1]', [when('priority', 1)], [not('priority', 1)], false],
    ['priority: is [1] vs isn’t [2]', [when('priority', 1)], [not('priority', 2)], true],
    ['priority: is [1, 2] vs isn’t [1]', [when('priority', 1, 2)], [not('priority', 1)], true],
    ['priority: is [1, 2] vs isn’t [1, 2]', [when('priority', 1, 2)], [not('priority', 1, 2)], false],
    ['priority: is [1, 2] vs isn’t [1, 2, 3]', [when('priority', 1, 2)], [not('priority', 1, 2, 3)], false],
    ['priority: isn’t [1] vs isn’t [2]', [not('priority', 1)], [not('priority', 2)], true],
    ['priority: isn’t [1, 2] vs isn’t [3, 4] (0 still fits)', [not('priority', 1, 2)], [not('priority', 3, 4)], true],
    ['priority: isn’t [0, 1, 2] vs isn’t [3, 4] (all five excluded)', [not('priority', 0, 1, 2)], [not('priority', 3, 4)], false],
    ['priority: isn’t [0, 1, 2, 3, 4] vs empty', [not('priority', 0, 1, 2, 3, 4)], [], false],

    // Label: multi-valued set of labels.
    ['label: is [4] vs is [4]', [when('label', 4)], [when('label', 4)], true],
    ['label: is [4] vs is [5]', [when('label', 4)], [when('label', 5)], true],
    ['label: is [4, 5] vs is [6]', [when('label', 4, 5)], [when('label', 6)], true],
    ['label: is [4] vs isn’t [4]', [when('label', 4)], [not('label', 4)], false],
    ['label: is [4] vs isn’t [5]', [when('label', 4)], [not('label', 5)], true],
    ['label: is [4, 5] vs isn’t [4]', [when('label', 4, 5)], [not('label', 4)], true],
    ['label: is [4, 5] vs isn’t [4, 5]', [when('label', 4, 5)], [not('label', 4, 5)], false],
    ['label: is [4, 5] vs isn’t [4, 5, 6]', [when('label', 4, 5)], [not('label', 4, 5, 6)], false],
    ['label: isn’t [4] vs isn’t [4]', [not('label', 4)], [not('label', 4)], true],
    ['label: isn’t [4] vs isn’t [5]', [not('label', 4)], [not('label', 5)], true],
    ['label: isn’t [4, 5] vs isn’t [6]', [not('label', 4, 5)], [not('label', 6)], true],

    // Filed by: closed groups owner / outside / agents (which includes every "crew <name>").
    ['filed_by: is [owner] vs is [owner]', [when('filed_by', 'owner')], [when('filed_by', 'owner')], true],
    ['filed_by: is [owner] vs is [outside]', [when('filed_by', 'owner')], [when('filed_by', 'outside')], false],
    ['filed_by: is [crew a] vs is [crew b]', [when('filed_by', 'crew agent-a')], [when('filed_by', 'crew agent-b')], false],
    ['filed_by: is [crew a] vs is [agents]', [when('filed_by', 'crew agent-a')], [when('filed_by', 'agents')], true],
    ['filed_by: is [crew a, owner] vs is [outside, agents]', [when('filed_by', 'crew agent-a', 'owner')], [when('filed_by', 'outside', 'agents')], true],
    ['filed_by: is [crew a] vs isn’t [crew a]', [when('filed_by', 'crew agent-a')], [not('filed_by', 'crew agent-a')], false],
    ['filed_by: is [crew a] vs isn’t [agents]', [when('filed_by', 'crew agent-a')], [not('filed_by', 'agents')], false],
    ['filed_by: is [crew a, crew b] vs isn’t [agents]', [when('filed_by', 'crew agent-a', 'crew agent-b')], [not('filed_by', 'agents')], false],
    ['filed_by: is [crew a, owner] vs isn’t [agents]', [when('filed_by', 'crew agent-a', 'owner')], [not('filed_by', 'agents')], true],
    ['filed_by: is [crew a, owner] vs isn’t [agents, owner]', [when('filed_by', 'crew agent-a', 'owner')], [not('filed_by', 'agents', 'owner')], false],
    ['filed_by: is [agents] vs isn’t [crew a]', [when('filed_by', 'agents')], [not('filed_by', 'crew agent-a')], true],
    ['filed_by: is [agents] vs isn’t [agents]', [when('filed_by', 'agents')], [not('filed_by', 'agents')], false],
    ['filed_by: is [owner, outside] vs isn’t [owner]', [when('filed_by', 'owner', 'outside')], [not('filed_by', 'owner')], true],
    ['filed_by: is [owner, outside] vs isn’t [owner, outside]', [when('filed_by', 'owner', 'outside')], [not('filed_by', 'owner', 'outside')], false],
    ['filed_by: isn’t [owner] vs isn’t [outside]', [not('filed_by', 'owner')], [not('filed_by', 'outside')], true],
    ['filed_by: isn’t [owner, agents] vs is [outside]', [not('filed_by', 'owner', 'agents')], [when('filed_by', 'outside')], true],
    ['filed_by: isn’t [owner, agents] vs isn’t [outside]', [not('filed_by', 'owner', 'agents')], [not('filed_by', 'outside')], false],
    ['filed_by: isn’t [owner, outside] vs isn’t [agents]', [not('filed_by', 'owner', 'outside')], [not('filed_by', 'agents')], false],
    ['filed_by: isn’t [owner, outside] vs isn’t [crew a]', [not('filed_by', 'owner', 'outside')], [not('filed_by', 'crew agent-a')], true],

    // Combined & incomplete conditions.
    ['different fields always overlap', [when('type', 'bug')], [not('priority', 1)], true],
    ['one conflicting field stops the clash', [when('type', 'bug'), when('priority', 1)], [when('type', 'bug'), not('priority', 1)], false],
    ['empty condition asks nothing', [{ by: 'priority', is: false, any: [] }], [when('priority', 1)], true],
  ]

  for (const [name, first, second, shouldClash] of table) {
    // Check both directions: whichever rule stands above, the answer is symmetric.
    expect(clashOf([rule(1, first, [priority(2)])], draft(second, [priority(1)])) !== null, `${name} (forward)`).toBe(shouldClash)
    expect(clashOf([rule(1, second, [priority(2)])], draft(first, [priority(1)])) !== null, `${name} (reverse)`).toBe(shouldClash)
  }
})

test('a circle says which issue, which rule, and after how many times', () => {
  expect(circleSaid({ issue: 'TST-46', team: 'Website', rule: 'Not ours', times: 3 })).toBe(
    'This rule moved TST-46 to Website. The other team’s rule “Not ours” moved it back. After the third time, Nonlinear turned off both rules. TST-46 stayed in Triage for your review.',
  )
  expect(circleSaid({ issue: 'TST-46', team: 'Website', rule: 'Not ours', times: 25 })).toContain('After 25 times, Nonlinear')
})
