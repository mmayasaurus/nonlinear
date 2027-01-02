import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { useLayers } from '../chats/context.tsx'
import { ChatPermissionDialog, Permissions } from './permissions.tsx'

const change = vi.fn()
const base = 'chat-context.work.permission.'
const prefs = new Map<string, string | number>()
const member = { id: 1, name: 'agent-a', teams: [] as string[], teams_in_trash: [] as string[] }
const basics = {
  crew: [member],
  teams: [{ id: 1, prefix: 'TST', name: 'First' }, { id: 2, prefix: 'TST2', name: 'Second' }],
  projects: [{ id: 1, team: 'TST', name: 'One' }],
}
const asked = { ais: ['Claude', 'ChatGPT'], words: {} as Record<string, string> }
vi.mock('../../store/hooks.tsx', () => ({
  useBasics: () => basics,
  usePref: () => [true, vi.fn()],
  useAnswer: () => ({ answer: { ais: asked.ais, can_work: true } }),
  usePrefValue: () => undefined,
  usePreferences: () => prefs,
}))
vi.mock('../chats/list.ts', () => ({ useChatList: () => ({ pending: [] }) }))
vi.mock('../shell/router.tsx', () => ({ useWords: (name: string) => [asked.words[name] ?? ''] }))
vi.mock('./head.tsx', () => ({ PreferencesHead: () => null, PreferencesColumn: ({ children }: { children: ReactNode }) => children }))
vi.mock('../../parts/long-list.tsx', () => ({ LongList: () => null }))
vi.mock('../../parts/picker.tsx', () => ({ Picker: () => null }))
vi.mock('../../parts/tick.tsx', () => ({ Switch: () => null }))
vi.mock('../../parts/choices.tsx', () => ({ Choices: () => null }))
vi.mock('../chats/context.tsx', async (original) => ({
  ...await original<typeof import('../chats/context.tsx')>(),
  useChange: () => ({ change, forget: vi.fn() }),
}))
vi.mock('../../parts/dialog.tsx', () => ({ Dialog: ({ actions }: { actions: ReactNode }) => actions }))
vi.mock('../../parts/button.tsx', () => ({
  Button: ({ look, onPress }: { look?: string; onPress: () => void }) => {
    if (look === 'primary') onPress()
    return null
  },
}))

test('accepting an unchanged Go ahead keeps the exact deadline or Always', () => {
  const row = { id: 1, name: '', model: '', place: { brought: {} }, used_at: 0, state: 'quiet', found: null, has_open_ask: false } as const
  for (const raw of [Date.now() + 3 * 3_600_000, 'go']) {
    prefs.set(base + 'chat.1', raw)
    const close = vi.fn()
    renderToStaticMarkup(<ChatPermissionDialog row={row} close={close} />)
    expect(change).not.toHaveBeenCalled()
    expect(close).toHaveBeenCalledOnce()
  }
})

test('a named team can restrict project access, but access to every team gives no team default', () => {
  function Source() {
    const { parent } = useLayers({ project: 1, agent: 1, chat: 2, ai: 'ChatGPT' }, base, 'all chats')
    return parent?.source
  }
  prefs.clear()
  prefs.set(base + 'team.2', 'go')
  expect(renderToStaticMarkup(<Source />)).toBe('all chats')
  member.teams = ['TST2']
  prefs.set(base + 'all', 'risky')
  expect(renderToStaticMarkup(<Source />)).toBe('all chats')
  prefs.set(base + 'ai.ChatGPT', 'ask')
  expect(renderToStaticMarkup(<Source />)).toBe('ChatGPT')
  prefs.delete(base + 'ai.ChatGPT')
  prefs.set(base + 'team.1', 'go')
  prefs.set(base + 'team.2', 'ask')
  expect(renderToStaticMarkup(<Source />)).toBe('Second')
  member.teams = []
  member.teams_in_trash = ['TST2']
  expect(renderToStaticMarkup(<Source />)).toBe(member.name)
  member.teams_in_trash = []
})

test('the By AI example names the team supplying the project setting', () => {
  prefs.clear()
  prefs.set(base + 'team.1', 'ask')
  prefs.set(base + 'ai.ChatGPT', 'go')
  const html = renderToStaticMarkup(<Permissions />)
  const example = html.match(/<p class="permission-example">(.*?)<\/p>/)?.[1]
  expect(example).toContain('First')
  expect(example).toContain('ChatGPT will ask first')
})

test('an old link to By AI says why there is nothing to choose, and nobody else sees that', () => {
  prefs.clear()
  const why = 'add accounts for at least two AIs'
  asked.words = { setting: 'by-ai' }
  expect(renderToStaticMarkup(<Permissions />)).not.toContain(why)
  asked.ais = ['Claude']
  expect(renderToStaticMarkup(<Permissions />)).toMatch(new RegExp(`data-setting="by-ai".*<h3>By AI</h3>.*${why}`))
  asked.words = {}
  expect(renderToStaticMarkup(<Permissions />)).not.toContain('By AI')
  asked.ais = ['Claude', 'ChatGPT']
})
