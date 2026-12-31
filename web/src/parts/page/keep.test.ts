import { readdirSync, readFileSync } from 'node:fs'
import { editorStateCtx, parserCtx } from '@milkdown/kit/core'
import type { Node } from '@milkdown/kit/prose/model'
import { NodeSelection, TextSelection, type Command, type EditorState, type Transaction } from '@milkdown/kit/prose/state'
import { expect, test, vi } from 'vitest'
import { carry } from './carry.ts'
import { addBelow, insertLine, insertTable, moveBy, removeBlock, setLink, toggleBox, toggleHighlight, toggleLook, turnInto } from './commands.ts'
import { bare, keptText } from './keep.ts'
import { insertIssues } from './live-blocks.ts'
import { made } from './milkdown.ts'
import { changePicture, leavePicture } from './pictures.ts'
import { putFile } from './uploads.ts'

// Some of these walk through hundreds of changes, and beside other work on the Mac that takes a while.
vi.setConfig({ testTimeout: 30_000 })

// The editor writes into pages that people and agents wrote by hand. A mistake here changes words or
// lines that nobody touched, and nobody would see it at once. `CHANCES=400` tries more by chance.

const folder = new URL('../../../tests/notes/', import.meta.url)
const notes = readdirSync(folder).filter((name) => name.endsWith('.md')).sort().map((name) => ({ name, text: readFileSync(new URL(name, folder), 'utf8') }))
/** Those that are short enough to be read very often. */
const short = notes.filter(({ name }) => !name.startsWith('60-'))
const CHANCES = Number(process.env['CHANCES'] ?? 6)

async function open(text: string) {
  const editor = made(text).enableView(false)
  await editor.create()
  const { ctx } = editor
  return { ctx, state: ctx.get(editorStateCtx), textOf: (now: EditorState) => keptText(ctx, now), read: (written: string) => ctx.get(parserCtx)(written) }
}
/** The same numbers each time. */
function byChance(seed: number) {
  let last = seed
  return (below: number) => {
    last = (Math.imul(last, 1_103_515_245) + 12_345) & 0x7fffffff
    return (last >> 8) % below
  }
}
const lettersOf = (node: Node) => {
  let all = ''
  node.descendants((one) => {
    if (one.isText) all += one.text ?? ''
    else if (one.type.name === 'html') all += String(one.attrs['value'])
  })
  // A sign of Markdown can come or go where somebody cuts a remark or a formula in two.
  return all.replace(/[^\p{L}\p{N}]+/gu, '')
}

test('every note comes back as it was, and one changed word changes nothing else', async () => {
  let [exact, others] = [0, 0]
  for (const { name, text } of notes) {
    const { state, textOf } = await open(text)
    expect(textOf(state), name).toBe(text)
    const words: { from: number; word: string; end: number | undefined }[] = []
    state.doc.descendants((node, pos, parent) => {
      const all = node.isText ? [...(node.text ?? '').matchAll(/[\p{L}\p{N}\p{M}]+/gu)] : []
      const word = all[Math.floor(all.length / 2)]
      if (word) words.push({ from: pos + word.index, word: word[0], end: parent?.type.spec.code === true ? undefined : state.doc.resolve(pos).end() })
    })
    const every = Math.ceil(words.length / 60)
    for (const { from, word, end } of words.filter((_, i) => i % every === 0)) {
      const now = textOf(state.apply(state.tr.replaceWith(from, from + word.length, state.schema.text('zebra', state.doc.nodeAt(from)?.marks))))
      const isExact = [...text.matchAll(new RegExp(word, 'gu'))].some(({ index }) => `${text.slice(0, index)}zebra${text.slice(index + word.length)}` === now)
      if (isExact) exact++
      else others++
      // Whoever types makes one behind every word, and the page is saved in between.
      if (end !== undefined) expect(textOf(state.apply(state.tr.insertText(' ', end))), `${name}: a blank behind “${word}”`).toBe(text)
    }
  }
  // A heading with a line below it, for one: that line grows with the word.
  expect({ exact, others }).toEqual({ exact: 704, others: 5 })
}, 60_000)

test('what the editor would show wrong stays as it is, also in a quote or a list, and a page can begin with nothing', async () => {
  const odd = ['| only | a head |\n|:--|--:|', '$$\na \\_ b\n$$', '%%\nhidden * words\n%%', '| a |\n|---|\n| b | too long |']
  const holders = [(text: string) => text, (text: string) => text.replace(/^/gm, '> '), (text: string) => `> [!tip] Title\n>\n${text.replace(/^/gm, '> ')}`, (text: string) => `- a point\n\n${text.replace(/^/gm, '  ')}`]
  for (const text of holders.flatMap((hold) => odd.map((one) => `A word before.\n\n${hold(one)}\n\n* another\n* list\n`))) {
    const { state, textOf } = await open(text)
    expect(textOf(state)).toBe(text)
    expect(textOf(state.apply(state.tr.insertText('Zebra ', 1)))).toBe(`Zebra ${text}`)
  }
  const { state, textOf } = await open('')
  expect(textOf(state)).toBe('')
  expect(textOf(state.apply(state.tr.insertText('First words', 1)))).toBe('First words\n')
}, 20_000)

