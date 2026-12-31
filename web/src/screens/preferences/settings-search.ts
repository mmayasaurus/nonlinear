import { fonts } from '../../theme/fonts.ts'
import { themes } from '../../theme/palettes.ts'
import type { SettingsPageMeta } from '../shell/settings-find.ts'
import { tellings } from './telling.ts'

/** The pages of Preferences, shared by `all.ts`, the settings list, and each page's head. */
export const preferencesPages = { general: 'General', look: 'Appearance', backups: 'Backups', practice: 'Practice' } as const
export type PreferencesPage = keyof typeof preferencesPages

/** Searchable words and settings for each page of Preferences, standing beside its pages so
    changes to switches, fonts, themes, or settings stay in one place. */
export const preferencesSearch: Readonly<Record<PreferencesPage, SettingsPageMeta>> = {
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
      {
        id: 'theme',
        name: 'Theme',
        words: ['color', 'colors', 'palette', ...themes.map(({ name }) => name)],
      },
      {
        id: 'light-or-dark',
        name: 'Light or dark',
        words: ['dark mode', 'light mode', 'dark theme', 'light theme', 'scheme', 'like my mac', 'match this mac'],
      },
      {
        id: 'font',
        name: 'Font',
        words: ['your mac’s own font', 'mac font', 'typeface', 'text', 'font size', 'text size', 'bigger', 'larger', 'smaller', 'reading', ...fonts.map(({ name }) => name)],
      },
      { id: 'row-height', name: 'Row height', words: ['row height', 'roomy', 'compact', 'tight', 'density', 'spacing', 'height of a row'] },
    ],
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
}
