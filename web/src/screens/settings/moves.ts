import { settingHref, settingsHref, settingIn, pageOfSetting, pageOfTeamSetting, teamSettingsHref, outside, type SettingsPageId, type TeamSettingsPageId } from './table.ts'

// Where the pages and settings went that stood under "Preferences" and "Crew and accounts" until
// January 2027, and those of a team's settings. Bookmarks, tabs, pins, drafts and links of the Mac still have those addresses, so
// no line here ever goes.

type Choices = Readonly<Record<string, string>>

/** Each old page, and what its address is now. `choices`: all that stood behind the "?". */
const pages: Readonly<Record<string, (choices: Choices) => string>> = {
  '/preferences': (choices) => settingsHref('general', choices),
  '/preferences/general': (choices) => settingsHref('general', choices),
  '/preferences/look': ({ part, ...choices }) => {
    const setting = part === 'colors' ? 'own-colors' : part === 'fonts' ? 'font' : part === 'icons' ? 'icons' : undefined
    return settingsHref('appearance', { ...(setting && { setting }), ...choices })
  },
  '/preferences/docs': (choices) => settingsHref('general', { setting: 'word-count', ...choices }),
  // What was begun there, a report or what was thrown away, goes on where it was.
  '/preferences/practice': (choices) => Object.keys(choices).length > 0 ? settingsHref('practice', choices) : settingHref('practice'),
  '/preferences/finding': (choices) => settingsHref('search', choices),
  '/preferences/backups': (choices) => settingsHref('backups', choices),
  '/preferences/permissions': ({ group, ...choices }) =>
    settingsHref('permissions', { ...(group === 'ai' ? { setting: 'by-ai' } : group !== undefined && { group }), ...choices }),
  '/preferences/chats': (choices) => settingsHref('chats', { setting: 'long-chat', ...choices }),
  '/crew/crew': (choices) => '/crew' + query(choices),
  '/crew/folders': (choices) => settingsHref('permissions', { setting: 'ask-about-folders', ...choices }),
  '/crew/conversations': (choices) => settingsHref('chats', { setting: 'keep-conversations', ...choices }),
  '/crew/hooks': (choices) => settingsHref('accounts', { setting: 'manage-hooks', ...choices }),
  '/crew/accounts': (choices) => settingsHref('accounts', choices),
  '/crew/models': (choices) => settingsHref('models', choices),
  '/crew/rules': (choices) => settingsHref('rules', choices),
  '/crew/tools': (choices) => settingsHref('tools', choices),
  '/crew/worktrees': (choices) => '/worktrees' + query(choices),
}

function query(choices: Choices): string {
  const words = new URLSearchParams(choices).toString()
  return words === '' ? '' : `?${words}`
}

/** The pages of a team's settings that are sections of another one now, each with its first row. */
const teamPages: Readonly<Record<string, readonly [TeamSettingsPageId, string?]>> = {
  general: ['general'],
  statuses: ['issue-fields', 'team-statuses'],
  labels: ['issue-fields', 'team-labels'],
  fields: ['issue-fields', 'team-fields'],
  proof: ['reviews'],
}

/** The pages from before, for the list of addresses that the server takes. */
export const oldAddresses: readonly string[] = [...Object.keys(pages), ...Object.keys(teamPages).map((page) => `/team/T/settings/${page}`)]

/** A `%` that stands for nothing would throw. Then the part stays as it is written. */
function plainPart(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

function movedInTeam(team: string, page: string | undefined, search: string): string | undefined {
  const choices = Object.fromEntries(new URLSearchParams(search))
  const named = settingIn(search)
  const its = named === undefined ? undefined : pageOfTeamSetting(named)
  const [now, first] = (page !== undefined && Object.hasOwn(teamPages, page) ? teamPages[page] : undefined) ?? []
  // A setting that the address names wins over its page, as everywhere.
  if (its !== undefined && its !== (now ?? page ?? 'general')) return teamSettingsHref(team, its, choices)
  return now && teamSettingsHref(team, now, { ...(first !== undefined && { setting: first }), ...choices })
}

const pageAt = (path: string): SettingsPageId | 'outside' | undefined => {
  const [, first, page = 'general'] = path.split('/')
  return first === 'settings' ? (page as SettingsPageId) : first === 'crew' || first === 'worktrees' ? 'outside' : undefined
}

/** Where an address leads now, if it isn't the right one any more. A setting that it names wins over
    its page: that one may stand on another page by now. */
export function movedTo(address: string): string | undefined {
  const at = address.indexOf('?')
  const written = at < 0 ? address : address.slice(0, at)
  const search = at < 0 ? '' : address.slice(at)
  const [, team, teamPage] = /^\/team\/([^/]+)\/settings(?:\/([^/]+))?\/*$/i.exec(written) ?? []
  if (team !== undefined) return movedInTeam(plainPart(team), teamPage?.toLowerCase(), search)
  const path = written.length > 1 ? written.replace(/\/+$/, '').toLowerCase() : written
  const old = Object.hasOwn(pages, path) ? pages[path] : undefined
  const now = old ? old(Object.fromEntries(new URLSearchParams(search))) : address
  const named = settingIn(now.includes('?') ? now.slice(now.indexOf('?')) : '')
  const here = pageAt(now.split('?')[0]?.toLowerCase() ?? '')
  if (named !== undefined && here !== undefined) {
    const its = pageOfSetting(named) ?? (outside.some(({ id }) => id === named) ? 'outside' : undefined)
    if (its !== undefined && its !== here) {
      const choices = Object.fromEntries(new URLSearchParams(now.slice(now.indexOf('?'))))
      return (settingHref(named).split('?')[0] ?? '') + query(choices)
    }
  }
  return old ? now : undefined
}
