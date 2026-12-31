import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { screens } from '../all.ts'
import { preferencesPages } from '../preferences/settings-search.ts'
import { filesFound } from './from-server.ts'

// The page knows the notices about attached files only by their words, and it would leave them out
// without a sound if the core said it in others. And what the core says about going back to a backup names buttons of these screens. Somebody reads it
// when the database is damaged, and looks for exactly those.

const read = (path: string) => readFileSync(join(import.meta.dirname, path), 'utf8')

test('the three notices about attached files are known by their first sentence, and no other is', () => {
  const core = ['backup_notices.rs', 'backup_files.rs'].map((name) => read(`../../../../crates/core/src/${name}`)).join('')
  const whats = [...core.matchAll(/(?:what: |PUT_BACK: &str = )"([^"]+)"/g)].map(([, what = '']) => what)
  const asks = whats.map((what, id) => ({
    id, issue: null, crew: null, question: `${what} And more.`, choices: [], pick: null, reason: null, meanwhile: null,
    asked_at: 1, answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false,
  }))
  expect(asks.length).toBeGreaterThan(5)
  expect(filesFound(asks).map(({ what, isRight }) => [what, isRight])).toEqual([
    ["Nonlinear couldn't put back these files from a backup.", false],
    ["Some attached files couldn't be copied into the last backup.", false],
    ['Nonlinear put back these files from a backup.', true],
  ])
})

test('recovery instructions give the app steps before Finder, and both backup actions are available', () => {
  const core = '../../../../crates/core/src'
  // Without the line breaks, which fall anywhere.
  const errors = read(`${core}/error.rs`).replace(/\\\n\s*/g, '').replaceAll('\\"', '"')
  const told = ['DAMAGED', 'WRONG_WORD', 'IN_THE_APP'].map((name) => new RegExp(`const ${name}: &str = "(.*)";`).exec(errors)?.[1] ?? '')
  const readMe = read(`${core}/before_start_read_me.txt`).replace(/\s+/g, ' ')
  // The names stand here once, for the instructions and for the buttons.
  const [look, back] = ['Preview backup', 'Restore this backup…']
  const way = new RegExp(`open Preferences, choose Backups, press "${look}" beside [^"]*, and then "${back}"`)
  for (const text of [...told, readMe]) expect(text).toMatch(way)
  // Before the way by hand.
  expect(readMe.search(way)).toBeLessThan(readMe.indexOf('Take nonlinear.db from the newest backup'))

  expect(screens.some(({ name }) => name === 'Preferences')).toBe(true)
  expect(preferencesPages.backups).toBe('Backups')
  expect(read('backups.tsx')).toContain(`'${look}'`)
  expect(read('live-copy.tsx')).toMatch(new RegExp(`^\\s*${back}$`, 'm'))
})
