import { fonts } from '../../theme/fonts.ts'
import { themes } from '../../theme/palettes.ts'
import { programs } from '../crew/words.ts'
import { WORD_COUNT } from '../docs/word-count.ts'
import { groupsOfTellings, tellings } from '../preferences/telling.ts'

// Every setting of the app: its page, its section there, and its other names. The list at the left,
// "Find a setting", ⌘K, the heads of the pages, the addresses and the paths in the guide come from
// here. So a setting has one home, and a new one needs its line here and `data-setting` with its
// `id` where it stands. ./moves.ts has the addresses from before.

export interface SettingEntry {
  /** Its name for the window: `data-setting` on the page, and `?setting=` in an address. It never
      changes, or old links lead nowhere. */
  id: string
  name: string
  /** The heading that it stands under. */
  section?: string | undefined
  /** It stands under "More options", which opens for whoever looks for it. Never for what grants a
      right, costs money, can lose something or weakens a protection. */
  folded?: true
  /** What else people may type to find it, also what it was called before. */
  words?: readonly string[] | undefined
  /** What the focus goes to, if that is called something else. */
  focusLabel?: string | undefined
  /** What to say if it isn't there today. */
  ifMissing?: string | undefined
}

export interface SettingsPage {
  name: string
  group: 'App' | 'Agents' | 'AI'
  /** The page that it stands behind: a row there leads to it, and it has no entry of its own. */
  behind?: string
  words?: readonly string[]
  /** What its address says behind the "?" about whom or what it shows. That stays when somebody looks
      for a setting on the open page. A form or a question that stands over the page doesn't. */
  keeps?: readonly string[]
  settings: readonly SettingEntry[]
}

/** The address of Settings in `all.ts`. */
export const SETTINGS = '/settings/:page?'

const programWords = ['glm', ...Object.values(programs).flatMap(({ family, title, maker }) => [family, title, maker].map((word) => word.toLowerCase()))]

