import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, expect, test } from 'vitest'
import { plainWords, wordsChanged, type ChangedPlace } from './changed.ts'
import { Markdown, shownBy } from './markdown.tsx'
import { renew } from './share.ts'

beforeEach(renew)

const drawn = (text: string, places: readonly ChangedPlace[]) => renderToStaticMarkup(<Markdown text={text} places={places} />)
/** What is only there for VoiceOver is left out, so the marks are easier to read. */
const seen = (html: string) => html.replace(/<span class="unseen">[^<]*<\/span>/g, '')
const all = (html: string, tag: 'mark' | 'del') => [...seen(html).matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, 'g'))].map(([, words]) => words)

const FIRST = 'The first agent to ask gets it. Anyone after that '
const text = [
  `${FIRST}is told who has it.`,
  '',
  '# When it ends',
  '',
  '| When | Then |',
  '|---|---|',
  '| The work is finished | The issue goes to review |',
  '| Its files still change | It doesn’t end yet |',
  '| 30 quiet minutes pass | The claim ends |',
  '',
  '- [x] The notes stay',
  '- [ ] What happens while the Mac sleeps',
].join('\n')
const places: ChangedPlace[] = [
  { line: 0, was: `${FIRST}has to wait.`, now: `${FIRST}is told who has it.` },
  { line: 7, was: null, now: '| Its files still change | It doesn’t end yet |' },
  { line: 11, was: null, now: '- [ ] What happens while the Mac sleeps' },
]

test('the words that differ are marked, and not the whole sentence', () => {
  expect(wordsChanged(`${FIRST}has to wait.`, `${FIRST}is told who has it.`)).toEqual([
    { text: FIRST, kind: 'same' }, { text: 'has to wait', kind: 'gone' }, { text: 'is told who has it', kind: 'new' }, { text: '.', kind: 'same' },
  ])
})

test('two texts with hardly a word in common are two texts, and no patchwork', () => {
  expect(wordsChanged('They settle it in the room.', 'Ask the owner first, and wait for an answer.').map(({ kind }) => kind)).toEqual(['gone', 'new'])
})

test('whatever is said to differ, the new words together are the new text, and the old ones the old text', () => {
  const words = ['a', 'claim', 'ends', 'after', '30', 'minutes.', '**quiet**', '\n', 'é', '🎉']
  let seed = 7
  const any = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most
  const some = () => Array.from({ length: any(14) }, () => words[any(words.length)]).join(' ')
  for (let i = 0; i < 2_000; i++) {
    const [was, now] = [some(), some()]
    const runs = wordsChanged(was, now)
    expect(runs.filter(({ kind }) => kind !== 'gone').map((run) => run.text).join('')).toBe(now)
    expect(runs.filter(({ kind }) => kind !== 'new').map((run) => run.text).join('')).toBe(was)
  }
})

test('a changed paragraph, a new row and a new box are marked where they stand', () => {
  const html = drawn(text, places)
  expect(all(html, 'del')).toEqual(['has to wait'])
  expect(all(html, 'mark')).toEqual(['is told who has it', 'Its files still change', 'It doesn’t end yet', 'What happens while the Mac sleeps'])
  expect(html).toMatch(/<p [^>]*data-changed="1"/)
  expect(html).toMatch(/<tr data-changed="2">/)
  expect(html).toMatch(/<li [^>]*data-changed="3"/)
  // The box itself is still one, and nothing else is another text than before.
  expect(seen(html)).toContain('tick-box')
  const read = (one: string) => seen(one).replace(/<del.*?<\/del>/g, '').replace(/<[^>]*>/g, '').replace(/ +/g, ' ')
  expect(read(html)).toBe(read(drawn(text, [])))
})

test('VoiceOver hears which place it is, and what is new and gone', () => {
  const said = drawn(text, places).replace(/<[^>]*>/g, '')
  expect(said).toContain('Place 1. Gone: has to wait. New: is told who has it.')
  expect(said).toContain('Place 2. New: Its files still change')
  expect(said).toContain('Place 3. New: What happens while the Mac sleeps')
})

test('what was taken out stands where it was: as a paragraph, a row, a point', () => {
  const html = drawn(text, [
    { line: 1, was: 'Ask **me** first.\n', now: null },
    { line: 8, was: '| The agent hands it over | The next one reads |', now: null },
    { line: 11, was: '- [ ] `30` minutes', now: null },
  ])
  expect(all(html, 'del')).toEqual(['Ask me first.', 'The agent hands it over', 'The next one reads', '30 minutes'])
  expect(html).toMatch(/<tr data-changed="2"><td[^>]*>.*?hands it over/)
  expect(html).toMatch(/still change.*hands it over.*quiet minutes pass/s)
  expect(html).toMatch(/The notes stay.*30 minutes.*Mac sleeps/s)
  expect(all(html, 'mark')).toEqual([])
})

test('new words in bold, code and a link are marked, and stay what they are', () => {
  const now = 'It **ends** after `30` minutes, see [the page](https://a.example/b) &amp; more.'
  const html = drawn(now, [{ line: 0, was: null, now }])
  expect(all(html, 'mark').join('')).toContain('ends')
  expect(html).toMatch(/<strong><mark/)
  expect(html).toMatch(/<mark[^>]*>(?:<span[^>]*>[^<]*<\/span>)?<code>30<\/code><\/mark>/)
  expect(html).not.toContain('**')
})

test('a place that isn’t in this text any more marks nothing', () => {
  expect(drawn(text, [{ line: 0, was: 'a', now: 'Other words' }, { line: 90, was: null, now: 'far' }])).toBe(drawn(text, []))
})

test('signs that turn the writing around move no mark', () => {
  const now = 'Some \u202ewords\u202c here.'
  expect(all(drawn(`One line.\u202e\n\n${now}`, [{ line: 2, was: 'Some words.', now }]), 'mark').join('')).toContain('here')
})

test('what is marked is counted, so old words can’t hold the page up', () => {
  expect(shownBy(text, undefined, places)).toBeGreaterThan(shownBy(text))
  // More than four times what was written, and 20,000 on top.
  const html = drawn('Short.', [{ line: 0, was: `${'word '.repeat(9_000)}`, now: 'Short.' }])
  expect(html).toContain('markdown-written')
  expect(html).toContain('What changed can’t be shown in it')
})

test('old words are shown without the signs of their format', () => {
  expect(plainWords('## A **title** with `code`, [a link](https://a.example) and ~~this~~')).toBe('A title with code, a link and this')
  expect(plainWords('- [x] done')).toBe('done')
  expect(plainWords('a_name_with 2 * 3')).toBe('a_name_with 2 * 3')
})
