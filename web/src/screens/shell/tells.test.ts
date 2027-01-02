import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { dayAt, later } from '../../parts/days.ts'
import { saysNoWayBack, wayBack, waysBack } from './way-back.ts'

// ⌘Z takes back the last change of this window, so it has to know each one. One that it isn't told
// of would be passed over, and it would take back the change before. This reads the screens and
// finds every place that sends something the core can take back and tells nobody.

const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8')
/** What the core can take back. `undo` itself goes on to the change before, see `undoing.tsx`. Of the
    checks it is only one that waits for the owner, and those of this window are the owner's own. */
const canGoBack = [...read('../../../../crates/core/src/undo_rules.rs').matchAll(/\("(\w+)", Ok\(\(\)\)\)/g)]
  .flatMap(([, name = '']) => (name === 'undo' || name === 'check' ? [] : name === 'create_issue' ? ['create', 'file_issue'] : [name]))
/** What a screen may send by itself, because it tells ⌘Z right there or belongs to what does. */
const helpers = ['shell/noted.ts', 'shell/undoing.tsx', 'issue/means-changes.ts', 'issue/sent.ts']

/** Lines that tell nobody of a change, in the source of one file. What follows the name of a field
    is what the call is about: "place" in there is a place, and not the call of that name. */
function silentIn(source: string): string[] {
  const changes = new RegExp(String.raw`\bstore\.(?:edit|place)\b|\b(?:send|call)\(.*(?:(?<!\w: )\{ (?:owner: \{ |window: \{ (?:chats: \{ )?)?(?:${canGoBack.join('|')}): |'(?:un)?relate')`)
  // A form that gives `sent` to `useSend` tells of all that it sends.
  const doesItsForm = /\buseSend\(undoing\.sent\)/.test(source)
  const lines = source.split('\n')
  return lines.filter((line, i) => {
    if (/^\s*(?:\/\/|\*|\/\*)/.test(line)) return false
    // The store's own field tells nobody. `noted.ts` has the same one, and that does.
    if (/^import .*\buseField\b.*store\/hooks/.test(line)) return true
    if (!changes.test(line) || (doesItsForm && !line.includes('store.'))) return false
    // Right there, or the answer is kept and given on below.
    const told = /\banswer\b.* = /.test(line) ? /\b(?:said|undoing\.sent)\(answer\b/.test(lines.slice(i + 1, i + 5).join('\n')) : /\b(?:said|undoing\.sent)\(/.test(line)
    return !told
  }).map((line) => line.trim())
}

test('the list of what can be taken back is found in the core', () => {
  expect(canGoBack).toEqual(expect.arrayContaining(['edit', 'trash', 'put_back', 'relate', 'unrelate', 'move_to_team', 'join_labels', 'place', 'file_issue']))
  expect(canGoBack).not.toContain('comment')
})

const screens = join(import.meta.dirname, '..')
const sources = ['.', '../parts/actions'].flatMap((folder) =>
  readdirSync(join(screens, folder), { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.tsx?$/.test(path) && !/\.test\.|made-up/.test(path))
    .map((path) => ({ path: join(folder, path), source: readFileSync(join(screens, folder, path), 'utf8') })))

test('no screen changes something without telling ⌘Z', () => {
  const files = sources.filter(({ path }) => !helpers.includes(path))
  expect(files.length).toBeGreaterThan(100)
  const silent = files.flatMap(({ path, source }) => silentIn(source).map((line) => `${path}: ${line}`))
  expect(silent).toEqual([])
  expect(silentIn('sending.send({ window: { chats: { leave_offer: { id, seal } } } })')).toHaveLength(1)
})

test('⌘Z is told what was saved by whatever stays with the change, and not by its first answer', () => {
  // The first answer is over with a no, and "Save it again" can still come. `then` of the store hears of that too.
  const byFirst = /\b(?:answer|sent)\.then\((?:(?!\n {0,4}\S)[\s\S]){0,300}?undoing\.(?:noted|changed)\(|undoing\.(?:noted|changed)\([^\n]*\bawait\b/
  const found = sources.filter(({ source }) => byFirst.test(source)).map(({ path }) => path)
  expect(found).toEqual([])
  expect("answer.then(\n      (events) => {\n        undoing.noted(events, [])").toMatch(byFirst)
})

/** Those that the core calls something else than whoever sends them. */
const inTheCore: Partial<Record<string, string>> = {
  tell_at: 'set_pref', submit: 'create_issue', triage_rule: 'set_triage_rule', create: 'create_issue', file_issue: 'create_issue', note_to_issue: 'create_issue', pick_to_issue: 'create_issue', edit_issue: 'edit', mark_done: 'done', ask_answered: 'report_answer',
  change_hooks: 'note_hooks', code_run_send: 'attach_printed',
  'chat lead': 'chat_lead', 'chat take_offer': 'take_offer', 'chat leave_offer': 'leave_offer',
  'chat new': 'chat_new', 'chat say': 'chat_say', 'chat go_on': 'chat_again', 'chat ask_again': 'chat_again', 'chat refresh': 'refresh_action',
  'chat tune': 'chat_tune', 'chat model': 'chat_set_model', 'chat rename': 'chat_rename', 'chat branch': 'chat_branch', 'chat chapter': 'chat_chapter', 'chat suggestion': 'set_pref', 'chat usual': 'set_tuning_usual',
  'chat keep_conversations': 'keep_conversations', 'chat bring_in': 'bring_in', 'chat mac_llama': 'mac_llama',
  'chat mac_add': 'mac_model_add', 'chat mac_change': 'mac_model_change',
  edit_folder: 'write_docs_text',
  issue_for_pull: 'create_issue',
}

test('⌘Z stops at a proposal that ended a claim before reaching an earlier edit', () => {
  const op = { window: { chats: { take_offer: { id: 2, seal: 'seen', taken: [] } } } }
  expect(wayBack(op)).toBe('after answer')
  expect(wayBack(op, [])).toBe('none')
  expect(saysNoWayBack(op, undefined)).toContain('Give the issue to somebody instead.')
  expect(wayBack(op, [3])).toBe('goes back')
})

test('⌘Z knows of each call whether the core takes it back, and says no more than the core does', () => {
  // A name of the core, and why it can't be taken back: the words themselves, or what they are called.
  const rules = read('../../../../crates/core/src/undo_rules.rs').replace(/\\\n\s*/g, '')
  const words = new Map([...rules.matchAll(/const (\w+): &str\s*=\s*"((?:[^"\\]|\\.)*)"/g)].map(([, name = '', text = '']) => [name, text]))
  const whys = new Map([...rules.matchAll(/\(\s*"([\w.]+)",\s*(?:Ok\(\(\)\)|Err\(\s*(?:"((?:[^"\\]|\\.)*)"|(\w+)),?\s*\)),?\s*\)/g)]
    .map(([, name = '', text, its]) => [name, text ?? (its === undefined ? '' : words.get(its) ?? '?')]))
  whys.set('check', words.get('CHECKED') ?? '?')
  expect(whys.size).toBeGreaterThan(80)
  const today = dayAt(Date.now())
  const tomorrow = later(today, { days: 1 })
  const dates = (start: string) => wayBack({ owner: { cycle_dates: { cycle: 2, starts_on: start, ends_on: later(tomorrow, { days: 6 }), from: [tomorrow, later(tomorrow, { days: 7 })] } } })
  expect(dates(today)).toBe('none')
  expect(dates(tomorrow)).toBe('goes back')
  const said = Object.entries(waysBack).map(([name, way]) => ({ name, way, why: whys.get(inTheCore[name] ?? name) }))
  expect(said.filter(({ why }) => why === undefined || why === '?')).toEqual([])
  expect(said.filter(({ way, why }) => (way === 'goes back') !== (why === ''))).toEqual([])
  expect(said.filter(({ way, why = '' }) => typeof way === 'object' && way.instead !== undefined && !why.endsWith(way.instead))).toEqual([])
  // Something new is never passed over: that is what ⌘Z would do with it by itself.
  const isNew = (why = '') => /^You can['’]t undo (?:creating|adding)\b/.test(why)
  expect(said.filter(({ way, why }) => isNew(why) && typeof way !== 'object')).toEqual([])
  expect(said.filter(({ why }) => isNew(why)).map(({ name }) => name).sort()).toEqual([
    'add_account', 'add_crew', 'add_docs_folder', 'add_font', 'add_label_to_team', 'add_link', 'add_note', 'add_project', 'add_status', 'add_team', 'attach', 'canvas_new', 'chat branch', 'chat mac_add', 'chat new', 'comment', 'decide_from', 'duplicate_page', 'learn', 'new_page', 'resolve', 'save_look',
  ])
})

test('“Move it to Trash instead” is said only where this window can do that', () => {
  const kinds = { add_docs_folder: 'docs_folder', new_page: 'page', duplicate_page: 'page', canvas_new: 'canvas', add_note: 'note', comment: 'comment', decide_from: 'fact', learn: 'fact', attach: 'file', add_team: 'team', add_project: 'project', add_label_to_team: 'label', add_crew: 'crew', 'chat new': 'chat' } as const
  const can = (kind: string) => sources.some(({ source }) => new RegExp(String.raw`(?:\btrash: \[|\bwhat=\{)\{ kind: '${kind}'`).test(source))
  for (const [call, kind] of Object.entries(kinds)) {
    const way = waysBack[call as keyof typeof kinds]
    expect([call, typeof way === 'object' && way.instead !== undefined]).toEqual([call, can(kind)])
  }
})
