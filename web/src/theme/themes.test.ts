import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { contrast, mixed } from './contrast.ts'
import { colors, themes, type Color } from './palettes.ts'

type Palette = Record<Color, string>

const sheet = readFileSync(join(import.meta.dirname, 'themes.css'), 'utf8')
const icons = readFileSync(join(import.meta.dirname, '../icons/icons.css'), 'utf8')
const palettes = [...sheet.matchAll(/\[data-theme='([^']+)'\] \{([^}]*)\}/g)].map(
  ([, name = '', body = '']) => {
    const set = Object.fromEntries(
      [...body.matchAll(/--([a-z]+): ([^;]+);/g)].map(([, key = '', value = '']) => [key, value]),
    )
    return { name, body, set: set as Palette }
  },
)

test('every theme has a light and a dark side, and there is no other', () => {
  expect(palettes.map(({ name }) => name).sort()).toEqual(
    themes.flatMap(({ id }) => [`${id}-dark`, `${id}-light`]).sort(),
  )
  for (const { name, body } of palettes) {
    expect(body).toContain(`color-scheme: ${name.endsWith('-dark') ? 'dark' : 'light'};`)
  }
})

test('contrast is worked out as WCAG says', () => {
  expect(contrast('#ffffff', '#000000')).toBeCloseTo(21)
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
  expect(contrast('#ffffff', '#777777')).toBeCloseTo(4.48, 2)
  expect(mixed('#ffffff', '#000000', 0.5)).toBe('#808080')
  expect(() => contrast('red', '#ffffff')).toThrow('"red"')
})

const grounds = ['side', 'panel', 'card', 'well'] as const
const marks = ['prog', 'rev', 'check', 'done', 'stuck', 'ask'] as const

describe.each(palettes)('$name', ({ set }) => {
  test('has every color', () => {
    expect(Object.keys(set)).toEqual([...colors])
  })

  /** Every pair that is under what it needs, so that a failure names them all at once. */
  function tooFaint(pairs: [string, string, string, string][], needed: number) {
    return pairs
      .map(([a, one, b, other]) => ({ pair: `${a} on ${b}`, has: contrast(one, other) }))
      .filter(({ has }) => has < needed)
  }
  const pair = (one: Color, other: Color): [string, string, string, string] => [
    one, set[one], other, set[other],
  ]

  test('text can be read: 4.5 to 1', () => {
    const pairs = (['ink', 'mut', ...marks] as const).flatMap((text) =>
      grounds.map((ground) => pair(text, ground)),
    )
    pairs.push(pair('onacc', 'acc'), pair('panel', 'stuck'))
    pairs.push(pair('ink', 'sel'), pair('mut', 'sel'), pair('ink', 'soft'), pair('mut', 'soft'))
    pairs.push(...(['side', 'panel', 'card', 'soft'] as const).map((on) => pair('acc', on)))
    expect(tooFaint(pairs, 4.5)).toEqual([])
  })

  test('marks, and edges that say something, can be seen: 3 to 1', () => {
    const pairs = marks.flatMap((mark) => [pair(mark, 'soft'), pair(mark, 'sel')])
    // The ring around what the keyboard is at, the edge of what is chosen, and an empty
    // box to tick. The ring can stand on any ground.
    pairs.push(...([...grounds, 'sel', 'soft'] as const).map((on) => pair('acc', on)))
    pairs.push(...([...grounds, 'sel', 'soft'] as const).map((on) => pair('mut', on)))
    expect(tooFaint(pairs, 3)).toEqual([])
  })

  test('bars in charts, and grips, can be seen: 3 to 1', () => {
    const grip = Number(/\.grip \{[^}]*color: var\(--mut\);\s+opacity: ([0-9.]+);/.exec(icons)?.[1])
    const track = (mark: Color) => mixed(set[mark], set.panel, 0.18)
    expect(
      tooFaint(
        [
          ['a gray bar', mixed(set.mut, set.panel, 0.7), 'the page', set.panel],
          ['a grip', mixed(set.mut, set.card, grip), 'a card', set.card],
          ['a blue bar', set.rev, 'its track', track('rev')],
          ['a red bar', set.stuck, 'its track', track('stuck')],
        ],
        3,
      ),
    ).toEqual([])
  })
})