test('where a link by its name leads stays, also if all around it is taken out or joined', async () => {
  const text = 'See [the list][list].\n\nA spacer.\n\nThree.\n\n[list]: https://example.org/list\n\nFour.\n\nFive.\n'
  const { state, textOf } = await open(text)
  const starts: number[] = []
  state.doc.forEach((_, at) => starts.push(at))
  const [, , three = 0, four = 0, five = 0] = starts
  for (const tr of [state.tr.delete(three, five), state.tr.join(four), state.tr.delete(three + 2, four + 3), state.tr.delete(0, state.doc.content.size)]) {
    expect(textOf(state.apply(tr))).toContain('[list]: https://example.org/list\n')
  }
})

test('whatever is changed by chance, every letter in the editor is in the text', async () => {
  for (const [seed, { name, text }] of short.entries()) {
    const random = byChance(seed + 1)
    const { state: start, textOf, read } = await open(text)
    for (let round = 0; round < CHANCES; round++) {
      let state = start
      for (let left = 1 + random(6); left > 0; left--) {
        const all: { node: Node; pos: number; parent: Node; index: number }[] = []
        state.doc.descendants((node, pos, parent, index) => {
          if (parent) all.push({ node, pos, parent, index })
        })
        const one = all[random(all.length)]
        if (!one) continue
        const { node, pos, parent, index } = one
        const { tr } = state
        const isOutermost = parent.type.name === 'doc' && node.type.name !== 'frontmatter'
        const paragraph = (words: string) => state.schema.node('paragraph', null, state.schema.text(words))
        const before = index > 0 ? parent.child(index - 1) : undefined
        const kind = random(7)
        try {
          if (kind === 0 && node.isTextblock && node.type.name !== 'frontmatter' && node.content.size > 0) tr.insertText('zebra', pos + 1 + random(node.content.size))
          else if (kind === 1 && isOutermost) tr.insert(pos + node.nodeSize, paragraph('Something new.'))
          else if (kind === 2 && isOutermost && parent.childCount > 1 && node.type.name !== 'footnote_definition') tr.delete(pos, pos + node.nodeSize)
          else if (kind === 3 && isOutermost && before && before.type.name !== 'frontmatter') tr.delete(pos, pos + node.nodeSize).insert(pos - before.nodeSize, node)
          else if (kind === 4 && node.type.name === 'list_item') tr.insert(pos + node.nodeSize, node.type.create(node.attrs, paragraph('A new point')))
          else if (kind === 5 && isOutermost && node.type.name === 'paragraph' && node.content.size > 2) tr.split(pos + 2 + random(node.content.size - 1))
          else if (kind === 6 && node.isText && node.nodeSize > 4 && parent.type.name !== 'frontmatter') tr.delete(pos + 1, pos + 2 + random(node.nodeSize - 2))
          else continue
        } catch {
          // The page can't be like that, and so nobody can make it so.
          continue
        }
        state = state.apply(tr)
      }
      const written = textOf(state)
      expect(lettersOf(read(written)), `${name}, round ${String(round)}:\n${written}`).toBe(lettersOf(bare(state.doc)))
    }
  }
}, 60_000)

