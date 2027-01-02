import { fonts } from '../../theme/fonts.ts'
import { themes } from '../../theme/palettes.ts'
import type { SettingsPageMeta } from '../shell/settings-find.ts'
import { WORD_COUNT } from '../docs/word-count.ts'
import { tellings } from './telling.ts'

export const askSwitch = { id: 'chat-context.ask-switch', name: 'Ask before switching AIs or accounts in project chats', words: ['another AI', 'switch AIs', 'switch models', 'change accounts', 'project access'] }

/** The pages of Preferences, shared by `all.ts`, the settings list, and each page's head. */
export const preferencesPages = { general: 'General', look: 'Appearance', permissions: 'Permissions', chats: 'Chats', backups: 'Backups', practice: 'Practice', finding: 'Finding', docs: 'Docs' } as const
export type PreferencesPage = keyof typeof preferencesPages

/** Searchable words and settings for each page of Preferences, standing beside its pages so
    changes to switches, fonts, themes, or settings stay in one place. */
export const preferencesSearch: Readonly<Record<PreferencesPage, SettingsPageMeta>> = {
  permissions: {
    words: ['agents', 'without asking', 'project access'],
    settings: [{ id: 'permissions', name: 'What agents can do without asking', words: ['ask me before anything', 'ask me for the risky things', 'go ahead', 'bypass permissions', 'full access'] }, askSwitch],
  },
  general: {
    words: ['preferences', 'settings', 'mac'],
    settings: [
      { id: 'your-name', name: 'Your name', words: ['owner', 'profile', 'call you', 'username'] },
      {
        id: 'start-by-itself',
        name: 'Open at login',
        words: ['when you log in to this mac', 'start by itself', 'start at login', 'autostart', 'auto start', 'login', 'log in', 'startup', 'launch', 'boot', 'mac starts'],
      },
      {
        id: 'quick-add-shortcut',
        name: 'Quick Add shortcut',
        words: ['keyboard', 'hotkey', 'new issue', 'any app'],
      },
      {
        id: 'send-with',
        name: 'Send with',
        words: ['enter', 'command enter', 'keyboard', 'comment', 'reply', 'message', 'chat', 'chats', 'send', 'everywhere'],
      },
      { id: 'the-command-non', name: 'The non command', words: ['the command non', 'terminal', 'link', 'path', 'agents'] },
      {
        id: 'tell-me',
        name: 'Mac notifications',
        words: [
          'tell me on the mac', 'what your mac tells you', 'an agent asks me something', 'somebody finished an issue',
          'an agent is stuck', 'a pull request is merged', 'something needs my check', 'work was sent back',
          'nonlinear itself has trouble', 'an issue needs somebody', 'an agent passed on my answer', 'an agent is in a new folder',
          'notices', 'notifications', 'alerts', 'sound', 'stuck', 'check', 'asks', 'finished', 'pull request',
          ...tellings.map(({ name }) => name),
        ],
      },
    ],
  },
  look: {
    words: ['look', 'display', 'visual', 'style'],
    settings: [
      { id: 'theme', name: 'Theme', choices: '?part=colors', words: ['color', 'colors', 'palette', ...themes.map(({ name }) => name)] },
      {
        id: 'light-or-dark',
        name: 'Light or dark',
        choices: '?part=colors',
        words: ['dark mode', 'light mode', 'dark theme', 'light theme', 'scheme', 'like my mac', 'match this mac', 'match my mac'],
      },
      { id: 'own-colors', name: 'Custom colors', choices: '?part=colors', words: ['your own colors', 'reset to theme', 'back to the theme', 'improve contrast', 'color', 'colors', 'accent', 'background', 'contrast', 'readable', 'fix it for me', 'custom'] },
      {
        id: 'font',
        name: 'Font',
        choices: '?part=fonts',
        words: ['your mac’s own font', 'mac font', 'typeface', 'text', 'font size', 'text size', 'bigger', 'larger', 'smaller', 'reading', 'headings', 'code', 'sidebar', 'buttons', 'add a font', 'one font everywhere', 'use app font', 'same as the whole app', 'ttf', 'otf', ...fonts.map(({ name }) => name)],
      },
      { id: 'icons', name: 'Icons', choices: '?part=icons', words: ['icon set', 'pencil', 'stamp', 'yarn', 'symbols'] },
      { id: 'row-height', name: 'Row height', choices: '?part=icons', words: ['row height', 'roomy', 'compact', 'tight', 'density', 'spacing', 'height of a row'] },
      { id: 'saved-looks', name: 'Your saved looks', words: ['save this look', 'my look', 'custom theme'] },
    ],
  },
  chats: {
    words: ['chats', 'context'],
    settings: [{ id: 'long-chat', name: 'When a conversation gets long', words: ['remind me', 'tokens', 'context used', 'full', 'refresh context automatically', 'handoff', 'do nothing'] },
      { id: 'around', name: 'Around the message box', words: ['text field', 'suggestions', 'commands running', 'in the background', 'changed files', 'branch', 'permissions', 'context used', 'above', 'below', 'order'] }],
  },
  practice: {
    behindPage: 'general',
    words: ['Linear', 'fill practice', 'fill it from linear', 'who is who', 'throw it away', 'copy', 'import', 'key', 'teams', 'report', 'compare 20'],
  },
  backups: {
    words: ['backup', 'restore', 'copies', 'snapshots', 'data'],
    settings: [
      { id: 'back-up-now', name: 'Back up now', words: ['save', 'copy', 'snapshot', 'try again'] },
      {
        id: 'where-backups-are',
        name: 'Backup locations',
        words: ['where your backups are', 'folder', 'location', 'finder', 'icloud', 'second folder', 'external disk', 'disk', 'drive', 'cloud'],
      },
      {
        id: 'earlier-time',
        name: 'Restore from a backup',
        words: ['restore', 'look inside', 'hourly', 'daily', 'monthly', 'older', 'go back to an earlier time', 'earlier time', 'preview backup', 'go back to this backup', 'restore this backup'],
        ifMissing: 'No backups to restore yet.',
      },
    ],
  },
  finding: {
    words: ['search', 'words', 'meaning', 'model', 'map', 'briefing', 'results'],
    settings: [
      { id: 'find-by-meaning', name: 'Find by meaning', words: ['download', 'search model', 'get it ready'] },
    ],
  },
  docs: {
    words: ['pages', 'writing'],
    settings: [{ id: 'word-count', name: WORD_COUNT, words: ['words', 'characters', 'tokens', 'token count', 'reading time', 'comparison', 'words added and removed', 'changes since you started editing'] }],
  },
}
