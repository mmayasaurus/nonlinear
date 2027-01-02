import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import { screens } from '../all.ts'
import { find } from '../shell/router.tsx'
import { isBuilt } from '../shell/screen.ts'
import { movedTo, oldAddresses } from './moves.ts'
import { outside, projectSettings, settingById, settingHref, settingsPages, teamSettingById, teamSettingsPages, type SettingEntry, type SettingsPage } from './table.ts'

const built = screens.filter(isBuilt)
const pages = Object.entries(settingsPages as Readonly<Record<string, SettingsPage>>)
const ofTeam: readonly (readonly [string, readonly SettingEntry[]])[] = Object.entries(teamSettingsPages).map(([id, { settings }]) => [id, settings])
const all: readonly (SettingEntry & { screen?: string })[] = [...pages.flatMap(([, { settings }]) => settings), ...outside, ...ofTeam.flatMap(([, settings]) => settings), ...projectSettings]
const src = join(import.meta.dirname, '../..')

/** Every file with words for people in it. */
function texts(from: string, ends: readonly string[]): { file: string; text: string }[] {
  return readdirSync(from, { withFileTypes: true, recursive: true }).flatMap((entry) => {
    const file = join(entry.parentPath, entry.name)
    if (!entry.isFile() || !ends.some((end) => entry.name.endsWith(end)) || /\.test\.|_tests?\.rs$|\/tests\/|node_modules|\/target\/|made-up|\/gallery\//.test(file)) return []
    return [{ file, text: readFileSync(file, 'utf8') }]
  })
}

test('no setting stands twice', () => {
  const ids = all.map(({ id }) => id)
  expect(ids.filter((id, at) => ids.indexOf(id) !== at)).toEqual([])
  for (const [id, settings] of [...pages.map(([id, { settings }]) => [id, settings] as const), ...ofTeam]) {
    const names = settings.map(({ name, section }) => `${section ?? ''} > ${name}`)
    expect(new Set(names).size, id).toBe(names.length)
  }
  // Each has its row on exactly one page. Some rows are written for a whole list at once.
  const code = texts(join(src, 'screens'), ['.tsx'])
  const makes: Readonly<Record<string, string>> = { 'tell-me.': 'preferences/notifications.tsx', 'finding.': 'preferences/finding.tsx' }
  for (const { id } of all) {
    if (outside.some((one) => one.id === id && one.section === undefined)) continue
    const many = Object.keys(makes).find((begins) => id.startsWith(begins))
    const files = code.filter(({ text }) => text.includes(`data-setting="${id}"`) || text.includes(`setting="${id}"`) || text.includes(`<Setting id="${id}"`) ||
      new RegExp(`<Setting\\s+id="${id.replaceAll('.', '\\.')}"`).test(text)).map(({ file }) => file)
    if (many !== undefined && files.length === 0) {
      const field = id.slice(many.length)
      const text = code.find(({ file }) => file.endsWith(makes[many] ?? ''))?.text ?? ''
      expect(text.includes(`field="${field}"`) || text.includes('id={`tell-me.${id}`}'), id).toBe(true)
    } else {
      // Two files of one folder draw the same row at different moments, such as while it loads.
      const folders = new Set(files.map((file) => dirname(file)))
      expect(folders.size, `${id}: ${files.join(', ')}`).toBe(1)
    }
  }
})

test('every old address opens its setting', () => {
  const to: Readonly<Record<string, string>> = {
    '/preferences': '/settings',
    '/preferences/general': '/settings',
    '/preferences?setting=tell-me': '/settings/notifications?setting=tell-me',
    '/preferences?setting=tell-me.stuck': '/settings/notifications?setting=tell-me.stuck',
    '/preferences/look': '/settings/appearance',
    '/preferences/look?part=colors': '/settings/appearance?setting=own-colors',
    '/preferences/look?part=fonts': '/settings/appearance?setting=font',
    '/preferences/look?part=icons': '/settings/appearance?setting=icons',
    '/preferences/look?look=built-in': '/settings/appearance?look=built-in',
    '/preferences/docs': '/settings?setting=word-count',
    '/preferences/docs?from=mail': '/settings?setting=word-count&from=mail',
    // A setting that the address names wins, and nothing else behind the "?" gets lost.
    '/preferences/look?part=colors&setting=icons': '/settings/appearance?setting=icons',
    '/preferences/permissions?group=ai&from=mail': '/settings/permissions?setting=by-ai&from=mail',
    '/preferences?setting=tell-me&from=mail': '/settings/notifications?setting=tell-me&from=mail',
    '/preferences/practice?setting=practice': '/settings?setting=practice',
    '/preferences/practice': '/settings?setting=practice',
    '/preferences/practice?away=1': '/settings/practice?away=1',
    '/preferences/finding': '/settings/search',
    '/preferences/backups': '/settings/backups',
    '/preferences/backups?go_back=123': '/settings/backups?go_back=123',
    '/preferences/permissions': '/settings/permissions',
    '/preferences/permissions?group=ai': '/settings/permissions?setting=by-ai',
    '/preferences/permissions?group=team.3': '/settings/permissions?group=team.3',
    '/preferences/chats': '/settings/chats?setting=long-chat',
    '/crew/crew': '/crew',
    '/crew/crew?agent=7': '/crew?agent=7',
    '/crew?setting=chat-context': '/settings/chats?setting=chat-context',
    '/crew?setting=long-chat': '/settings/chats?setting=long-chat',
    '/crew/folders': '/settings/permissions?setting=ask-about-folders',
    '/crew/conversations': '/settings/chats?setting=keep-conversations',
    '/crew/hooks': '/settings/accounts?setting=manage-hooks',
    '/crew/accounts': '/settings/accounts',
    '/crew/accounts?setting=api-keys': '/settings/accounts?setting=api-keys',
    '/crew/models': '/settings/models',
    '/crew/rules?for=project-3': '/settings/rules?for=project-3',
    '/crew/rules?gets=3&at=2': '/settings/rules?gets=3&at=2',
    '/crew/tools?show=skills': '/settings/tools?show=skills',
    '/crew/worktrees': '/worktrees',
    '/team/TST/settings/general': '/team/TST/settings',
    '/team/TST/settings/statuses': '/team/TST/settings/issue-fields?setting=team-statuses',
    '/team/%/settings/proof': '/team/%25/settings/reviews',
    '/team/TST/settings/labels': '/team/TST/settings/issue-fields?setting=team-labels',
    '/team/TST/settings/fields': '/team/TST/settings/issue-fields?setting=team-fields',
    '/team/TST/settings/proof': '/team/TST/settings/reviews',
    '/team/TST/settings/proof?setting=team-triage-needs': '/team/TST/settings/planning?setting=team-triage-needs',
    '/team/TST/settings?setting=team-cycles': '/team/TST/settings/planning?setting=team-cycles',
    // What is the right address already stays.
    '/crew': '',
    '/crew?agent=7': '',
    '/crew?talk=change': '',
    '/crew?setting=add-agent': '',
    '/settings': '',
    '/settings/appearance?setting=font': '',
    '/team/TST/issues': '',
    '/team/TST/settings': '',
    '/team/TST/settings?setting=team-name': '',
    '/team/TST/settings/github?git=merging': '',
    '/team/TST/settings/templates?template=new&scope=all': '',
  }
  for (const [old, now] of Object.entries(to)) expect(movedTo(old) ?? '', old).toBe(now)
  for (const old of oldAddresses) expect(movedTo(old), old).toBeDefined()
  // Each leads to a page that is there and, if it names a row, to one that stands on that page.
  for (const now of [...Object.values(to).filter(Boolean), ...[...pages.flatMap(([, { settings }]) => settings), ...outside].map(({ id }) => settingHref(id))]) {
    const at = new URL(now, 'http://here')
    const found = find(built, at.pathname)
    expect(found, now).toBeDefined()
    const named = at.searchParams.get('setting')
    if (named !== null) {
      expect(settingById(named) ?? teamSettingById(named), now).toBeDefined()
      expect(movedTo(now), now).toBeUndefined()
    }
  }
})

test('More options never hides rights, money or loss', () => {
  // What is folded, in full. Whoever adds to it looks first: nothing here may grant a right, cost
  // money, lose something or weaken a protection.
  const folded = all.filter((one) => one.folded).map(({ id }) => id).filter((id) => !/^(tell-me|finding)\./.test(id))
  expect(folded).toEqual(['the-command-non', 'fonts-by-area', 'project-color', 'project-priority', 'project-labels', 'project-lead-name'])
  expect(all.filter(({ id, folded: isFolded }) => isFolded && id === 'finding.engine')).toEqual([])
  for (const page of ['permissions', 'accounts', 'models', 'backups', 'chats', 'rules', 'tools'] as const) {
    expect((settingsPages[page].settings as SettingsPage['settings']).filter((one) => one.folded), page).toEqual([])
  }
})

test('every path in the app and the guide exists', () => {
  const named = new Map(pages.map(([, { name, settings }]) => [name, new Set(settings.flatMap(({ name, section }) => [name, section ?? name]))]))
  const inTeam = new Map(ofTeam.map(([id, settings]) => [teamSettingsPages[id as keyof typeof teamSettingsPages].name as string, new Set(settings.flatMap(({ name, section }) => [name, section ?? name]))]))
  const wrong: string[] = []
  const root = join(src, '../..')
  const files = [
    ...texts(src, ['.ts', '.tsx']), ...texts(join(root, 'web/guide'), ['.md']), ...texts(join(root, 'docs/guide'), ['.md']),
    ...texts(join(root, 'crates'), ['.rs', '.txt']),
  ].filter(({ file }) => !file.includes('/screens/settings/'))
  for (const { file, text: written } of files) {
    const short = file.slice(root.length + 1)
    const text = written.replaceAll('**', '')
    // As in "Settings > Permissions > By AI", also with arrows and with the names in bold.
    for (const { 0: path, index: at } of text.matchAll(/(?<![\w’] )\bSettings (?:>|→|&gt;) [^.,;:"`”)\n]+/g)) {
      const [, page = '', ...rest] = path.split(/ (?:>|→|&gt;) /).map((part) => part.trim())
      const rows = [...named.keys()].find((name) => page === name || page.startsWith(`${name} `) || page.startsWith(`${name}’`) || page.startsWith(`${name}'`))
      // The Codex app has settings of its own.
      if (/\bCodex\b/.test(text.slice(Math.max(0, at - 400), at)) && page.startsWith('Hooks')) continue
      if (rows === undefined) wrong.push(`${short}: ${path}`)
      else for (const row of rest) if (![...(named.get(rows) ?? [])].some((name) => row === name || row.startsWith(`${name} `))) wrong.push(`${short}: ${path}`)
    }
    for (const [path] of text.matchAll(/\bTeam settings (?:>|→|&gt;) [^.,;:"`”)\n]+/gi)) {
      const [, page = '', ...rest] = path.split(/ (?:>|→|&gt;) /).map((part) => part.trim())
      const rows = [...inTeam].find(([name]) => page === name || page.startsWith(`${name} `))?.[1]
      if (!rows || rest.some((row) => ![...rows].some((name) => row === name || row.startsWith(`${name} `)))) wrong.push(`${short}: ${path}`)
    }
    // The names of the two places that are one now.
    for (const [old] of text.matchAll(/\b(?:in|open|under|use|check|choose|from) (?:Crew and accounts|Preferences)\b[^\n]{0,60}/gi)) wrong.push(`${short}: ${old}`)
  }
  expect(wrong).toEqual([])
})