/** The pages, in the order of the list. The first one is where Settings opens. */
export const settingsPages = {
  general: {
    name: 'General',
    group: 'App',
    words: ['preferences', 'mac'],
    settings: [
      { id: 'your-name', name: 'Your name', words: ['owner', 'profile', 'call you', 'username'] },
      {
        id: 'start-by-itself', name: 'Open at login', section: 'When Nonlinear opens',
        words: ['when you log in to this mac', 'start by itself', 'start at login', 'autostart', 'auto start', 'login', 'log in', 'startup', 'launch', 'boot', 'mac starts'],
      },
      { id: 'quick-add-shortcut', name: 'Quick Add shortcut', section: 'Keyboard', words: ['hotkey', 'new issue', 'any app'] },
      { id: 'send-with', name: 'Send with', section: 'Keyboard', words: ['enter', 'command enter', 'comment', 'reply', 'message', 'chat', 'chats', 'send', 'everywhere'] },
      {
        id: 'word-count', name: WORD_COUNT, section: 'Writing',
        words: ['docs', 'pages', 'words', 'characters', 'tokens', 'token count', 'reading time', 'comparison', 'words added and removed', 'changes since you started editing'],
      },
      { id: 'left-for-later', name: 'Finish setting up', section: 'Setup', words: ['left for later', 'skipped', 'first start', 'dismiss'], ifMissing: 'No setup steps left.' },
      { id: 'practice', name: 'Practice', section: 'Setup', words: ['try', 'separate board', 'fill practice'], ifMissing: 'Open Practice from your everyday copy of Nonlinear.' },
      { id: 'the-command-non', name: 'Terminal tool (non)', section: 'Setup', folded: true, words: ['the non command', 'the command non', 'terminal', 'link', 'path', 'agents'] },
    ],
  },
  appearance: {
    name: 'Appearance',
    group: 'App',
    words: ['look', 'display', 'visual', 'style', 'theme and colors', 'icons and rows'],
    settings: [
      { id: 'theme', name: 'Theme', section: 'Theme', words: ['color', 'colors', 'palette', ...themes.map(({ name }) => name)] },
      { id: 'light-or-dark', name: 'Light or dark', section: 'Theme', words: ['dark mode', 'light mode', 'dark theme', 'light theme', 'scheme', 'like my mac', 'match this mac', 'match my mac'] },
      { id: 'saved-looks', name: 'Your saved looks', section: 'Theme', words: ['save this look', 'my look', 'custom theme'] },
      {
        id: 'own-colors', name: 'Colors', section: 'Colors',
        words: ['custom colors', 'your own colors', 'reset to theme', 'back to the theme', 'improve contrast', 'color', 'accent', 'background', 'contrast', 'readable', 'fix it for me', 'custom'],
      },
      {
        id: 'font', name: 'Whole app', section: 'Fonts',
        words: ['font', 'your mac’s own font', 'mac font', 'typeface', 'text', 'reading', 'add a font', 'one font everywhere', 'use app font', 'same as the whole app', 'ttf', 'otf', 'font size', 'text size', 'bigger', 'larger', 'smaller', ...fonts.map(({ name }) => name)],
      },
      { id: 'fonts-by-area', name: 'Fonts by area', section: 'Fonts', folded: true, words: ['headings', 'sidebar', 'menus', 'lists', 'cards', 'docs', 'messages', 'buttons', 'code', 'files'] },
      { id: 'icons', name: 'Icons', section: 'Icons and row height', words: ['icon set', 'pencil', 'stamp', 'yarn', 'symbols'] },
      { id: 'row-height', name: 'Row height', section: 'Icons and row height', words: ['roomy', 'compact', 'tight', 'density', 'spacing', 'height of a row'] },
    ],
  },
  notifications: {
    name: 'Notifications',
    group: 'App',
    words: ['notices', 'alerts', 'sound', 'what your mac tells you', 'tell me on the mac'],
    settings: [
      { id: 'tell-me', name: 'Mac notifications', section: 'Mac notifications', words: ['permission', 'allow', 'system settings'] },
      ...groupsOfTellings.flatMap(({ name: section, first, more }) => [...first, ...more].map((id) => {
        const telling = tellings.find((one) => one.id === id)
        return { id: `tell-me.${id}`, name: telling?.name ?? id, section, ...(more.includes(id) && { folded: true as const }), words: telling?.words ?? [] }
      })),
    ],
  },
  search: {
    name: 'Search',
    group: 'App',
    words: ['finding', 'words', 'meaning', 'model', 'map', 'briefing', 'results'],
    settings: [
      { id: 'finding.enabled', name: 'Search and briefings', section: 'Search', words: ['finding', 'turn on finding'] },
      { id: 'find-by-meaning', name: 'Search by meaning', section: 'Search by meaning', words: ['find by meaning', 'match similar wording', 'similar meaning', 'download', 'get it ready', 'download search files', 'read everything again', 'read all texts again'] },
      { id: 'finding.engine', name: 'Search model', section: 'Search by meaning', words: ['who reads the texts'] },
      { id: 'folders-to-search', name: 'Folders to search', section: 'Folders to search', words: ['notes', 'search in'], ifMissing: 'Add a folder in Docs first.' },
      { id: 'finding.when', name: 'When to read new texts', section: 'Reading texts', folded: true, words: ['read new texts', 'only on power', 'battery'] },
      { id: 'finding.batch', name: 'Passages to read at once', section: 'Reading texts', folded: true, words: ['passages at once'] },
      { id: 'finding.memory_mb', name: 'Memory limit (MB)', section: 'Reading texts', folded: true, words: ['memory in mb'] },
      { id: 'finding.quiet_minutes', name: 'Stop after inactivity (minutes)', section: 'Reading texts', folded: true, words: ['stop after this many idle minutes', 'quiet minutes before stopping'] },
      { id: 'finding.wait_ms', name: 'Search model timeout (milliseconds)', section: 'Reading texts', folded: true, words: ['how long a search may take', 'wait for a question in milliseconds'] },
      { id: 'finding.words', name: 'Words per passage', section: 'Reading texts', folded: true, words: ['words in a passage'] },
      { id: 'finding.share', name: 'Share of search words that must match', section: 'Matching results', folded: true, words: ['share of words'] },
      { id: 'finding.bar', name: 'Minimum match by meaning', section: 'Matching results', folded: true, words: ['how close by meaning'] },
      { id: 'finding.depth', name: 'Results to check from each list', section: 'Matching results', folded: true, words: ['hits from each list'] },
      { id: 'finding.offset', name: 'Number added to each rank', section: 'Matching results', folded: true, words: ['add to each place'] },
      { id: 'finding.outside', name: 'Maximum results per outside author', section: 'Matching results', folded: true, words: ['most results per outside author', 'hits per outside author'] },
      { id: 'finding.map', name: 'Include the page map', section: 'For agents', folded: true, words: ['include a map of the pages', 'map of the pages'] },
      { id: 'finding.map_bytes', name: 'Page map size limit (bytes)', section: 'For agents', folded: true, words: ['map size in bytes'] },
      { id: 'finding.brief_pages', name: 'Pages to include in a brief', section: 'For agents', folded: true, words: ['pages in a briefing'] },
      { id: 'finding.brief_count', name: 'Maximum pages per brief', section: 'For agents', folded: true, words: ['most pages per brief', 'pages at most'] },
      { id: 'finding.brief_text', name: 'Include the matching passage', section: 'For agents', folded: true, words: ['include the passage'] },
      { id: 'finding.agent_hits', name: 'Results per agent search', section: 'For agents', folded: true, words: ['most results for agents', 'hits for an agent'] },
    ],
  },
  backups: {
    name: 'Backups',
    group: 'App',
    words: ['backup', 'restore', 'copies', 'snapshots', 'data'],
    settings: [
      { id: 'back-up-now', name: 'Back up now', words: ['save', 'copy', 'snapshot', 'try again'] },
      { id: 'where-backups-are', name: 'Backup locations', words: ['where your backups are', 'folder', 'location', 'finder', 'icloud', 'second folder', 'external disk', 'disk', 'drive', 'cloud'] },
      {
        id: 'earlier-time', name: 'Restore from a backup',
        words: ['restore', 'look inside', 'hourly', 'daily', 'monthly', 'older', 'go back to an earlier time', 'earlier time', 'preview backup', 'go back to this backup', 'restore this backup'],
        ifMissing: 'No backups to restore yet.',
      },
    ],
  },
  permissions: {
    name: 'Permissions',
    group: 'Agents',
    words: ['agents', 'without asking', 'project access', 'bypass permissions', 'full access'],
    settings: [
      { id: 'permissions', name: 'What agents can do without asking', words: ['all chats', 'ask me before anything', 'ask me for the risky things', 'go ahead', 'apply to all'] },
      { id: 'chat-context.ask-switch', name: 'Ask before switching AIs or accounts in project chats', words: ['another ai', 'switch ais', 'switch models', 'change accounts', 'project access', 'don’t ask again'] },
      { id: 'by-ai', name: 'By AI', section: 'By AI', words: ['permissions by ai', 'when a project and an ai don’t match', 'when project and ai permissions differ', 'stricter'], ifMissing: 'To set permissions separately for each AI, add accounts for at least two AIs that can work in projects.' },
      { id: 'permission-projects', name: 'Projects', section: 'Projects', words: ['project permissions'], ifMissing: 'You have no projects yet.' },
      { id: 'permission-chats', name: 'Chats', section: 'Chats', words: ['chat permissions'] },
      { id: 'permission-teams', name: 'Teams', section: 'Teams', words: ['team permissions', 'by team'] },
      { id: 'permission-agents', name: 'Agents', section: 'Agents', words: ['agent permissions', 'by agent'], ifMissing: 'You have no agents yet.' },
      {
        id: 'ask-about-folders', name: 'Ask before trusting an agent name in a new folder', section: 'Folders that name an agent',
        words: ['ask once per new folder', 'ask once for each new folder', 'agent names in folders', 'names in folders', 'is this one of your agents', 'who is who', '.fleet-agent', 'worktree', 'repository', 'folder trust', 'question', 'file', 'turn off', 'trust'],
      },
      { id: 'folders', name: 'Folders', section: 'Folders that name an agent', words: ['answers', 'yes', 'no', 'change', 'names in folders'], ifMissing: 'Nonlinear hasn’t asked you about a folder yet.' },
    ],
  },
  chats: {
    name: 'Chats and memory',
    group: 'Agents',
    words: ['chats', 'context', 'conversations'],
    settings: [
      { id: 'usage-warnings', name: 'Show usage warnings in chats', section: 'Usage', words: ['alerts', 'limits', '5 hours', 'week', 'balance'] },
      { id: 'long-chat', name: 'When a conversation gets long', section: 'When a conversation gets long', words: ['remind me', 'tokens', 'context used', 'full', 'refresh context automatically', 'handoff', 'do nothing'] },
      { id: 'around', name: 'Around the message box', section: 'Around the message box', words: ['text field', 'suggestions', 'commands running', 'in the background', 'changed files', 'branch', 'permissions', 'context used', 'above', 'below', 'order'] },
      { id: 'chat-context', name: 'Memory and rule files', section: 'Memory and rule files', words: ['memory and rules', 'memory and rules for all agents', 'memory', 'rule files', 'read only', 'ask before saving memories', 'follow chat permissions'] },
      { id: 'keep-conversations', name: 'Keep chats for', section: 'Chat history', words: ['how long to keep conversations', 'keep conversations', 'old chats', 'history', 'time limit', 'copies', 'how long', 'trash', 'days', 'for good'] },
    ],
  },
  rules: {
    name: 'Rules',
    group: 'Agents',
    words: ['instructions', 'custom instructions', 'system prompt', 'guidelines', 'what agents have to follow', 'claude.md', 'agents.md'],
    keeps: ['for'],
    settings: [
      { id: 'new-rule', name: 'Add a rule', words: ['new rule', 'write a rule', 'custom instructions', 'what should be different', 'every agent'], focusLabel: 'What should be different?' },
      { id: 'some-agents', name: 'For some agents', words: ['rules for some agents', 'one agent', 'one model', 'one project', 'one team', 'what an agent gets', 'what an agent really gets'] },
    ],
  },
  tools: {
    name: 'Tools and skills',
    group: 'Agents',
    words: ['mcp', 'servers', 'plug-ins', 'plugins', 'guides', 'connectors', ...programWords],
    keeps: ['show'],
    settings: [
      { id: 'check-tools', name: 'Refresh', words: ['check now', 'refresh tools', 'look again', 'scan settings'], ifMissing: 'Add an AI account to see its tools and skills.' },
    ],
  },
  accounts: {
    name: 'AI accounts',
    group: 'AI',
    words: ['sign in', 'login', 'plans', 'paid key', 'api key', 'money', 'cost', 'billing', 'crew and accounts', ...programWords],
    settings: [
      { id: 'add-account', name: 'Add an account', words: ['new account', 'sign in', 'api key', 'paid key', 'own key', 'money', 'cost', 'resume draft', 'go on writing', ...programWords] },
      { id: 'ask-again', name: 'Refresh', section: 'Your plans', words: ['refresh', 'check', 'status', 'signed in', 'ask again', 'sign-in status'], ifMissing: 'No accounts to refresh yet.' },
      { id: 'tell-at', name: 'All accounts', section: 'Your plans', words: ['tell me', 'notification', 'alert', 'usage', 'limit', 'credit', 'balance', 'spending', '5 hours', 'week', 'full again'] },
      { id: 'nearly', name: 'Nearly used up at', section: 'Your plans', words: ['share', 'usage', 'small tasks', 'plan limit'] },
      { id: 'save-work', name: 'Tell the agent to save its work', section: 'API keys and spending', words: ['reminder', 'key limit'], ifMissing: 'Add a key or choose Edit on its row to set the reminder.' },
      { id: 'api-keys', name: 'API keys and spending', section: 'API keys and spending', words: ['api keys', 'add a key', 'spending limit', 'models', 'custom service', 'keychain'] },
      {
        id: 'manage-hooks', name: 'Activity from each program', section: 'Activity from each program',
        words: ['hooks', 'activity updates', 'enable activity updates', 'remove activity updates', 'add or remove hooks', 'add or take away hooks', 'signs', 'settings.json', 'hooks.json', 'approve', 'terminal', 'busy', ...programWords],
      },
    ],
  },
  models: {
    name: 'Local models',
    group: 'AI',
    words: ['your own models', 'llama.cpp', 'splash', 'ollama', 'lm studio', 'local', 'memory', 'on this mac'],
    settings: [
      { id: 'add-model', name: 'Add a model', words: ['gguf', 'file', 'llama-server'] },
      { id: 'models-at-once', name: 'Maximum models running at once', words: ['most models running at once', 'models at once', 'simultaneous', 'limit'] },
    ],
  },
  // Behind General: its own window is filled, compared and thrown away from here.
  practice: {
    name: 'Practice',
    group: 'App',
    behind: 'general',
    words: ['linear', 'fill practice', 'fill it from linear', 'who is who', 'throw it away', 'copy', 'import', 'key', 'teams', 'report', 'compare 20'],
    settings: [],
  },
} as const satisfies Readonly<Record<string, SettingsPage>>

