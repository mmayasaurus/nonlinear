import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { Waiting, type WaitingProps } from './waiting.tsx'

// The heading and the empty screen, without opening a question or reading drafts.
vi.mock('./lost.tsx', () => ({ Lost: () => null }))
vi.mock('../panes/panes.tsx', async (original) => ({
  ...await original<typeof import('../panes/panes.tsx')>(),
  Panes: () => null,
}))

function screen(waiting: number | undefined, knowsAll = false, heldAgents = 0, waitsForMe: number | null = null, item?: 'question' | 'check' | 'answered') {
  const props = {
    summary: waiting === undefined ? undefined : { waiting, teams: [], held_agents: heldAgents, waits_for_me: waitsForMe },
    knowsAll,
    asks: item === 'question' || item === 'answered'
      ? [{ id: 1, issue: 'TST-1', question: 'Please look.', answered_at: item === 'question' ? null : 2, asked_at: 1, reported_by: null }]
      : [],
    checks: item === 'check' ? [{ id: 'TST-2', title: 'Check this', comments: [], updated_at: 1 }] : [],
    crew: [], useUnsaved: () => [], boardHref: '/board',
  } as unknown as WaitingProps
  return renderToStaticMarkup(<Waiting {...props} />)
}

test('the heading uses the same count as the hold, even before every question arrives', () => {
  expect(screen(7, false, 0, null, 'question')).toContain('7 items')
})

test('until the list and its count agree it never says nothing waits', () => {
  for (const page of [screen(undefined), screen(0), screen(7), screen(7, true)]) {
    expect(page).not.toContain('Nothing needs your attention')
    expect(page).not.toContain('No pending items')
    expect(page).toContain('aria-busy="true"')
  }
  expect(screen(7)).toContain('7 items')
  expect(screen(0, true)).toContain('Nothing needs your attention')
  expect(screen(0, true)).not.toContain('aria-busy')
})

test('the_top_of_waiting_on_you_says_how_many_agents_it_holds', () => {
  const page = screen(7, false, 2, 6, 'question')
  expect(page).toContain('No new work while 7 items wait for you')
  expect(page).toContain('2 agents')
  expect(page).toContain('Work in progress continues.')
  expect(screen(0, true, 1, 0)).toContain('Work in progress continues.')
  expect(screen(1, false, 1, 1)).toContain('No new work while 1 item waits for you')
  expect(screen(1, false, 1, 1)).toContain('1 agent ')
  expect(screen(0, true, 1, 0)).toContain('1 agent ')
  expect(screen(0, true, 1, 1)).toContain('1 agent is on hold.')
  expect(screen(7, false, 1, 0)).toContain('7 items')
  expect(screen(1, true, 0, 6, 'question')).not.toContain('No new work')
})

test.each(['question', 'check'] as const)('a late count cannot say nothing needs you above an open item (%s)', (item) => {
  expect(screen(0, true, 0, null, item)).not.toContain('No pending items')
})

test('only answered questions are left', () => {
  expect(screen(0, true, 0, null, 'answered')).toContain('No pending items')
})

test.each([[0, 0], [7, 6]])('a hold with nobody on shift uses the words of the menu (%i waiting)', (count, limit) => {
  const page = screen(count, true, 0, limit)
  expect(page).toContain('No agent is working.')
  expect(page).not.toContain('0 agents')
})
