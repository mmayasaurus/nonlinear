import { editorStateCtx, markdownSourceKey } from '@milkdown/kit/core'
import type { Decoration } from '@milkdown/kit/prose/view'
import { $prose } from '@milkdown/kit/utils'
import { expect, test } from 'vitest'
import type { ChangedPlace } from '../changed.ts'
import { marks, marksOf, placeMarks } from './marks.ts'
import { made } from './milkdown.ts'

/** What is marked for each place: new words as they are, and in brackets those that are gone. */
async function marked(text: string, places: readonly ChangedPlace[]) {
  const editor = made(text).enableView(false)
  await editor.create()
  const state = editor.ctx.get(editorStateCtx)
  const source = markdownSourceKey.getState(state)?.current
  if (!source) throw new Error('The editor knows its text.')
  const all: Decoration[] = marksOf(state.doc, places, source)
  const found = new Map<string, string[]>()
  let now = ''
  for (const one of all) {
    const { attrs } = (one as unknown as { type: { attrs?: Record<string, string> } }).type
    const key = (one.spec as { key?: string }).key
    now = attrs?.['data-changed'] ?? key?.split(' ')[1] ?? now
    const words = key === undefined ? attrs?.['class'] === undefined ? undefined : state.doc.textBetween(one.from, one.to, ' ')
      : key.startsWith('gone') ? `[${key.split(' ').slice(3).join(' ')}]` : key
    found.set(now, [...found.get(now) ?? [], ...(words === undefined ? [] : [words])])
  }
  return places.map((_, i) => found.get(String(i + 1)))
}

test('in the editor each place is marked at its own words', async () => {
  const text = '# A title\n\nThe first agent is told.\n\n- one\n- same\n  - same\n- last\n\n| a | b |\n|---|---|\n| x | same |\n| x | same |\n\n```\nlet a = 2\n```\n\nThe **bold** end.\n'
  const line = (words: string, nth = 0) => text.split('\n').flatMap((one, i) => (one === words ? [i] : []))[nth] ?? -1
  expect(await marked(text, [
    { line: line('The first agent is told.'), was: 'The first agent waits.', now: 'The first agent is told.' },
    { line: line('  - same'), was: null, now: '  - same' },
    { line: line('| x | same |', 1), was: '| x | old |', now: '| x | same |' },
    { line: line('```'), was: '```\nlet a = 1\n```', now: '```\nlet a = 2\n```' },
    { line: line('The **bold** end.'), was: 'A whole paragraph.', now: null },
    { line: line('The **bold** end.'), was: 'The bold end.', now: 'The **bold** end.' },
  ])).toEqual([['[waits]', 'is told'], ['same'], ['[x old]', 'x', 'same'], ['[1]', '2'], ['alone 5 A whole paragraph. '], []])
})

test('a place that can’t be found again in the editor is shown all the same, or nobody could take it back', async () => {
  const text = 'Words.\n\n![A cup](/file/12)\n\n[a]: https://a.example\n'
  const all = await marked(text, [
    { line: 2, was: '![A cup](/file/11)', now: '![A cup](/file/12)' }, { line: 4, was: null, now: '[a]: https://a.example' }, { line: 0, was: '---', now: null },
  ])
  expect(all.every((one) => one !== undefined)).toBe(true)
})

test('as long as a change waits at the cursor, no older mark passes for it', async () => {
  const editor = made('Words.\n').enableView(false).use($prose(marks))
  await editor.create()
  const state = editor.ctx.get(editorStateCtx)
  const places = [{ line: 0, was: null, now: 'Words.' }]
  const shown = placeMarks(state, places, markdownSourceKey.getState(state)?.current)
  if (!shown) throw new Error('It is marked.')
  const now = state.apply(shown)
  const count = (one: typeof now) => one.plugins.flatMap((plugin) => (plugin.props.decorations?.call(plugin, one) as { find?: () => unknown[] } | undefined)?.find?.() ?? []).length
  const gone = placeMarks(now, places, null)
  expect(gone && count(now) - count(now.apply(gone))).toBe(2)
})
