import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, test } from 'vitest'
import { pickedColors } from '../icons/marks.tsx'
import { blocksIn } from './blocks.ts'
import { contrast, mixed } from './contrast.ts'
import { colors, themes } from './palettes.ts'
import { has, inOurThemes, rules, under, type Rule } from './rules.ts'

const sheet = readFileSync(join(import.meta.dirname, 'themes.css'), 'utf8')
const icons = readFileSync(join(import.meta.dirname, '../icons/icons.css'), 'utf8')
const palettes = [...blocksIn(sheet)].map(([name, set]) => ({ name, set }))
const [first] = palettes
if (!first) throw new Error('themes.css has no blocks.')
const some = first.set

test('every theme has a light and a dark side, and there is no other', () => {
  expect(palettes.map(({ name }) => name).sort()).toEqual(
    themes.flatMap(({ id }) => [`${id}-dark`, `${id}-light`]).sort(),
  )
  for (const { name } of palettes) {
    const scheme = name.endsWith('-dark') ? 'dark' : 'light'
    expect(sheet).toContain(`[data-theme='${name}'] {\n  color-scheme: ${scheme};\n`)
  }
})

test('contrast is worked out as WCAG says', () => {
  expect(contrast('#ffffff', '#000000')).toBeCloseTo(21)
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2)
  expect(contrast('#ffffff', '#777777')).toBeCloseTo(4.48, 2)
  expect(mixed('#ffffff', '#000000', 0.5)).toBe('#808080')
  expect(() => contrast('red', '#ffffff')).toThrow('"red"')
})

/** The rules in three lists, so that a failure says at once what kind of thing is too faint. */
const isMixed = ({ over }: Rule) => over !== undefined
const isWords = ({ needs }: Rule) => needs === 4.5

test('no rule is gone, and none stands there twice', () => {
  const count = (which: (rule: Rule) => boolean) => rules.filter(which).length
  expect(count((rule) => !isMixed(rule) && isWords(rule))).toBe(44)
  expect(count((rule) => !isMixed(rule) && !isWords(rule))).toBe(24)
  expect(count((rule) => isMixed(rule) && isWords(rule))).toBe(7)
  expect(count((rule) => isMixed(rule) && !isWords(rule))).toBe(19)
  // `acc on side` stands there for words and for the ring, so what it needs belongs to it.
  expect(new Set(rules.map(({ what, needs }) => `${what}, ${String(needs)}`)).size).toBe(rules.length)
})

test('a grip is as strong in the rules as on the page', () => {
  const grip = /\.grip \{[^}]*color: var\(--mut\);\s+opacity: ([0-9.]+);/.exec(icons)?.[1]
  expect(rules.find(({ what }) => what === 'a grip on a card')?.share).toBe(Number(grip))
})

test('the line of what is done is as strong in the rules as on the page', () => {
  const graph = readFileSync(join(import.meta.dirname, '../parts/graph.css'), 'utf8')
  const rule = rules.find(({ what }) => what === 'the line of what is done on its band')
  const [, line, band] = [/\.graph-line \{[\s\S]*?&\[data-line='done'\] \{\s+stroke: color-mix\(in srgb, var\(--rev\) (\d+)%, var\(--ink\)\);/, /\.graph-band \{[\s\S]*?&\[data-line='done'\] \{\s+fill: color-mix\(in srgb, var\(--rev\) (\d+)%, var\(--panel\)\);/].reduce<(number | undefined)[]>((all, one) => [...all, Number(one.exec(graph)?.[1]) / 100], [undefined])
  expect([rule?.share, rule?.onShare]).toEqual([line, band])
  // With room to spare in each theme that comes with it.
  if (rule) for (const { name, set } of palettes) expect(has(rule, set), name).toBeGreaterThan(3.5)
})

test('a bar can have the colors that a project can have', () => {
  const bars = rules.filter(({ onShare, text }) => onShare === 0.16 && text === 'ink')
  expect(bars.map(({ on }) => on)).toEqual([...pickedColors])
  expect(inOurThemes.map(({ on }) => on)).toEqual([...pickedColors])
})

test('4.499 is not enough', () => {
  const brown = '#9a6c5a'
  const has = contrast(brown, '#ffffff')
  expect(has).toBeGreaterThan(4.499)
  expect(has).toBeLessThan(4.5)
  const found = under({ ...some, panel: '#ffffff', ink: brown }).find(({ rule }) => rule.what === 'ink on panel')
  expect(found?.has).toBe(has)
})

test('what is drawn faintly is looked at as it is drawn', () => {
  // This gray has 4.54 on white. 70% of it has 2.6, and a bar in a chart is only that.
  const faint = under({ ...some, panel: '#ffffff', mut: '#767676' })
  expect(faint.map(({ rule }) => rule.what)).toContain('a gray bar on the page')
  expect(faint.map(({ rule }) => rule.what)).not.toContain('mut on panel')
})

describe.each(palettes)('$name', ({ set }) => {
  test('has every color', () => {
    expect(Object.keys(set)).toEqual([...colors])
  })

  /** Every rule that isn't kept, so that a failure names them all at once. */
  const tooFaint = (which: (rule: Rule) => boolean) =>
    under(set)
      .filter(({ rule }) => which(rule))
      .map(({ rule, has }) => ({ pair: rule.what, has }))

  test('text can be read: 4.5 to 1', () => {
    expect(tooFaint((rule) => !isMixed(rule) && isWords(rule))).toEqual([])
  })

  test('marks, and edges that say something, can be seen: 3 to 1', () => {
    expect(tooFaint((rule) => !isMixed(rule) && !isWords(rule))).toEqual([])
  })

  test('bars in charts, and grips, can be seen: 3 to 1', () => {
    expect(tooFaint((rule) => isMixed(rule) && !isWords(rule))).toEqual([])
  })

  test('words on a bar can be read: 4.5 to 1', () => {
    expect(tooFaint((rule) => isMixed(rule) && isWords(rule))).toEqual([])
    expect(under(set, inOurThemes).map(({ rule, has }) => ({ pair: rule.what, has }))).toEqual([])
  })
})
