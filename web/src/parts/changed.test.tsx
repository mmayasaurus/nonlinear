import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test, vi } from 'vitest'
import { markChanges, plainWords, stillThere, wordsChanged, type ChangedPlace } from './changed.ts'
import { Markdown, shownBy } from './markdown.tsx'
import { renew } from './share.ts'

// One test draws hundreds of pages.
vi.setConfig({ testTimeout: 60_000 })

afterEach(() => {
  vi.restoreAllMocks()
})

const drawn = (text: string, places: readonly ChangedPlace[]) => {
  // As if nothing else had been drawn for a while.
  renew()
  return renderToStaticMarkup(<Markdown text={text} places={places} />)
}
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

test('what was taken out at the very end stands behind the last line, and nothing past that counts', () => {
  const atEnd: ChangedPlace = { line: 2, was: '- Three', now: null }
  const tooFar: ChangedPlace = { line: 3, was: '- Four', now: null }
  expect(stillThere('- One\n- Two', [atEnd, tooFar])).toEqual([atEnd])
  const list = drawn('- One\n- Two', [atEnd, tooFar])
  expect(all(list, 'del')).toEqual(['Three'])
  expect(list).toMatch(/One.*Two.*Three/s)
  const table = drawn('| a | b |\n|---|---|\n| 1 | 2 |', [{ line: 3, was: '| 3 | 4 |', now: null }])
  expect(all(table, 'del')).toEqual(['3', '4'])
  expect(table).toMatch(/<tr data-changed="1"><td[^>]*>.*?3/)
})

test('escaped pipes in a removed table row stay in their cell and keep the cells behind them', () => {
  const base = '| a | b |\n|---|---|\n| 1 | 2 |'
  const escaped = drawn(base, [{ line: 3, was: '| left \\| middle | right |', now: null }])
  expect(all(escaped, 'del')).toEqual(['left | middle', 'right'])
  // Escaped pipe at the end without a closing pipe, and inside inline code.
  expect(all(drawn(base, [{ line: 3, was: '| left | right \\|', now: null }]), 'del')).toEqual(['left', 'right |'])
  expect(all(drawn(base, [{ line: 3, was: '| `a \\| b` | right |', now: null }]), 'del')).toEqual(['a | b', 'right'])
  // An even number of backslashes before a pipe leaves it as a cell separator; an odd number escapes it.
  expect(all(drawn(base, [{ line: 3, was: '| left \\\\| right |', now: null }]), 'del')).toEqual(['left \\\\', 'right'])
  expect(all(drawn(base, [{ line: 3, was: '| left \\\\\\| middle | right |', now: null }]), 'del')).toEqual(['left \\\\| middle', 'right'])
  expect(plainWords('| left \\| middle | right |')).toBe('left | middle right')
})

test('new words in bold, code and a link are marked, and stay what they are', () => {
  const now = 'It **ends** after `30` minutes, see [the page](https://a.example/b) &amp; more.'
  const html = drawn(now, [{ line: 0, was: null, now }])
  expect(all(html, 'mark').join('')).toContain('ends')
  expect(html).toMatch(/<strong><mark/)
  expect(html).toMatch(/<mark[^>]*>(?:<span[^>]*>[^<]*<\/span>)?<code>30<\/code><\/mark>/)
  expect(html).not.toContain('**')
})

test('where a sign is written by its number, all of that text is marked, and not the wrong word', () => {
  const html = drawn('Fish &amp; chips are new here.', [{ line: 0, was: 'Fish &amp; chips are old here.', now: 'Fish &amp; chips are new here.' }])
  expect(all(html, 'mark')).toEqual(['Fish &amp; chips are new here.'])
  expect(all(html, 'del')).toEqual(['old'])
})

test('a changed line of code is marked too: the old line crossed out above the new one', () => {
  const now = '```sh\nrun the new command\n```'
  const html = drawn(`Do this:\n\n${now}\n`, [{ line: 2, was: '```sh\nrun the old command\n```', now }])
  expect(all(html.replace(/\n/g, ' '), 'del').join('')).toMatch(/<code>run the old command *<\/code>/)
  expect(all(html.replace(/\n/g, ' '), 'mark').join('')).toContain('run the new command')
  expect(html).toMatch(/data-changed="1"/)
  expect(html.replace(/<[^>]*>/g, '')).toMatch(/Place 1\. Gone: run the old command.*New: run the new command/s)
  // A new one, and one that is gone.
  expect(all(drawn(now, [{ line: 0, was: null, now }]).replace(/\n/g, ' '), 'mark').join('')).toContain('run the new command')
  expect(all(drawn('Words.', [{ line: 1, was: now, now: null }]).replace(/\n/g, ' '), 'del').join('')).toContain('run the new command')
})

