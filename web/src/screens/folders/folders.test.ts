import { expect, test } from 'vitest'
import type { OutsideChange } from './made-of.ts'
import { changeInWords, folderOf, kindInWords, propertiesOf, waysTo } from './words.ts'
import { draftOffset, writtenLines } from './written-lines.ts'

const today = '2026-12-29'

test('what stands above the text of a note is read as other programs write it', () => {
  const note = ['---', 'tags: [phone, ideas]', 'created: 2026-11-30', 'also:', '  - one', '  - "two"', 'left:', '---', '', 'The text.', '']
  expect(propertiesOf(note.join('\n'), today)).toEqual({
    above: 9,
    properties: [{ name: 'tags', value: 'phone, ideas' }, { name: 'created', value: 'November 30' }, { name: 'also', value: 'one, two' }, { name: 'left', value: '' }],
  })
  expect(propertiesOf(note.join('\r\n'), today)).toEqual(propertiesOf(note.join('\n'), today))
})

test('a list in one line is read point by point, and a comma between quotes is one of the words', () => {
  const read = (value: string) => propertiesOf(`---\ntags: ${value}\n---\n`, today).properties[0]?.value
  expect(read('["a", "b"]')).toBe('a, b')
  expect(read(`['one, two', three, "don't"]`)).toBe("one, two, three, don't")
  expect(read("[don't, can't]")).toBe("don't, can't")
  expect(read('[2026-11-30, "2026-12-01"]')).toBe('November 30, December 1')
  expect(read('"[[Phone app]]"')).toBe('[[Phone app]]')
  expect(read('[]')).toBe('')
})

test('a line of dashes that ends nowhere, or stands further down, is a part of the text', () => {
  for (const text of ['---\nNo end', 'Words\n---\ntags: a\n---', '', '--- \na: b\n---']) expect(propertiesOf(text, today)).toEqual({ above: 0, properties: [] })
  // Nothing is left out without a word: what isn't understood is shown as it was written.
  expect(propertiesOf('---\na: b\n  c: d\n---\n', today).properties).toEqual([{ name: 'a', value: 'b, c: d' }])
})

test('unrecognized lines and comments at the head of a note are shown too, not dropped', () => {
  expect(propertiesOf('---\n# kept for Obsidian\ntags: [phone]\n# second comment\n---\n\nBody', today)).toEqual({
    above: 6,
    properties: [
      { name: '', value: '# kept for Obsidian' },
      { name: 'tags', value: 'phone' },
      { name: '', value: '# second comment' },
    ],
  })
  expect(propertiesOf('---\njust a line\n---\nBody', today)).toEqual({
    above: 3,
    properties: [{ name: '', value: 'just a line' }],
  })
})

test('the lines that the file doesn’t have are found, in short files and in long ones', () => {
  const file = 'a\nb\nc\nd\n'
  expect(writtenLines(file, file)).toEqual([])
  expect(writtenLines(file, 'a\nB\nc\nd\n')).toEqual([{ from: 1, to: 2 }])
  expect(writtenLines(file, 'a\nb\nx\ny\nc\nD\n')).toEqual([{ from: 2, to: 4 }, { from: 5, to: 6 }])
  // What is gone has no line any more.
  expect(writtenLines(file, 'a\nd\n')).toEqual([])
  const saved = 'First\r\nSecond\r\nUpdated\r\nLast'
  const at = saved.indexOf('Updated')
  expect(draftOffset(saved, at, 'New\nFirst\nSecond\nUpdated\nLast')).toBe('New\nFirst\nSecond\n'.length)
  expect(draftOffset(saved, at, 'Second\nUpdated\nLast')).toBe('Second\n'.length)
  expect(draftOffset(saved, at, 'First\nSecond\nLast')).toBe('First\nSecond\n'.length)
  expect(draftOffset(saved, at, 'First\nSecond\n')).toBe('First\n'.length)
  const long = Array.from({ length: 20_000 }, (_, i) => `line ${String(i)}`)
  const began = performance.now()
  expect(writtenLines(long.join('\n'), long.with(15_000, 'mine').join('\n'))).toEqual([{ from: 15_000, to: 15_001 }])
  // Nothing in common at all: all of it counts as written, and nobody waits for it.
  expect(writtenLines(long.join('\n'), long.map((one) => `${one}!`).join('\n'))).toEqual([{ from: 0, to: 20_000 }])
  expect(performance.now() - began).toBeLessThan(2_000)
})

test('where something lies, what it is, and what was done to it', () => {
  expect([folderOf('a'), folderOf('a/b/c.md')]).toEqual(['', 'a/b'])
  expect([waysTo('a'), waysTo('a/b/c.md')]).toEqual([[], ['a', 'a/b']])
  const entry = { path: 'a', name: 'a', at: 0 }
  expect([kindInWords({ ...entry, kind: 'table', count: 1 }), kindInWords({ ...entry, kind: 'folder', count: 1_200 }), kindInWords({ ...entry, kind: 'keys', count: null })]).toEqual(['Table, 1 row', 'Folder, 1,200 inside', 'May hold passwords'])
  const did = (one: OutsideChange['did']) => changeInWords({ id: 1, path: 'a', name: 'a', kind: 'note', at: 0, by: 'owner', did: one })
  expect([did({ lines_added: 1 }), did({ lines_gone: 2 }), did({ lines_changed: 3 }), did({ rows_changed: 1 }), did({ ticked: 2 }), did({ named: 'b' }), did('made'), did('trashed'), did('put_back')]).toEqual([
    'You added 1 line', 'You removed 2 lines', 'You changed 3 lines', 'You changed 1 row', 'You ticked 2 boxes', 'You renamed it from “b”', 'You made it', 'You moved it to your Mac’s Trash', 'You restored it',
  ])
})
