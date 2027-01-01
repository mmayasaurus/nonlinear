import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { Estimates } from '../../wire/Estimates.ts'
import type { RunningVote } from '../../wire/RunningVote.ts'
import { VoteRuns } from './running.tsx'

const estimates: Estimates = { scale: 'fibonacci', longer: false, zero: false, split_above: 8 }
const crew = [{ name: 'agent-a', portrait: 'sheep-white' }, { name: 'agent-b', portrait: 'sheep-gray' }, { name: 'agent-c', portrait: 'skein-yellow' }]
const writing = { drafts: {}, write: () => undefined, putAway: () => undefined }
const noop = () => Promise.resolve(undefined)

const vote: RunningVote = {
  id: 3,
  until: null,
  asked: [{ crew: 'agent-a', has_voted: true }, { crew: 'agent-b', has_voted: false }],
  mine: null,
}

test('a vote that runs says who has responded and when estimates become visible', () => {
  const html = renderToStaticMarkup(<VoteRuns vote={vote} estimates={estimates} crew={crew} writing={writing} onVote={noop} onEnd={noop} />)
  expect(html).toContain('Responded')
  expect(html).toContain('Not yet')
  expect(html).toContain('You can see who has responded, but their estimates stay hidden until voting ends.')
})
