import { expect, test } from 'vitest'
import { atTime, hour, nameOfWaits, waitsSaid, type MacNow, type Waits } from './around.ts'
import { betweenWords } from './screens/between/words.ts'
import { pullSaid } from './screens/crew/pull.ts'
import { sayNews, sayWell, type NewsLine } from './screens/inbox/lines.ts'
import { inMegabytes } from './screens/settings/settings.tsx'

const at = (hours: number, minutes = 0, day = 28) => new Date(2026, 11, day, hours, minutes).getTime()
const now = at(20, 15)
const mac = (is: MacNow['is'], more: Partial<MacNow> = {}): MacNow => ({ is, at: at(18, 52), ...more })
const comment: Waits = { id: '1', is: 'comment', issue: 'TST-14', says: 'Try it', at: now }

test('a time stands inside a sentence, and says the day once it is another one', () => {
  expect(atTime(at(18, 52), now)).toBe('at 6:52 PM')
  expect(atTime(at(18, 52, 27), now)).toBe('yesterday at 6:52 PM')
  expect(hour(at(19), now)).toBe('7 PM')
  expect(hour(at(19, 30), now)).toBe('7:30 PM')
})

test('what is between the phone and the Mac, with nothing, one thing and several that wait', () => {
  expect(betweenWords(mac('here'), 2, now)).toBeNull()
  expect(betweenWords(mac('asleep'), 0, now)).toMatchObject({ title: 'Your Mac was last here at 6:52 PM', more: 'Nothing waits for it', foot: '' })
  expect(betweenWords(mac('asleep'), 1, now)).toMatchObject({ more: '1 thing waits for it', foot: 'It takes it by itself when it is back. You can close the app.' })
  expect(betweenWords(mac('offline'), 2, now)).toMatchObject({ title: 'No internet', more: 'As of 6:52 PM. 2 things wait to be sent' })
  expect(betweenWords(mac('used_up', { until: at(19) }), 1, now)).toMatchObject({ title: 'Nothing new until 7 PM', foot: 'It goes out after 7 PM, as soon as Nonlinear is open.' })
})

test('what waits says so at its own place, and a no as well', () => {
  expect(waitsSaid(comment, mac('here'))).toBe('Your comment waits for your Mac')
  expect(waitsSaid(comment, mac('offline'))).toBe('Your comment waits to be sent')
  expect(waitsSaid({ ...comment, refused: 'No.' }, mac('here'))).toBe('Your comment wasn’t taken')
  expect(waitsSaid({ ...comment, is: 'answer', to: 'agent-a' }, mac('asleep'))).toBe('Waiting for your Mac')
  expect(nameOfWaits({ ...comment, is: 'answer', to: 'agent-a' })).toBe('Your answer to agent-a')
})

test('the lines of the Inbox', () => {
  const line = (kind: NewsLine['kind']): NewsLine => ({ id: 1, at: now, kind, issue: 'TST-1', by: 'agent-a', text: null, pull: 27, count: 1, read_at: null })
  expect(sayNews(line('answered_you'))).toBe('agent-a answered you')
  expect(sayNews(line('pull_merged'))).toBe('Pull request 27 is merged')
  expect(sayWell([line('finished'), line('checked'), line('pull_merged')])).toBe('2 finished, 1 pull request merged')
  expect(sayWell([line('pull_merged'), line('pull_merged')])).toBe('2 pull requests merged')
})

test('of a pull request the checks say the most, and then what waits for an answer', () => {
  const pull = { repo: 'somebody/something', number: 1, state: 'open', from_outside: false } as const
  expect(pullSaid(pull, undefined).says).toBe('open')
  expect(pullSaid(pull, { checks: { passed: 5, failed: 1, running: 0 }, comments: 2 })).toEqual({ says: '1 of 6 checks failed', color: 'stuck' })
  expect(pullSaid(pull, { checks: { passed: 6, failed: 0, running: 0 } }).says).toBe('every check passed')
  expect(pullSaid(pull, { comments: 2 }).says).toBe('2 comments to answer')
  expect(pullSaid({ ...pull, state: 'merged' }, { comments: 2 }).says).toBe('merged')
})

test('how much is kept', () => {
  expect(inMegabytes(3_140_000)).toBe('3.1\u00a0MB')
})
