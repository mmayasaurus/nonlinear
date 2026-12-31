import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { FRAME_POLICY, POLICY } from './policy.ts'

const server = join(import.meta.dirname, '../../crates/server/src/pages.rs')

test('the tests look at the page under the rules of the server', () => {
  const all = readFileSync(server, 'utf8')
  // In Rust a `\` at the end of a line leaves out the break and the spaces after it.
  const said = (name: string) => new RegExp(`const ${name}: &str = "([^"]*)"`).exec(all)?.[1]?.replace(/\\\n\s*/g, '')
  expect(said('POLICY')).toBe(POLICY)
  expect(said('FRAME_POLICY')).toBe(FRAME_POLICY)
})
