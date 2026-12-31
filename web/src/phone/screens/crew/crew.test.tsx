import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { members } from '../../../gallery/crew-samples.ts'
import { doingSaid } from './crew.tsx'

test('the name of a project that somebody leads can break, like everything that somebody wrote', () => {
  const free = members.find(({ crew }) => crew.name === 'agent-g')
  if (!free) throw new Error('The made-up crew has no agent-g.')
  const leads = (name: string) => renderToStaticMarkup(doingSaid(free, [{ name, lead: 'agent-g', state: 'started' }]).says)
  expect(leads('Claims and status')).toBe('Leading Claims and status')
  // WebKit takes very long for a long word of several scripts, if it may break nowhere.
  expect(leads('אع'.repeat(200))).toContain('<wbr')
  expect(renderToStaticMarkup(doingSaid(free, []).says)).toBe('No current claims')
})
