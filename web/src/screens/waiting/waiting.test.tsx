import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { Waiting, type WaitingProps } from './waiting.tsx'

// The heading and the empty screen, without opening a question or reading drafts.
vi.mock('./lost.tsx', () => ({ Lost: () => null }))
vi.mock('../panes/panes.tsx', async (original) => ({
  ...await original<typeof import('../panes/panes.tsx')>(),
  Panes: () => null,
}))

function screen(waiting: number | undefined, knowsAll = false, heldAgents = 0, waitsForMe: number | null = null, question = false) {
  const props = {
    summary: waiting === undefined ? undefined : { waiting, held_agents: heldAgents, waits_for_me: waitsForMe },
    knowsAll,
    asks: question ? [{ id: 1, issue: null, question: 'Please look.', answered_at: null, asked_at: 1 }] : [],
    checks: [], crew: [], useUnsaved: () => [], boardHref: '/board',
  } as unknown as WaitingProps
  return renderToStaticMarkup(<Waiting {...props} />)
}

test('the heading uses the same count as the hold, even before every question arrives', () => {
  expect(screen(7, false, 0, null, true)).toContain('7 things')
})

test('until the list and its count agree it never says nothing waits', () => {
  for (const page of [screen(undefined), screen(0), screen(7), screen(7, true)]) {
    expect(page).not.toContain('Nothing waits for you')
    expect(page).not.toContain('Nothing needs you now')
    expect(page).toContain('aria-busy="true"')
  }
  expect(screen(7)).toContain('7 things')
  expect(screen(0, true)).toContain('Nothing waits for you')
  expect(screen(0, true)).not.toContain('aria-busy')
})

test('the_top_of_waiting_on_you_says_how_many_agents_it_holds', () => {
  const page = screen(7, false, 2, 6, true)
  expect(page).toContain('No new work while 7 things wait for you')
  expect(page).toContain('2 agents')
  expect(screen(1, false, 1, 1)).toContain('No new work while 1 thing waits for you')
  expect(screen(1, false, 1, 1)).toContain('1 agent ')
  expect(screen(0, true, 1, 0)).toContain('1 agent ')
  expect(screen(7, false, 1, 0)).toContain('7 things')
  expect(screen(1, true, 0, 6, true)).not.toContain('No new work')
})
