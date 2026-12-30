import type { SettingsPageMeta } from '../shell/settings-find.ts'

/** The pages of Crew and accounts, shared by `all.ts`, the settings list, and each page's head. */
export const crewPages = { crew: 'Crew', accounts: 'AI accounts', hooks: 'Hooks', folders: 'Names in folders' } as const
export type CrewPageId = keyof typeof crewPages

/** Searchable words and settings for each page of Crew and accounts, standing beside its pages. */
export const crewSearch: Readonly<Record<CrewPageId, SettingsPageMeta & { behindPage?: CrewPageId }>> = {
  crew: {
    words: ['agents', 'who is there', 'shift', 'members', 'money', 'paid key'],
    settings: [
      { id: 'add-agent', name: 'Add an agent', words: ['new agent', 'create agent', 'sign on', 'hire', 'go on writing'] },
      {
        id: 'retired',
        name: 'Retired',
        words: ['bring back', 'inactive', 'former'],
        ifMissing: 'Nobody is retired right now.',
      },
    ],
  },
  accounts: {
    words: ['sign in', 'login', 'plans', 'paid key', 'api key', 'money', 'cost', 'billing', 'claude', 'codex', 'gemini', 'glm', 'antigravity'],
    settings: [
      {
        id: 'add-account',
        name: 'Add an account',
        words: ['new account', 'sign in', 'api key', 'paid key', 'own key', 'money', 'cost', 'go on writing', 'claude', 'codex', 'gemini', 'glm'],
      },
      {
        id: 'ask-again',
        name: 'Ask again',
        words: ['refresh', 'check', 'status', 'signed in'],
        ifMissing: 'There is no account to ask yet.',
      },
      {
        id: 'api-keys',
        name: 'API keys',
        words: ['add a key', 'spending limit', 'models', 'custom service', 'keychain'],
      },
    ],
  },
  hooks: {
    words: ['signs', 'settings.json', 'hooks.json', 'claude', 'codex', 'glm'],
    settings: [
      {
        id: 'manage-hooks',
        name: 'Add or take away hooks',
        words: ['claude', 'codex', 'glm', 'approve', 'terminal', 'signs', 'busy'],
        focusLabel: 'Hooks',
      },
    ],
  },
  folders: {
    behindPage: 'crew',
    words: ['is this one of your agents', 'who is who', '.fleet-agent', 'worktree', 'repository', 'project'],
    settings: [
      { id: 'ask-about-folders', name: 'Ask once for each new folder', words: ['question', 'file', 'name', 'turn off', 'trust'] },
      { id: 'folders', name: 'Folders', words: ['answers', 'yes', 'no', 'change'], ifMissing: 'Nonlinear hasn’t asked you about a folder yet.' },
    ],
  },
}
