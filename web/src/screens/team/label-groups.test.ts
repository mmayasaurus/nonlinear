import { expect, test } from 'vitest'
import type { LabelView } from '../../wire/LabelView.ts'
import { canJoin, groupsOf, renamedGroup } from './label-groups.ts'

const label = (id: number, name: string, group: string | null = null, more: Partial<LabelView> = {}): LabelView => ({ id, name, group, team: 'TST', pick_one: false, color: null, ...more })

test('groups stand by name, and what is in none comes last', () => {
  const all = [label(1, 'Old idea'), label(2, 'small', 'Size', { pick_one: true }), label(3, 'Big', 'Size', { pick_one: true }), label(4, 'Screens', 'Area')]
  expect(groupsOf(all).map(({ name, labels, pickOne }) => [name, labels.map((one) => one.name), pickOne])).toEqual([
    ['Area', ['Screens'], false], ['Size', ['Big', 'small'], true], [null, ['Old idea'], false],
  ])
})

test('a group gets another name at each of its labels, and allows what it did', () => {
  const [size] = groupsOf([label(2, 'Small', 'Size'), label(3, 'Big', 'Size')])
  expect(size && renamedGroup(size, 'How big')).toEqual([
    { what: { label: 3 }, changes: [{ field: 'group', from: 'Size', to: 'How big' }, { field: 'pick_one', from: false, to: false }] },
    { what: { label: 2 }, changes: [{ field: 'group', from: 'Size', to: 'How big' }] },
  ])
})

test('a label is joined only with one that all of its issues can have', () => {
  const all = [label(1, 'Mine'), label(2, 'Other'), label(3, 'Shared', null, { team: null }), label(4, 'I look')]
  const ids = (of: number) => canJoin(all[of - 1] ?? label(0, ''), all, [4]).map(({ id }) => id)
  expect(ids(1)).toEqual([2, 3])
  expect(ids(3)).toEqual([])
})
