import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import * as safety from './safety.ts'

const straight = (text: string) => text.replaceAll('’', "'").replace(/\s+/g, ' ')
const said = ['docs/security/phone.md', 'docs/superpowers/plans/2026-12-26-stage-2-the-phone.md']
  .map((file) => straight(readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8')))
  .join('\n')

test.each(Object.entries(safety))('%s stands in the plan or in the security page, word for word', (_name, sentence) => {
  expect(said).toContain(straight(sentence))
})
