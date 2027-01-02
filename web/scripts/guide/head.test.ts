import { expect, test } from 'vitest'
import { readHead } from './head.ts'
import { shapeFaults } from './shape.ts'

const file = 'guide/articles/bring-back.md'
const source = `---
title: Bring something back
chapter: Issues and the board
words: [restore, recover, bin]
files: [web/src/screens/trash/]
gallery: [prefs?show=Trash]
checked: 2026-12-30 915a9784f6
tried: 2026-12-30 0.1.0
---
You can put it back.

## Steps
1. Open the trash.
2. Press \`button:Put back\`.
`

test('the build points to the line to mend, including a missing or incomplete record of a try', () => {
  const read = (from: string, to: string) => readHead(file, source.replace(from, to))
  expect(readHead(file, source.replaceAll('\n', '\r\n'))).toMatchObject({
    id: 'bring-back', kind: 'to-do', first: 'You can put it back.',
    checked: { day: '2026-12-30', commit: '915a9784f6' }, tried: { day: '2026-12-30', version: '0.1.0' },
  })
  expect(read('2026-12-30 0.1.0', 'not yet')).toMatchObject({ tried: null })
  expect(read('tried: 2026-12-30 0.1.0', 'tried: 2026-12-30 0.1.0\ntip: { rule: long-chat, says: "Nonlinear can write the handoff.", setting: long-chat }')).toMatchObject({
    tip: { rule: 'long-chat', says: 'Nonlinear can write the handoff.', setting: 'long-chat' },
  })
  expect(read('tried: 2026-12-30 0.1.0', 'tried: 2026-12-30 0.1.0\ntip: { rule: long-chat, says: "Hi", setting: a, action: b }')).toContainEqual(expect.objectContaining({ file, line: 9 }))
  for (const [from, to, line] of [
    ['chapter:', 'chapters:', 3],
    ['bin]', 'recover]', 4],
    ['checked: 2026-12-30', 'checked: 2026-02-30', 7],
    [' 0.1.0', '', 8],
    ['tried: 2026-12-30 0.1.0', '', 9],
    ['\n---\n', '\n', 1],
  ] as const) {
    expect(read(from, to), from).toContainEqual(expect.objectContaining({ file, line }))
  }
})

test('a long introduction, a lost step and a warning buried in too many words are caught', () => {
  function faults(text: string) {
    const read = readHead(file, source)
    if (Array.isArray(read)) throw new Error(JSON.stringify(read))
    return shapeFaults({ ...read, text })
  }
  const steps = (n: number) => '\n\n## Steps\n' + '1. Do this.\n'.repeat(n)
  expect(faults('One. Two? Three.' + steps(7))).toEqual([])
  expect(faults('One. Two? Three. Four.' + steps(1))).not.toEqual([])
  expect(faults('Choose one.' + steps(8))).not.toEqual([])
  expect(faults('Press **G**.\n\n## Steps\n1. Press `⌘K`.')).toHaveLength(2)
  expect(faults('Choose one.\n\n## Steps\nWhat now?')).not.toEqual([])
  expect(faults('word '.repeat(396) + '**last**.' + steps(1))).toEqual([])
  expect(faults('word '.repeat(398) + steps(1))).not.toEqual([])
  expect(faults('See [the note][more].' + steps(1) + '\n[more]: https://example.com')).not.toEqual([])
  const says = faults('Just press it! It is obviously easy. Simply try.' + steps(1)).map((one) => one.says).join(' ').toLowerCase()
  for (const word of ['just', '!', 'obviously', 'easy', 'simply']) expect(says).toContain(word)
})
