import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { Estimates, RunningVote } from '../planning/made-of.ts'
import { VoteRuns } from './running.tsx'

const estimates: Estimates = { scale: 'fibonacci', longer: false, zero: false, split_above: 8 }
const crew = [{ name: 'agent-a', portrait: 'sheep-white' }, { name: 'agent-b', portrait: 'sheep-gray' }, { name: 'agent-c', portrait: 'skein-yellow' }]
const writing = { drafts: {}, write: () => undefined, putAway: () => undefined }
const noop = () => Promise.resolve()

const vote = (shows_at_once: boolean): RunningVote => ({
  id: 3,
  until: null,
  shows_at_once,
  asked: [
    { crew: 'agent-a', has_voted: true, said: { size: 5, why: 'Two screens.' } },
    { crew: 'agent-b', has_voted: true, said: { size: 8, why: '' } },
    { crew: 'agent-c', has_voted: false },
  ],
  mine: null,
})

test('when numbers show at once, each voted agent’s estimate and reason stand in the running vote', () => {
  const html = renderToStaticMarkup(<VoteRuns vote={vote(true)} estimates={estimates} crew={crew} writing={writing} onVote={noop} onEnd={noop} />)
  expect(html).toContain('Estimate </span>5')
  expect(html).toContain('Two screens.')
  expect(html).toContain('Estimate </span>8')
  expect(html).toContain('Not yet')
  expect(html).toContain('Votes are visible as they come in.')
  expect(html).not.toContain('All estimates stay hidden until voting ends.')
})

test('when numbers wait until the end, no estimate or reason shows while the vote runs', () => {
  const html = renderToStaticMarkup(<VoteRuns vote={vote(false)} estimates={estimates} crew={crew} writing={writing} onVote={noop} onEnd={noop} />)
  expect(html).toContain('Has voted')
  expect(html).toContain('All estimates stay hidden until voting ends.')
  expect(html).not.toContain('Two screens.')
  expect(html).not.toContain('Estimate </span>5')
})