export type SettingsPageId = keyof typeof settingsPages

const pages: Readonly<Record<string, SettingsPage>> = settingsPages

/** The names of the pages, for `all.ts`. */
export const settingsPageNames = Object.fromEntries(Object.entries(pages).map(([id, { name }]) => [id, name])) as Readonly<Record<SettingsPageId, string>>

/** What people look for in Settings and what stands in the app itself. */
export interface OutsideEntry extends SettingEntry {
  /** The address of its screen in `all.ts`. */
  screen: string
  /** What the address says behind that, beside the setting. */
  choices?: string
}

export const outside: readonly OutsideEntry[] = [
  { id: 'crew', name: 'Crew', screen: '/crew', words: ['crew and accounts', 'agents', 'who is there', 'shift', 'members'] },
  { id: 'add-agent', name: 'Add an agent', screen: '/crew', section: 'Crew', words: ['new agent', 'create agent', 'sign on', 'hire', 'good at', 'strengths', 'runs on', 'may work in', 'resume draft', 'go on writing'] },
  { id: 'retired', name: 'Retired', screen: '/crew', section: 'Crew', words: ['bring back', 'reactivate', 'inactive', 'former'], ifMissing: 'No retired agents.' },
  { id: 'talk', name: 'Talk between agents', screen: '/crew', section: 'Crew', words: ['rooms', 'messages', 'resting', 'plan', 'allowance'] },
  { id: 'worktrees', name: 'Worktrees', screen: '/worktrees', words: ['git', 'branches', 'finished worktrees', 'repositories', 'can go', 'stays', 'can be removed', 'keep', 'couldn’t verify', 'can’t tell'] },
]

