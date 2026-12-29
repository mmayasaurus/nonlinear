import { expect, test } from 'vitest'
import { emptyDraft, type IssueDraft } from '../../../screens/new/draft.ts'
import { together } from './together.ts'

const untouched = emptyDraft('d2', { team: 'TST', project: 1 })
const back: IssueDraft = { ...emptyDraft('d1', { team: 'TST', project: 2, priority: 1 }), title: 'Show the time', description: 'In the menu bar', labels: [2] }

test('into a draft that nobody touched it comes back as it was', () => {
  expect(together(back, untouched, untouched)).toEqual({ ...back, id: 'd2' })
})

test('what was begun since stays, also without a title', () => {
  const since = { ...untouched, description: 'Something else', status: 3, dueOn: '2027-01-04' }
  expect(together(back, since, untouched)).toEqual({ ...back, id: 'd2', description: 'In the menu bar\n\nSomething else', status: 3, dueOn: '2027-01-04' })
  expect(together(back, { ...untouched, title: 'Another one', labels: [1] }, untouched)).toMatchObject({ title: 'Another one', description: 'Show the time\n\nIn the menu bar', labels: [1], project: 2 })
})

test('in a draft of another team the project, the status and the labels stay as they are there', () => {
  const other = { ...untouched, team: 'WEB', project: null }
  const sent = { ...back, status: 3, owners: ['agent-a'], dueOn: '2027-01-04' }
  expect(together(sent, other, other)).toEqual({ ...sent, id: 'd2', team: 'WEB', project: null, status: other.status, labels: [] })
  expect(together(sent, { ...other, project: 7, status: 12, labels: [8] }, other)).toMatchObject({ project: 7, status: 12, labels: [8], priority: 1 })
})