test('what others write beside the cursor brings no word twice, takes none, and leaves the cursor’s block alone', async () => {
  for (const [seed, { name, text }] of short.entries()) {
    const random = byChance(seed + 7)
    const { ctx, state: start, textOf, read } = await open(text)
    const blocks: number[] = []
    start.doc.descendants((node, pos) => {
      if (node.isTextblock && node.type.spec.code !== true && node.content.size > 2) blocks.push(pos)
    })
    for (let round = 0; round < CHANCES && blocks.length > 0; round++) {
      ctx.set(editorStateCtx, start)
      const pos = blocks[random(blocks.length)] ?? 0
      const end = start.doc.resolve(pos + 1).end()
      const state = start.apply(start.tr.insertText(` minex${random(3) > 0 ? ' ' : ''}`, end))
      ctx.set(editorStateCtx, state)
      const lines = textOf(state).split('\n')
      const mine = lines.findIndex((line) => line.includes('minex'))
      for (let left = 1 + random(3); left > 0; left--) {
        const near = random(2) > 0 ? Math.max(0, Math.min(lines.length - 1, mine - 2 + random(5))) : random(lines.length)
        const like = lines[near] ?? ''
        const word = `theirs${String(left)}x`
        const kind = random(5)
        if (kind === 0) lines.splice(near, 0, like.replace(/[\p{L}\p{N}]+/gu, word) || word)
        else if (kind === 1) lines.splice(near, 0, word, '')
        else if (kind === 2) lines[near] = like.replace(/[\p{L}\p{N}]{2,}/u, word)
        else if (kind === 3 && !like.includes('minex')) lines.splice(near, 1)
        else lines.splice(near + 1, 0, '', word, '')
      }
      const next = lines.join('\n')
      const says = `${name}, round ${String(round)}:\n${next}`
      const $at = state.doc.resolve(end)
      const now = state.apply(carry(ctx, state, next, [$at.before(), $at.after()]).tr)
      const often = (doc: Node, word: string) => doc.textContent.split(word).length - 1
      const theirs = read(next)
      for (const word of ['minex', 'theirs1x', 'theirs2x', 'theirs3x']) expect(often(now.doc, word), says).toBeLessThanOrEqual(Math.max(often(theirs, word), often(state.doc, word)))
      if (often(theirs, 'minex') > 0) expect(often(now.doc, 'minex'), says).toBeGreaterThan(0)
      expect(now.doc.toString(), says).toContain($at.parent.toString())
      // The cursor leaves, and then the page is theirs to the letter.
      ctx.set(editorStateCtx, now)
      expect(textOf(now.apply(carry(ctx, now, next).tr)), says).toBe(next)
    }
  }
}, 60_000)

test('what is done to a block is the Markdown that everybody knows, done in one step', async () => {
  const after = async (text: string, from: number, to: number, ...commands: Command[]) => {
    const { state, textOf } = await open(text)
    let now = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)))
    let steps = 0
    for (const command of commands) command(now, (tr: Transaction) => { steps++; now = now.apply(tr) })
    expect(steps).toBe(commands.length)
    return textOf(now)
  }
  const [two, points] = ['One\n\nTwo\n', '- One\n- Two\n- Three\n']
  expect(await after(two, 2, 2, turnInto('title-2'))).toBe('## One\n\nTwo\n')
  expect(await after(two, 2, 2, turnInto('list'))).toBe('- One\n\nTwo\n')
  expect(await after(two, 2, 2, turnInto('numbers'))).toBe('1. One\n\nTwo\n')
  expect(await after(two, 2, 7, turnInto('boxes'))).toBe('- [ ] One\n- [ ] Two\n')
  expect(await after(two, 2, 2, turnInto('boxes'), toggleBox())).toBe('- [x] One\n\nTwo\n')
  expect(await after(two, 2, 2, turnInto('callout'))).toBe('> [!note] One\n\nTwo\n')
  expect(await after(two, 2, 2, turnInto('callout'), turnInto('quote'))).toBe('> One\n\nTwo\n')
  // The words of a callout can stand right behind its sign, and it moves as a whole.
  expect(await after('> [!info]No blanks\n', 3, 3, turnInto('text'))).toBe('No blanks\n')
  expect(await after('> [!note] Title\n>\n> Body\n\nOne\n', 3, 3, moveBy(1))).toBe('One\n\n> [!note] Title\n>\n> Body\n')
  expect(await after(two, 2, 2, turnInto('code'), turnInto('text'))).toBe(two)
  expect(await after(points, 10, 10, turnInto('text'))).toBe('- One\n\nTwo\n\n- Three\n')
  expect(await after(points, 10, 10, moveBy(-1))).toBe('- Two\n- One\n- Three\n')
  expect(await after(two, 7, 7, moveBy(-1))).toBe('Two\n\nOne\n')
  expect(await after(two, 7, 7, removeBlock(0))).toBe('Two\n')
  expect(await after('- One\n\nTwo\n', 4, 4, removeBlock(1))).toBe('Two\n')
  expect(await after(points, 4, 4, addBelow(1), (state, dispatch) => { dispatch?.(state.tr.insertText('New')); return true })).toBe('- One\n- New\n- Two\n- Three\n')
  expect(await after(two, 2, 2, insertLine)).toBe('One\n\n---\n\nTwo\n')
  expect(await after('One\n', 2, 2, insertTable)).toBe('One\n\n| | | |\n| - | - | - |\n| | | |\n| | | |\n')
  expect(await after(two, 1, 4, toggleLook('strong'))).toBe('**One**\n\nTwo\n')
  expect(await after(two, 1, 4, toggleHighlight)).toBe('==One==\n\nTwo\n')
  expect(await after(two, 1, 4, setLink('https://example.com/'))).toBe('[One](https://example.com/)\n\nTwo\n')
})

