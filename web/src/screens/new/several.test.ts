import { expect, test } from 'vitest'
import type { LabelView } from '../../wire/LabelView.ts'
import type { ListPreview } from '../../wire/ListPreview.ts'
import { emptyDraft } from './draft.ts'
import { depthOf, initialTicks, resolveTicks, ticksToSaved, toCreateMany, toggleTick } from './several.ts'

const item = (title: string, more: Partial<ListPreview['line']> = {}, duplicates: string[] = []): ListPreview => ({
  line: { title, text: '', under: null, ticked: false, ...more },
  duplicates,
})

const labels: readonly LabelView[] = [
  { id: 1, team: null, group: null, pick_one: false, name: 'By keyboard', color: 'acc' },
  { id: 2, team: 'TST', group: 'Size', pick_one: true, name: 'Small', color: 'done' },
]

test('ticked lines start unticked, along with parts under them, and parent-part toggling cascades', () => {
  const lines = [
    item('Parent A'),
    item('Part A1', { under: 0 }),
    item('Part A1a', { under: 1 }),
    item('Done parent', { ticked: true }),
    item('Part of done parent', { under: 3 }),
    item('Part already done', { under: 0, ticked: true }),
  ]

  expect(lines.map((_, i) => depthOf(lines, i))).toEqual([0, 1, 2, 0, 1, 1])

  const start = initialTicks(lines)
  expect(start).toEqual([true, true, true, false, false, false])

  // Unticking a parent unticks every part below it.
  const offParent = toggleTick(lines, start, 0, false)
  expect(offParent).toEqual([false, false, false, false, false, false])

  // Ticking a nested part ticks its parents above it, without ticking siblings or children.
  const onDeep = toggleTick(lines, offParent, 2, true)
  expect(onDeep).toEqual([true, true, true, false, false, false])

  // Ticking a part under a done parent ticks that parent too.
  const onUnderDone = toggleTick(lines, start, 4, true)
  expect(onUnderDone).toEqual([true, true, true, true, true, false])

  // Kept and read again, the part beside it stays as unticked as it was.
  const done = [item('Done parent', { ticked: true }), item('One', { under: 0 }), item('Other', { under: 0 })]
  const onlyOne = toggleTick(done, initialTicks(done), 1, true)
  expect(resolveTicks(done, ticksToSaved(done, onlyOne))).toEqual([true, true, false])
})

test('toCreateMany sends only ticked lines, remaps under, and lets the core inherit parent fields on parts', () => {
  const lines = [
    item('Skipped', { ticked: true }),
    item('First parent', { text: 'Details for parent' }),
    item('Skipped part', { under: 1, ticked: true }),
    item('Kept part', { text: 'Part notes', under: 1 }),
    item('Grandchild', { under: 3 }),
    item('Second parent'),
  ]
  const draft = {
    ...emptyDraft('d', { team: 'TST', project: 7, priority: 2, parent: 'TST-9' }),
    status: 12,
    labels: [1, 2],
    owners: ['agent-a'],
    dueOn: '2026-12-31',
    files: [{ sha: 'a'.repeat(64), name: 'spec.txt' }],
  }

  const { issues, under } = toCreateMany(lines, initialTicks(lines), draft, labels, [])
  expect(issues.map(({ title }) => title)).toEqual(['First parent', 'Kept part', 'Grandchild', 'Second parent'])
  expect(under).toEqual([null, 0, 1, null])

  // Top-level lines carry team, project, priority and any outer parent.
  expect(issues[0]).toMatchObject({
    team: 'TST', project: 7, priority: 2, parent: 'TST-9', status: 12,
    description: 'Details for parent', labels: ['By keyboard', 'Size › Small'], owners: ['agent-a'], due_on: '2026-12-31',
  })
  expect(issues[3]).toMatchObject({ team: 'TST', project: 7, priority: 2, parent: 'TST-9' })

  // Parts leave team, project, priority and parent unset for the core, while keeping shared choices.
  expect(issues[1]).toMatchObject({
    team: null, project: null, priority: 0, parent: null, status: 12,
    description: 'Part notes', labels: ['By keyboard', 'Size › Small'], owners: ['agent-a'], due_on: '2026-12-31',
  })
  expect(issues[2]).toMatchObject({ team: null, project: null, priority: 0, parent: null, status: 12 })
})

test('saved ticks follow a line’s words when lines are added or edited, not its index', () => {
  const before = [
    item('First'),
    item('Second'),
    item('Already done', { ticked: true }),
  ]
  // Untick First, tick Already done.
  const picked = [false, true, true]
  const saved = ticksToSaved(before, picked)
  expect(saved).toEqual({ on: ['1 Already done'], off: ['1 First'] })
  expect(resolveTicks(before, saved)).toEqual(picked)

  // Adding a new line at the top keeps First unticked and Already done ticked.
  const withAdded = [item('Inserted above'), ...before]
  expect(resolveTicks(withAdded, saved)).toEqual([true, false, true, true])

  // Renaming First means the old untick no longer matches the edited line.
  const renamed = [item('First, rewritten'), item('Second'), item('Already done', { ticked: true })]
  expect(resolveTicks(renamed, saved)).toEqual([true, true, true])
})
