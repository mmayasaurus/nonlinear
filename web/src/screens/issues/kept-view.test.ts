import { expect, test } from 'vitest'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { viewFrom } from './kept-view.ts'
import { usualView, type View } from './view.ts'

const chosen: View = {
  v: usualView.v,
  filter: [{ by: 'priority', is: true, any: [1, 2] }, { by: 'who', is: false, any: [null, 'agent-a'] }],
  groupBy: { labels: 'Size' }, sortBy: 'due', show: ['number', 'labels'], finished: 'all', layout: 'board',
}

const asKept = (view: View) => JSON.parse(JSON.stringify(view)) as Record<string, JsonValue>

test('a view comes back as it was kept', () => {
  const waiting: View = { ...chosen, layout: 'table', snoozed: 'only', sortBy: 'in_status', show: ['in_status'], filter: [{ by: 'in_status', is: true, any: [7] }] }
  const own: View = { ...chosen, groupBy: 'own 3', sortBy: 'own 4', filter: [{ by: 'own 1', is: true, any: [0, 'false'] }] }
  expect(viewFrom(asKept(own))).toEqual(own)
  expect(viewFrom(asKept(waiting))).toEqual(waiting)
  expect(viewFrom(asKept(chosen))).toEqual(chosen)
  expect(viewFrom({ ...asKept(chosen), groupBy: { labels: null } }).groupBy).toEqual({ labels: null })
})

test('nothing kept, or nothing that can be read, is the usual view', () => {
  for (const kept of [null, 'board', 7, [], {}]) expect(viewFrom(kept)).toEqual(usualView)
})

test('only what this version can’t read is as usual, and the rest stays', () => {
  const later = {
    filter: [
      { by: 'in_status', is: false, any: [7] }, { by: 'mood', is: true, any: ['good'] },
      { by: 'due', is: true, any: ['today', 'this year'] }, { by: 'status', is: 'yes', any: [] },
    ],
    groupBy: 'mood', sortBy: 'title', show: ['mood', 'comments', 'number'], finished: 'some', layout: 'other',
  }
  expect(viewFrom(later)).toEqual({
    ...usualView, filter: [{ by: 'due', is: true, any: ['today'] }], sortBy: 'title', show: ['number', 'comments'],
  })
})