test('moving a row stops at the edges of a table, even with other blocks around it', async () => {
  const { state, textOf } = await open('Before\n\n| Head |\n| - |\n| First |\n| Last |\n\nAfter\n')
  const rows = new Map<string, number>()
  state.doc.descendants((node, pos) => { if (node.isText) rows.set(node.textContent, pos) })
  const at = (word: string) => state.apply(state.tr.setSelection(TextSelection.create(state.doc, rows.get(word) ?? 0)))
  expect(moveBy(-1)(at('Head'))).toBe(false)
  expect(moveBy(1)(at('Last'))).toBe(false)
  const last = at('Last')
  let now = last
  moveBy(-1)(last, (tr) => { now = last.apply(tr) })
  expect(textOf(now)).toBe('Before\n\n| Head |\n| - |\n| Last |\n| First |\n\nAfter\n')
})

test('a file that has come is in the text, wherever its place has gone meanwhile', async () => {
  const chance = byChance(7)
  for (const { name, text } of short) {
    const { state, textOf } = await open(text)
    const { size } = state.doc.content
    for (const at of [0, size, ...Array.from({ length: CHANCES }, () => chance(size))]) {
      let now = state
      const isIn = putFile(at, { id: 987_654, name: 'plan.pdf', isPicture: false })(state, (tr) => { now = state.apply(tr) })
      expect([isIn, textOf(now).split('/file/987654').length], `${name} at ${String(at)}`).toEqual([true, 2])
      now.doc.check()
    }
  }
})

test('turning a paragraph into code cannot silently remove a picture or a file elsewhere on its line', async () => {
  for (const link of ['![Caption](/file/1)', '[Notes](/file/2)']) {
    const text = `Before ${link} after.\n`
    const { state, textOf } = await open(text)
    let now = state
    turnInto('code')(state, (tr) => { now = state.apply(tr) })
    expect(textOf(now)).toContain(link)
  }
})

test('the first words after finishing a caption leave the picture in place', async () => {
  const { state, textOf } = await open('![](/file/1)\n')
  let now = state.apply(state.tr.setSelection(NodeSelection.create(state.doc, 1)))
  const apply = (tr: Transaction) => { now = now.apply(tr) }
  changePicture({ alt: 'Caption' })(now, apply)
  leavePicture(now, apply)
  apply(now.tr.insertText('Next'))
  expect(textOf(now)).toBe('![Caption](/file/1)Next\n')
})

test('a file goes below the row or the point that its place is in, and not into another one', async () => {
  const put = async (text: string, before: string) => {
    const { state, textOf } = await open(text)
    let [at, now] = [0, state]
    state.doc.descendants((node, pos) => { if (node.isTextblock && node.textContent === before) at = pos })
    putFile(at, { id: 1, name: 'a.png', isPicture: true })(state, (tr) => { now = state.apply(tr) })
    return textOf(now)
  }
  expect(await put('| A | B |\n| - | - |\n| 1 | 2 |\n\nEnd.\n', '1')).toBe('| A | B |\n| - | - |\n| 1 | 2 |\n\n![](/file/1)\n\nEnd.\n')
})

test('a file at the end of a page leaves no gap above it, and one further up adds nothing below', async () => {
  const { state } = await open('- one\n')
  const { paragraph } = state.schema.nodes
  const end = state.doc.content.size
  const file = { id: 1, name: 'a.pdf', isPicture: false }
  const kinds = (before: EditorState, at: number, cursor: number) => {
    let now = before.apply(before.tr.setSelection(TextSelection.near(before.doc.resolve(cursor))))
    putFile(at, file)(now, (tr) => { now = now.apply(tr) })
    return [...now.doc.content.content].map((one) => one.textContent)
  }
  const three = state.apply(state.tr.insert(end, [1, 2, 3].map(() => paragraph?.create() ?? state.doc)))
  expect(kinds(three, end + 4, end + 5)).toEqual(['one', 'a.pdf', ''])
  // The cursor keeps the line that it is in.
  expect(kinds(three, end + 6, end + 5)).toEqual(['one', '', '', '', 'a.pdf', ''])
  expect(kinds(state, 0, 3)).toEqual(['a.pdf', 'one'])
})

test('a list of issues goes where it has room: not into a cell, and below the words of a point', async () => {
  const insert = async (text: string, word: string) => {
    const { state, textOf } = await open(text)
    let from = 0
    state.doc.descendants((node, pos) => { if (node.isTextblock && node.textContent === word) from = pos + 1 })
    let now = state.apply(state.tr.setSelection(TextSelection.create(state.doc, from)))
    const isIn = insertIssues(now, (tr) => { now = now.apply(tr) })
    now.doc.check()
    return [isIn, textOf(now)]
  }
  const table = '| A | B |\n| - | - |\n| 1 | 2 |\n'
  expect(await insert(table, '1')).toEqual([false, table])
  expect(await insert('- one\n-\n', '')).toEqual([true, expect.stringMatching(/^- one\n-\s+```issues\n\s+```\n/)])
})