test('words that only got another format are no words that are gone', () => {
  const now = 'Some **bold** word that stays here.'
  const html = drawn(now, [{ line: 0, was: 'Some bold word that stays here.', now }])
  expect(all(html, 'del')).toEqual([])
  expect(all(html, 'mark')).toEqual(['bold'])
})

test('a place that isn’t in this text any more marks nothing', () => {
  const gone: ChangedPlace[] = [{ line: 0, was: 'a', now: 'Other words' }, { line: 90, was: null, now: 'far' }]
  expect(drawn(text, gone)).toBe(drawn(text, []))
  expect(stillThere(text, [...gone, ...places])).toEqual(places)
  // Somebody has written on behind it.
  expect(stillThere('A b.\nC', [{ line: 0, was: null, now: 'A b.' }, { line: 0, was: null, now: 'A b.\n' }, { line: 1, was: 'D', now: 'C' }])).toHaveLength(3)
  expect(stillThere('A b. And c.\nC d', [{ line: 0, was: null, now: 'A b.' }, { line: 1, was: 'D', now: 'C' }])).toEqual([])
})

test('signs that turn the writing around move no mark', () => {
  const now = 'Some \u202ewords\u202c here.'
  expect(all(drawn(`One line.\u202e\n\n${now}`, [{ line: 2, was: 'Some words.', now }]), 'mark').join('')).toContain('here')
})

test('what is marked is counted, so old words can’t hold the page up', () => {
  expect(shownBy(text, undefined, places)).toBeGreaterThan(shownBy(text))
  // More than four times what was written, and 20,000 on top.
  const html = drawn('Short.', [{ line: 0, was: 'word '.repeat(9_000), now: 'Short.' }])
  expect(html).toContain('markdown-written')
  // They are marked in what is shown, or nobody could know what "Undo" takes back.
  expect(html).toContain('data-changed="1"')
  // Nobody has seen all of it yet, and it doesn't count as read.
  expect(html).toContain('data-cut=""')
  expect(html).toContain('<small>Line 1</small>')
  // All of it at once would hold the window up again.
  expect(html).toContain('Show full passage')
  expect(html.length).toBeLessThan(40_000)
})

test('old words are shown without the signs of their format', () => {
  expect(plainWords('## A **title** with `code`, [a link](https://a.example) and ~~this~~')).toBe('A title with code, a link and this')
  expect(plainWords('- [x] done')).toBe('done')
  expect(plainWords('a_name_with 2 * 3')).toBe('a_name_with 2 * 3')
})

test('on any page the marks change nothing but themselves', () => {
  let seed = 20_261_229
  const any = (most: number) => (seed = (seed * 48_271) % 2_147_483_647) % most
  const one = <T,>(from: readonly T[]) => from[any(from.length)] as T
  const some = () => Array.from({ length: 2 + any(6) }, () => one(['claims', 'end', '**after**', '`30`', '_quiet_', 'a_b', '&amp;', '[more](https://a.example/b)', '~~old~~', 'minutes.', '\\*', 'TST-1', '🎉', 'ends'])).join(' ')
  const piece = () => one([
    () => [some()], () => [some(), some()], () => [`## ${some()}`], () => [`- ${some()}`, `- [x] ${some()}`, `  - ${some()}`], () => [`1. ${some()}`],
    () => ['| a | b |', '|---|---|', `| ${some()} | ${some()} |`, `| ${some()} | x |`], () => ['```', some(), '', '```'], () => [`> ${some()}`],
  ])()
  let marks = 0
  for (let i = 0; i < 120; i++) {
    const end = one(['\n', '\r\n'])
    const lines = Array.from({ length: 1 + any(5) }, () => [...piece(), '']).flat()
    const page = lines.map((line) => line + end).join('')
    const at = [...new Set(Array.from({ length: 1 + any(3) }, () => any(lines.length)))].sort((a, b) => a - b)
    const its = at.flatMap((line): ChangedPlace[] => {
      const now = (lines[line] ?? '') + end
      return now.trim() === '' || now.startsWith('|--') ? [] : [{ line, was: one([null, some() + end, now.replace('claims', 'a claim')]), now }]
    })
    const [html, plain] = [drawn(page, its), drawn(page, [])]
    marks += all(html, 'mark').length
    // Without what is gone, what only VoiceOver hears, the marks and their numbers it is the same page.
    const bare = html.replace(/<del class="changed-gone">.*?<\/del> ?/g, '').replace(/<span class="unseen">(?:Place|New)[^<]*<\/span>/g, '').replace(/<\/?mark[^>]*>/g, '').replace(/ data-changed="\d+"/g, '')
    // Moving a code block under a mark changes the ID React Aria gives its copy button.
    const same = (one: string) => one.replace(/(aria-label="Copy code") id="react-aria-[^"]+"/g, '$1').replace(/\s+/g, ' ')
    expect(same(bare), JSON.stringify({ page, its })).toBe(same(plain))
  }
  expect(marks).toBeGreaterThan(80)
})