/** The page of Settings that a setting stands on. */
export function pageOfSetting(id: string): SettingsPageId | undefined {
  return (Object.keys(pages) as SettingsPageId[]).find((page) => pages[page]?.settings.some((one) => one.id === id))
}

/** A setting by its name for the window, wherever it stands. */
export function settingById(id: string): SettingEntry | undefined {
  const page = pageOfSetting(id)
  return page === undefined ? outside.find((one) => one.id === id) : pages[page]?.settings.find((one) => one.id === id)
}

/** The settings that stand folded in a section, for the fold that they are in. */
export const foldedIn = (page: SettingsPageId, ...sections: string[]): string[] =>
  (pages[page]?.settings ?? []).filter((one) => one.folded && one.section !== undefined && sections.includes(one.section)).map(({ id }) => id)

/** The address of a page of Settings. The first one has none of its own. */
export const settingsHref = (page: SettingsPageId = 'general', choices: Readonly<Record<string, string>> = {}): string => {
  const query = new URLSearchParams(choices).toString()
  return (page === 'general' ? '/settings' : `/settings/${page}`) + (query === '' ? '' : `?${query}`)
}

/** The address that opens the page of a setting, with the focus on it. */
export function settingHref(id: string): string {
  const page = pageOfSetting(id)
  if (page !== undefined) return settingsHref(page, { setting: id })
  const there = outside.find((one) => one.id === id)
  if (!there) throw new Error(`There is no setting "${id}".`)
  return `${there.screen}?setting=${id}`
}

