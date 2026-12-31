import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { anything } from './anything.ts'

// An open history asks anew when one of the parts in `anything` changes. This reads the core, which
// says for each kind of event which parts it changes, and compares the two.

const read = (path: string) => readFileSync(join(import.meta.dirname, '../../../../crates/core/src', path), 'utf8')

/** Each kind of event that one function of `changes.rs` names, with the parts that go with it. */
function kindsIn(source: string, name: string): [string, string[]][] {
  const body = source.slice(source.indexOf(`fn ${name}(`)).split(/^\}/m)[0]?.replace(/\/\/.*$/gm, '') ?? ''
  const kinds = [...body.matchAll(/((?:"[\w.]+"\s*\|?\s*)+)=>\s*\{?\s*\(?\s*&(Part::ALL|\[[^\]]*\])/g)].flatMap(([, names = '', parts = '']) => {
    const all = parts === 'Part::ALL' ? ['all'] : [...parts.matchAll(/Part::(\w+)/g)].map(([, part = '']) => part.toLowerCase())
    return [...names.matchAll(/"([\w.]+)"/g)].map(([, kind = '']): [string, string[]] => [kind, all])
  })
  // Else this doesn't read all of them any more, and would miss a part without a word.
  expect(kinds.map(([kind]) => kind).sort()).toEqual([...body.matchAll(/"([\w.]+)"/g)].map(([, kind]) => kind).sort())
  return kinds
}

test('an open history hears of every part that the core names for an event with a line in it', () => {
  // The only kind that never has one. If the core leaves out more, this has to know them.
  // The burst filter also compares kinds, but still shows one reaction.
  const shown = /const SHOWN: &str = "([^"]+)"/.exec(read('history.rs'))?.[1] ?? ''
  const left = [...shown.matchAll(/events\.kind <> '([\w.]+)'/g)].map(([, kind]) => kind)
  expect(left).toEqual(['draft.set'])
  const source = read('changes.rs')
  const kinds = [...kindsIn(source, 'changed_by'), ...kindsIn(source, 'also_changed_by')]
  expect(kinds.length).toBeGreaterThan(100)
  const missed = kinds.filter(([kind, parts]) => !left.includes(kind) && parts.some((part) => part !== 'all' && !(anything as readonly string[]).includes(part)))
  expect(missed).toEqual([])
  expect(kinds).toContainEqual(['tokens.count', ['usage']])
})
