import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { POLICY } from './policy.ts'

const server = join(import.meta.dirname, '../../crates/server/src/pages.rs')

test.skipIf(!existsSync(server))('the tests look at the page under the rules of the server', () => {
  const text = /const POLICY: &str = "([^"]*)"/.exec(readFileSync(server, 'utf8'))?.[1]
  // In Rust a `\` at the end of a line leaves out the break and the spaces after it.
  expect(text?.replace(/\\\n\s*/g, '')).toBe(POLICY)
})