/** The setting that an address names. */
export const settingIn = (choices: string): string | undefined => new URLSearchParams(choices).get('setting') ?? undefined

// ---- The settings of one team ----

/** The address of a team's settings in `all.ts`. */
export const TEAM_SETTINGS = '/team/:team/settings/:page?'

type TeamSettingsPage = Omit<SettingsPage, 'group' | 'behind'>

/** The pages of a team's settings, in the order of their list. */
export const teamSettingsPages = {
  general: {
    name: 'General',
    settings: [
      { id: 'team-name', name: 'Name', words: ['rename', 'team name'] },
      { id: 'team-prefix', name: 'Issue ID prefix', words: ['letters', 'id'] },
      { id: 'team-links', name: 'Treat issue mentions as links', words: ['issue links', 'mentions', 'related'] },
      { id: 'team-trash', name: 'Trash', words: ['delete', 'remove', 'move team to trash'] },
    ],
  },
  planning: {
    name: 'Planning',
    words: ['triage', 'estimates', 'cycles'],
    settings: [
      { id: 'team-triage', name: 'Use Triage', section: 'Triage', words: ['incoming', 'inbox', 'what agents find waits there first', 'who sorts it', 'who may sort triage', 'who can review incoming issues'] },
      { id: 'team-triage-needs', name: 'Required fields for To do', section: 'Triage', words: ['required before moving to to do', 'required fields', 'ready', 'proof'] },
      { id: 'team-estimates', name: 'Scale', section: 'Estimates', words: ['points', 'size', 'fibonacci', 't-shirt', 'split'] },
      { id: 'team-cycles', name: 'Plan work in cycles', section: 'Cycles', words: ['sprint', 'weeks', 'start day', 'plan ahead'] },
    ],
  },
  'issue-fields': {
    name: 'Issue fields',
    words: ['statuses', 'labels', 'custom fields'],
    settings: [
      { id: 'team-statuses', name: 'Statuses', section: 'Statuses', words: ['status', 'columns', 'workflow', 'add a status'] },
      { id: 'team-labels', name: 'Labels', section: 'Labels', words: ['label', 'tags', 'groups', 'add a label', 'merge'] },
      { id: 'team-fields', name: 'Custom fields', section: 'Custom fields', words: ['own fields', 'add a field', 'agents may fill this in'] },
    ],
  },
  templates: { name: 'Templates', words: ['issue template', 'use automatically for', 'default for'], settings: [] },
  reviews: {
    name: 'Reviews',
    words: ['proof', 'checks', 'done'],
    keeps: ['project'],
    settings: [
      { id: 'team-done', name: 'What counts as done', section: 'What counts as done', words: ['proof', 'who reviews completed work', 'requirements', 'checks'] },
      { id: 'team-who-reviews', name: 'Who checks an agent’s work', section: 'Who may review', words: ['another agent', 'pull requests', 'only me', 'no review', 'different model'] },
      { id: 'team-review-first', name: 'Review before pull requests', section: 'Review before pull requests', words: ['reviewers', 'number of reviews', 'automatic', 'paid'] },
      { id: 'team-exceptions', name: 'Exceptions', section: 'Exceptions', words: ['exceptions by project or work type', 'override'] },
    ],
  },
  github: {
    name: 'GitHub',
    words: ['repositories', 'pull requests', 'git'],
    settings: [
      { id: 'team-merging', name: 'Merging', words: ['who may merge', 'squash', 'merge commit', 'how does the work go in', 'checks'], ifMissing: 'Merging settings appear when GitHub responds on this Mac.' },
      { id: 'team-repositories', name: 'Add a repository', words: ['link', 'repo'], ifMissing: 'Repositories appear when GitHub responds on this Mac.' },
    ],
  },
  automations: { name: 'Automations', words: ['triage rules', 'rules', 'schedules', 'recurring issues'], settings: [] },
} as const satisfies Readonly<Record<string, TeamSettingsPage>>

