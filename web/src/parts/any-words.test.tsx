import { globSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup as drawn } from 'react-dom/server'
import { expect, test } from 'vitest'
import { AnyWords } from './any-words.tsx'

/** One letter more than a word of one script may have. */
const long = 'ب'.repeat(41)

test('only text goes into `Words`, also in pieces', () => {
  expect(drawn(<AnyWords>{long}</AnyWords>).match(/<wbr\/>/g)).toHaveLength(2)
  // One word, although JSX has it in three pieces. None of them would be too long by itself.
  expect(drawn(<AnyWords>{'ب'.repeat(21)}{'ب'.repeat(21)}{1}</AnyWords>).match(/<wbr\/>/g)).toHaveLength(2)
  expect(drawn(<AnyWords>{3} of {4}</AnyWords>)).toBe('3 of 4')
  expect(drawn(<AnyWords inRow>{3} of {4}</AnyWords>)).toBe('<span>3 of 4</span>')
})

test('everything else stays as it is', () => {
  expect(drawn(<AnyWords><b>{long}</b></AnyWords>)).toBe(`<b>${long}</b>`)
  expect(drawn(<AnyWords inRow>Set by <b>agent-a</b></AnyWords>)).toBe('Set by <b>agent-a</b>')
  expect(drawn(<AnyWords inRow>{null}</AnyWords>)).toBe('')
  expect(drawn(<AnyWords inRow>{false}</AnyWords>)).toBe('')
})

/** The parts with no place for a text that somebody may have written. */
const without: Record<string, readonly string[]> = {
  'They are pictures, and their names are only for VoiceOver': [
    'AgentPortrait', 'Chosen', 'CopyError', 'ElsewherePortrait', 'FlagMark', 'Grip', 'Icon', 'IconButton', 'Ink', 'LabelDot', 'Lead', 'Logo', 'OurPortrait',
    'PriorityMark', 'ProjectMark', 'Slider', 'StatusMark', 'TickBox',
  ],
  'It shows one letter of a name': ['Portrait'],
  'They say times and days in our own words': ['Ago', 'Day', 'DayPick', 'DayRange', 'Lasting', 'Month', 'Overdue', 'When'],
  'They show nothing of their own': ['AllOff', 'HeadButtons', 'IconsProvider', 'LinksProvider', 'MenuRule', 'PageLevels', 'PageRows', 'PagesAround', 'ScreenFrame', 'Scroller', 'StillWrites', 'WhileHere'],
  'They are inside of others that are there': ['BothText', 'InParts', 'Leads', 'MayBeOff', 'Nothing', 'OwnAnswer', 'Reached', 'Searched'],
  'They always say the same words': ['FromOutside', 'GuideButton', 'NotSavedBar'],
  'It has tests of its own for that': ['Markdown'],
  'It shows the beginning of a text, in `Found`, which is there': ['Title'],
  'This is what the others are about': ['AnyWords', 'Words'],
}

test('every part is on the page of the gallery where texts are tried, or has no place for one', () => {
  const src = join(import.meta.dirname, '..')
  const files = globSync('{parts,icons}/*.tsx', { cwd: src, exclude: ['**/*.test.tsx'] })
  const parts = files.flatMap((file) =>
    [...readFileSync(join(src, file), 'utf8').matchAll(/^export (?:function|const) ([A-Z]\w*[a-z]\w*)/gm)].map(([, name = '']) => name),
  )
  expect(parts).toContain('Picker')
  const page = readFileSync(join(src, 'gallery/any-parts.tsx'), 'utf8')
  const excused = Object.values(without).flat()
  // A new one goes into `places` there.
  expect([...new Set(parts)].filter((name) => !excused.includes(name) && !new RegExp(`<${name}\\b`).test(page))).toEqual([])
  // And nobody is excused who isn't there any more.
  expect(excused.filter((name) => !parts.includes(name))).toEqual([])
})
