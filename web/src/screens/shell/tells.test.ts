import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'

// ⌘Z takes back the last change of this window, so it has to know each one. One that it isn't told
// of would be passed over, and it would take back the change before. This reads the screens and
// finds every place that sends something the core can take back and tells nobody.

const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8')
/** What the core can take back. `undo` itself goes on to the change before, see `undoing.tsx`. */
const canGoBack = [...read('../../../../crates/core/src/undo_rules.rs').matchAll(/\("(\w+)", Ok\(\(\)\)\)/g)]
  .flatMap(([, name = '']) => (name === 'undo' ? [] : name === 'create_issue' ? ['create', 'file_issue'] : [name]))
/** What a screen may send by itself, because it tells ⌘Z right there or belongs to what does. */
const helpers = ['shell/noted.ts', 'shell/undoing.tsx', 'issue/means-changes.ts', 'issue/sent.ts']

/** Lines that tell nobody of a change, in the source of one file. What follows the name of a field
    is what the call is about: "place" in there is a place, and not the call of that name. */
function silentIn(source: string): string[] {
  const changes = new RegExp(String.raw`\bstore\.(?:edit|place)\b|\b(?:send|call)\(.*(?:(?<!\w: )\{ (?:owner: \{ |window: \{ )?(?:${canGoBack.join('|')}): |'(?:un)?relate')`)
  // A form that gives `sent` to `useSend` tells of all that it sends.
  const doesItsForm = /\buseSend\(undoing\.sent\)/.test(source)
  const lines = source.split('\n')
  return lines.filter((line, i) => {
    if (/^\s*(?:\/\/|\*|\/\*)/.test(line)) return false
    // The store's own field tells nobody. `noted.ts` has the same one, and that does.
    if (/^import .*\buseField\b.*store\/hooks/.test(line)) return true
    if (!changes.test(line) || (doesItsForm && !line.includes('store.'))) return false
    // Right there, or the answer is kept and given on below.
    const told = /\banswer\b.* = /.test(line) ? /\b(?:said|undoing\.sent)\(answer\b/.test(lines.slice(i + 1, i + 4).join('\n')) : /\b(?:said|undoing\.sent)\(/.test(line)
    return !told
  }).map((line) => line.trim())
}

test('the list of what can be taken back is found in the core', () => {
  expect(canGoBack).toEqual(expect.arrayContaining(['edit', 'trash', 'put_back', 'relate', 'unrelate', 'move_to_team', 'join_labels', 'place', 'file_issue']))
  expect(canGoBack).not.toContain('comment')
})

test('no screen changes something without telling ⌘Z', () => {
  const screens = join(import.meta.dirname, '..')
  const files = readdirSync(screens, { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.tsx?$/.test(path) && !/\.test\.|made-up/.test(path) && !helpers.includes(path))
  expect(files.length).toBeGreaterThan(100)
  const silent = files.flatMap((path) => silentIn(readFileSync(join(screens, path), 'utf8')).map((line) => `${path}: ${line}`))
  expect(silent).toEqual([])
})
