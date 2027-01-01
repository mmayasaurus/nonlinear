import { programs } from './words.ts'
import type { SettingsPageMeta } from '../shell/settings-find.ts'

const programWords = ['glm', ...Object.values(programs).flatMap(({ family, title, maker }) => [family, title, maker].map((word) => word.toLowerCase()))]

/** The pages of Crew and accounts, shared by `all.ts`, the settings list, and each page's head. */
export const crewPages = { crew: 'Crew', rules: 'Rules', accounts: 'AI accounts', hooks: 'Hooks', folders: 'Agent names in folders', tools: 'Tools and skills', models: 'Your own models', conversations: 'Chat history', worktrees: 'Worktrees' } as const
export type CrewPageId = keyof typeof crewPages

/** Searchable words and settings for each page of Crew and accounts, standing beside its pages. */
export const crewSearch: Readonly<Record<CrewPageId, SettingsPageMeta & { behindPage?: CrewPageId }>> = {
  crew: {
    words: ['agents', 'who is there', 'shift', 'members', 'money', 'paid key'],
    settings: [
      { id: 'add-agent', name: 'Add an agent', words: ['new agent', 'create agent', 'sign on', 'hire', 'good at', 'strengths', 'runs on', 'may work in', 'resume draft', 'go on writing'] },
      {
        id: 'retired',
        name: 'Retired',
        words: ['bring back', 'inactive', 'former'],
        ifMissing: 'No retired agents.',
      },
      { id: 'talk', name: 'Talk between agents', words: ['rooms', 'messages', 'resting', 'plan', 'allowance'] },
      { id: 'chat-context', name: 'Memory and rules for all agents', words: ['memory', 'rule files', 'chats', 'read only', 'ask before saving memories', 'follow chat permissions'] },
    ],
  },
  rules: {
    words: ['instructions', 'custom instructions', 'system prompt', 'guidelines', 'what agents have to follow', 'claude.md', 'agents.md'],
    settings: [
      { id: 'new-rule', name: 'Add a rule', words: ['new rule', 'write a rule', 'custom instructions', 'what should be different', 'every agent'], focusLabel: 'What should be different?' },
      { id: 'some-agents', name: 'Rules for some agents', words: ['one agent', 'one model', 'one project', 'one team', 'what an agent gets', 'what an agent really gets'], focusLabel: 'For some agents' },
    ],
  },
  accounts: {
    words: ['sign in', 'login', 'plans', 'paid key', 'api key', 'money', 'cost', 'billing', ...programWords],
    settings: [
      {
        id: 'add-account',
        name: 'Add an account',
        words: ['new account', 'sign in', 'api key', 'paid key', 'own key', 'money', 'cost', 'resume draft', 'go on writing', ...programWords],
      },
      {
        id: 'ask-again',
        name: 'Refresh',
        words: ['refresh', 'check', 'status', 'signed in', 'ask again', 'sign-in status'],
        ifMissing: 'No accounts to refresh yet.',
      },
      {
        id: 'api-keys',
        name: 'API keys',
        words: ['add a key', 'spending limit', 'models', 'custom service', 'keychain'],
      },
    ],
  },
  hooks: {
    words: ['add or take away hooks', 'signs', 'settings.json', 'hooks.json', ...programWords],
    settings: [
      {
        id: 'manage-hooks',
        name: 'Add or remove hooks',
        words: [...programWords, 'approve', 'terminal', 'signs', 'busy'],
        focusLabel: 'Hooks',
      },
    ],
  },
  conversations: {
    words: ['old chats', 'history', 'time limit', 'copies', 'how long', 'trash'],
    settings: [{ id: 'keep-conversations', name: 'How long to keep conversations', words: ['days', 'for good'] }],
  },
  models: {
    words: ['llama.cpp', 'splash', 'ollama', 'lm studio', 'local', 'memory', 'on this mac'],
    settings: [{ id: 'add-model', name: 'Add a model', words: ['gguf', 'file', 'llama-server'] }],
  },
  folders: {
    behindPage: 'crew',
    words: ['names in folders', 'is this one of your agents', 'who is who', '.fleet-agent', 'worktree', 'repository', 'project', 'agent name', 'folder trust'],
    settings: [
      { id: 'ask-about-folders', name: 'Ask once per new folder', words: ['ask once for each new folder', 'question', 'file', 'name', 'turn off', 'trust'] },
      { id: 'folders', name: 'Folders', words: ['answers', 'yes', 'no', 'change'], ifMissing: 'Nonlinear hasn’t asked you about a folder yet.' },
    ],
  },
  tools: {
    words: ['mcp', 'servers', 'plug-ins', 'plugins', 'guides', 'connectors', ...programWords],
    settings: [
      { id: 'check-tools', name: 'Check now', words: ['refresh tools', 'look again', 'scan settings'], ifMissing: 'Add an AI account to see its tools.' },
    ],
  },
  worktrees: {
    words: ['git', 'branches', 'finished worktrees', 'repositories', 'can go', 'stays'],
  },
}