export type TeamSettingsPageId = keyof typeof teamSettingsPages

const teamPagesById: Readonly<Record<string, TeamSettingsPage>> = teamSettingsPages

/** The pages by their names, for `all.ts`. */
export const teamSettingsPageNames: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(teamPagesById).map(([id, { name }]) => [id, name]))

/** The page of a team's settings that one of them stands on. */
export const pageOfTeamSetting = (id: string): TeamSettingsPageId | undefined =>
  (Object.keys(teamPagesById) as TeamSettingsPageId[]).find((page) => teamPagesById[page]?.settings.some((one) => one.id === id))

export const teamSettingById = (id: string): SettingEntry | undefined => {
  const page = pageOfTeamSetting(id)
  return page && teamPagesById[page]?.settings.find((one) => one.id === id)
}

/** The address of a page of a team's settings. The first one has none of its own. */
export const teamSettingsHref = (team: string, page: TeamSettingsPageId = 'general', choices: Readonly<Record<string, string>> = {}): string => {
  const query = new URLSearchParams(choices).toString()
  return `/team/${encodeURIComponent(team)}/settings${page === 'general' ? '' : `/${page}`}${query === '' ? '' : `?${query}`}`
}

/** What a project's own page of settings has, for an address that names one of them. */
export const projectSettings: readonly SettingEntry[] = [
  { id: 'project-name', name: 'Name' },
  { id: 'project-description', name: 'Description' },
  { id: 'project-state', name: 'State' },
  { id: 'project-dates', name: 'Dates' },
  { id: 'project-lead', name: 'Lead' },
  { id: 'project-color', name: 'Color', folded: true },
  { id: 'project-priority', name: 'Priority', folded: true },
  { id: 'project-labels', name: 'Labels', folded: true },
  { id: 'project-lead-name', name: 'Lead’s name in this project', folded: true, ifMissing: 'You can set a project-specific name only for a lead who assigns work on this project.' },
  { id: 'project-permissions', name: 'Permissions' },
  { id: 'project-chats', name: 'Chats and memory' },
  { id: 'project-reviews', name: 'Reviews' },
  { id: 'project-trash', name: 'Move project to Trash' },
]
