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
        name: 'Start by itself',
        words: ['when you log in to this mac', 'start at login', 'autostart', 'auto start', 'login', 'log in', 'startup', 'launch', 'boot', 'mac starts'],
      },
      {
        id: 'send-with',
        name: 'Send with',
        words: ['enter', 'command enter', 'keyboard', 'comment', 'reply', 'message', 'chat', 'chats', 'send', 'everywhere'],
      },
      { id: 'the-command-non', name: 'The command non', words: ['terminal', 'link', 'path', 'agents'] },
      {
        id: 'tell-me',
        name: 'Tell me on the Mac',
        words: [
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
        words: ['dark mode', 'light mode', 'dark theme', 'light theme', 'scheme', 'like my mac', 'match this mac'],
      },
      { id: 'own-colors', name: 'Your own colors', choices: '?part=colors', words: ['color', 'colors', 'accent', 'background', 'contrast', 'readable', 'fix it for me', 'custom'] },
      {
        id: 'font',
        name: 'Font',
        choices: '?part=fonts',
        words: ['typeface', 'text', 'font size', 'text size', 'bigger', 'larger', 'smaller', 'reading', 'headings', 'code', 'sidebar', 'buttons', 'add a font', 'ttf', 'otf', ...fonts.map(({ name }) => name)],
      },
      { id: 'icons', name: 'Icons', choices: '?part=icons', words: ['icon set', 'pencil', 'stamp', 'yarn', 'symbols'] },
      { id: 'row-height', name: 'Height of a row', choices: '?part=icons', words: ['row height', 'roomy', 'compact', 'tight', 'density', 'spacing'] },
      { id: 'saved-looks', name: 'Your saved looks', words: ['save this look', 'my look', 'custom theme'] },
    ],
  },
  practice: {
    behindPage: 'general',
    words: ['Linear', 'copy', 'import', 'key', 'teams', 'report', 'compare 20'],
  },
  backups: {
    words: ['backup', 'restore', 'copies', 'snapshots', 'data'],
    settings: [
      { id: 'back-up-now', name: 'Back up now', words: ['save', 'copy', 'snapshot', 'try again'] },
      {
        id: 'where-backups-are',
        name: 'Where your backups are',
        words: ['folder', 'location', 'finder', 'icloud', 'second folder', 'external disk', 'disk', 'drive', 'cloud'],
      },
      {
        id: 'earlier-time',
        name: 'Go back to an earlier time',
        words: ['restore', 'look inside', 'hourly', 'daily', 'monthly', 'older'],
        ifMissing: 'There is no backup to go back to yet.',
      },
    ],
  },
}