test('of two texts side by side each marks only its own words', () => {
  const was = 'Anyone after that has to wait.'
  const now = 'Anyone after that is told who has it.'
  const older = drawn(was, [{ line: 0, was: now, now: was, shows: 'gone' }])
  expect(all(older, 'del')).toEqual(['has to wait'])
  expect(all(older, 'mark')).toEqual([])
  expect(older.replace(/<[^>]*>/g, '')).toContain('Place 1. Gone: has to wait')
  const newer = drawn(now, [{ line: 0, was, now, shows: 'new' }])
  expect(all(newer, 'mark')).toEqual(['is told who has it'])
  expect(all(newer, 'del')).toEqual([])
  // A row that only the older one has, and a block of code.
  expect(all(drawn(text, [{ line: 6, was: null, now: '| The work is finished | The issue goes to review |', shows: 'gone' }]), 'del')).toEqual(['The work is finished', 'The issue goes to review'])
  expect(all(drawn('```\na\n```', [{ line: 0, was: null, now: '```\na\n```', shows: 'gone' }]).replace(/\n/g, ' '), 'del').join('')).toContain('<pre>')
})

test('what the page puts into a text stands at its line, and in the place of a paragraph', () => {
  const slot = (line: number, now: string | null, key = 'a') => ({ key, line, now, show: `(slot ${key})` })
  const order = (html: string) => html.replace(/<span class="unseen">[^<]*<\/span>/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')
  const put = (...slots: ReturnType<typeof slot>[]) => {
    renew()
    return order(renderToStaticMarkup(<Markdown text={text} slots={slots} />))
  }
  expect(put(slot(0, `${FIRST}is told who has it.`))).toMatch(/^ \(slot a\) When it ends/)
  // Only a part of a piece, or a row: that stays, and the slot comes below.
  expect(put(slot(7, '| Its files still change | It doesn’t end yet |'))).toMatch(/Its files still change.*The claim ends \(slot a\) The notes stay/)
  // What is gone stood between two pieces, or at the end.
  expect(put(slot(2, null))).toMatch(/who has it\. \(slot a\) When it ends/)
  expect(put(slot(1, null, 'a'), slot(1, null, 'b'))).toMatch(/who has it\. \(slot a\) \(slot b\) When it ends/)
  expect(put(slot(40, null))).toMatch(/Mac sleeps \(slot a\) $/)
  // A text that gets no format has it above.
  renew()
  expect(order(renderToStaticMarkup(<Markdown text={'word '.repeat(12_000)} slots={[slot(0, null)]} />))).toMatch(/^\(slot a\)/)
})

test('marking thousands of changed pieces stays within the half-second budget', () => {
  const count = 3_900
  const item = '- A word.'
  const lines = Array.from({ length: count }, () => item)
  const many = lines.join('\n')
  const places: ChangedPlace[] = lines.map((now, line) => ({ line, was: null, now }))
  // Parsed-shaped tree of 3,900 newly added list items, 39,000 characters and 3,900 lines.
  const listItems = lines.map((line, i) => {
    const start = i * (item.length + 1)
    return {
      type: 'listItem',
      position: { start: { line: i + 1, offset: start }, end: { line: i + 1, offset: start + item.length } },
      children: [{
        type: 'paragraph',
        position: { start: { line: i + 1, offset: start + 2 }, end: { line: i + 1, offset: start + item.length } },
        children: [{
          type: 'text',
          value: 'A word.',
          position: { start: { line: i + 1, offset: start + 2 }, end: { line: i + 1, offset: start + item.length } },
        }],
      }],
    }
  })
  const tree = {
    type: 'root',
    children: [{
      type: 'list',
      position: { start: { line: 1, offset: 0 }, end: { line: count, offset: many.length } },
      children: listItems,
    }],
  }
  const began = performance.now()
  markChanges(places)(tree, { toString: () => many })
  expect(performance.now() - began).toBeLessThan(500)
  expect(listItems.every((one) => (one as { data?: { hProperties?: { dataChanged?: string } } }).data?.hProperties?.dataChanged !== undefined)).toBe(true)

  // Changed items with leftover gone words stay fast too (exercises `nearestHolder`).
  const changedLines = Array.from({ length: count }, () => '- A word.')
  const changedText = changedLines.join('\n')
  const changedPlaces: ChangedPlace[] = changedLines.map((now, line) => ({ line, was: '- A word. Old', now }))
  const changedItems = changedLines.map((_line, i) => {
    const start = i * (item.length + 1)
    return {
      type: 'listItem',
      position: { start: { line: i + 1, offset: start }, end: { line: i + 1, offset: start + item.length } },
      children: [{
        type: 'paragraph',
        position: { start: { line: i + 1, offset: start + 2 }, end: { line: i + 1, offset: start + item.length } },
        children: [{
          type: 'text',
          value: 'A word.',
          position: { start: { line: i + 1, offset: start + 2 }, end: { line: i + 1, offset: start + item.length } },
        }],
      }],
    }
  })
  const changedTree = {
    type: 'root',
    children: [{
      type: 'list',
      position: { start: { line: 1, offset: 0 }, end: { line: count, offset: changedText.length } },
      children: changedItems,
    }],
  }
  const beganChanged = performance.now()
  markChanges(changedPlaces)(changedTree, { toString: () => changedText })
  expect(performance.now() - beganChanged).toBeLessThan(500)

  // Removed items put back into a long list stay fast too.
  const removedTree = {
    type: 'root',
    children: [{
      type: 'list',
      position: { start: { line: 1, offset: 0 }, end: { line: count, offset: many.length } },
      children: listItems.map((one) => ({ ...one })),
    }],
  }
  const removed: ChangedPlace[] = lines.map((was, line) => ({ line, was, now: null }))
  const beganRemoved = performance.now()
  markChanges(removed)(removedTree, { toString: () => many })
  expect(performance.now() - beganRemoved).toBeLessThan(500)
  expect(removedTree.children[0]?.children).toHaveLength(count * 2)
})

test('change marking stops when Markdown’s shared rendering deadline runs out', () => {
  // Tiny text so parsing finishes with plenty of budget left, and many removed places so marking runs out of time.
  let now = 1_000_000
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 30))
  const manyRemoved: ChangedPlace[] = Array.from({ length: 100 }, () => ({ line: 1, was: 'Removed line.', now: null }))
  renew()
  const before = now
  const html = renderToStaticMarkup(<Markdown text="a" places={manyRemoved} />)
  expect(html).toContain('markdown-written')
  // Stopped once the 500ms budget ran out, instead of processing all 100 places.
  expect(now - before).toBeLessThan(1_000)

  // Stopping during `markIn` when the deadline runs out after spots are built.
  let ticks = 0
  vi.spyOn(performance, 'now').mockImplementation(() => (++ticks > 15 ? 10_000 : 0))
  const activeLines = Array.from({ length: 5 }, (_, i) => `- Item ${String(i)}`)
  const activeText = activeLines.join('\n')
  const activePlaces: ChangedPlace[] = activeLines.map((lineText, line) => ({ line, was: null, now: lineText }))
  const activeTree = {
    type: 'root',
    children: [{
      type: 'list',
      position: { start: { line: 1, offset: 0 }, end: { line: activeLines.length, offset: activeText.length } },
      children: activeLines.map((lineText, i) => {
        const start = i * (lineText.length + 1)
        return {
          type: 'listItem',
          position: { start: { line: i + 1, offset: start }, end: { line: i + 1, offset: start + lineText.length } },
          children: [{
            type: 'paragraph',
            position: { start: { line: i + 1, offset: start + 2 }, end: { line: i + 1, offset: start + lineText.length } },
            children: [{
              type: 'text',
              value: lineText.slice(2),
              position: { start: { line: i + 1, offset: start + 2 }, end: { line: i + 1, offset: start + lineText.length } },
            }],
          }],
        }
      }),
    }],
  }
  expect(() => {
    markChanges(activePlaces, {
      end: 500,
      stop: (): never => { throw new Error('time is up') },
    })(activeTree, { toString: () => activeText })
  }).toThrow('time is up')

  // When another text already used part of the budget, marking defers rather than giving up permanently.
  now = 2_000_000
  vi.spyOn(performance, 'now').mockImplementation(() => (now += 30))
  renew()
  expect(renderToStaticMarkup(<Markdown text="one two three four five six seven eight nine ten" />)).not.toContain('markdown-written')
  const fewRemoved: ChangedPlace[] = Array.from({ length: 10 }, () => ({ line: 1, was: 'Gone line.', now: null }))
  expect(renderToStaticMarkup(<Markdown text="b" places={fewRemoved} />)).toContain('markdown-written')
  // Later, with a fresh budget and normal clock, it formats cleanly instead of staying given up.
  vi.restoreAllMocks()
  renew()
  expect(all(renderToStaticMarkup(<Markdown text="b" places={fewRemoved} />), 'del')).toHaveLength(10)
})
