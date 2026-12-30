import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { screens } from '../all.ts'
import { preferencesPages } from '../preferences/settings-search.ts'

// What the core says about going back to a backup names buttons of these screens. Somebody reads it
// when the database is damaged, and looks for exactly those.

const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8')

test('the way back to a backup is told in the words that stand on the screens', () => {
  const core = '../../../../crates/core/src'
  // Without the line breaks, which fall anywhere.
  const errors = read(`${core}/error.rs`).replace(/\\\n\s*/g, '').replaceAll('\\"', '"')
  const told = ['DAMAGED', 'WRONG_WORD', 'IN_THE_APP'].map((name) => new RegExp(`const ${name}: &str = "(.*)";`).exec(errors)?.[1] ?? '')
  const readMe = read(`${core}/before_start_read_me.txt`).replace(/\s+/g, ' ')
  const way = /open Preferences, choose Backups, press "Look inside" beside [^"]*, and then "Go back to this backup…"/
  for (const text of [...told, readMe]) expect(text).toMatch(way)
  // Before the way by hand.
  expect(readMe.search(way)).toBeLessThan(readMe.indexOf('Take nonlinear.db from the newest backup'))

  expect(screens.some(({ name }) => name === 'Preferences')).toBe(true)
  expect(preferencesPages.backups).toBe('Backups')
  expect(read('backups.tsx')).toContain("'Look inside'")
  expect(read('live-copy.tsx')).toMatch(/^\s*Go back to this backup…$/m)
})
