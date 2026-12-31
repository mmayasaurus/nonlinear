import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { claims, crew, growing, projectFlow, projectPace } from '../../gallery/planning-samples.ts'
import { Overview, type OverviewProps } from './overview.tsx'

const noop = () => undefined
const ok = () => Promise.resolve()

const props = (more: Partial<OverviewProps> = {}): OverviewProps => ({
  planned: claims,
  others: [],
  crew,
  today: '2026-12-16',
  course: { needs: 3, flow: projectFlow, pace: projectPace },
  sayAfter: 3,
  onSayAfter: noop,
  update: null,
  ways: ['overview'],
  onWay: noop,
  projectHref: (id) => `#project-${String(id)}`,
  onShow: noop,
  onShowIssues: noop,
  goal: { value: '', isWritten: false, state: undefined, onChange: noop, saveTyped: noop, saveShown: noop, reset: noop },
  isGoalSaving: false,
  writing: { drafts: {}, write: noop, putAway: noop, throwAway: noop },
  onPublish: ok,
  onSaveMilestone: ok,
  onMoveMilestone: ok,
  onTrashMilestone: noop,
  onWriteUpdate: noop,
  onState: ok,
  onLead: ok,
  onDays: ok,
  onWaitsFor: ok,
  onShift: ok,
  ...more,
})

test('how many weeks it takes before a day is named stays reachable for a mature project on the default', () => {
  const mature = renderToStaticMarkup(<Overview {...props()} />)
  expect(mature).toContain('More options')

  const grows = renderToStaticMarkup(
    <Overview {...props({ course: { needs: 3, flow: growing, pace: { more_comes_than_goes: { weeks: 8, added: ['TST-1'], done: [] } } } })} />,
  )
  expect(grows).toContain('More options')
})
