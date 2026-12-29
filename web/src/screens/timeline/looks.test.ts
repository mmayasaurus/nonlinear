import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { blocksIn } from '../../theme/blocks.ts'
import { contrast, mixed } from '../../theme/contrast.ts'
import { inOurThemes, rules } from '../../theme/rules.ts'
import { barColors, colorOf, ISSUE, PALE, PART } from './looks.ts'

const blocks = blocksIn(readFileSync(new URL('../../theme/themes.css', import.meta.url), 'utf8'))

// That of a project's bar is in theme/rules.ts. This one isn't, so a person's own colors aren't
// held against it.
test('the edge of an issue’s bar can be told from its inside in every theme', () => {
  expect(blocks.size).toBeGreaterThan(8)
  for (const [name, colors] of blocks) {
    for (const color of barColors) expect(contrast(colors[color], mixed(colors[color], colors.panel, ISSUE / 100)), `${name}, ${color}`).toBeGreaterThanOrEqual(3)
  }
  expect(Object.values(colorOf).every((color) => barColors.includes(color))).toBe(true)
})

test('how much of its color is in a project’s bar is what the rules hold', () => {
  const shareOf = (what: string) => [...rules, ...inOurThemes].find((rule) => rule.what === what)?.onShare
  for (const color of barColors) {
    expect(shareOf(`ink on the finished part of a bar of ${color}`)).toBe(PART / 100)
    expect(shareOf(`the edge of a bar of ${color}`)).toBe(PALE / 100)
  }
})
