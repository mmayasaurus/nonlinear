import { expect, test } from 'vitest'
import { flagsToShow } from './flags.ts'

test('overdue stands before the owner’s own flag, and last without one', () => {
  expect(flagsToShow({ flags: ['stuck', 'flagged'] }, true).map(({ kind }) => kind)).toEqual(['stuck', 'overdue', 'flagged'])
  expect(flagsToShow({ flags: ['stuck'] }, true).map(({ kind }) => kind)).toEqual(['stuck', 'overdue'])
  expect(flagsToShow({ flags: ['stuck'] }, false).map(({ kind }) => kind)).toEqual(['stuck'])
})

test('a flag names the other issue, or how many there are', () => {
  expect(flagsToShow({ flags: [{ blocked: { by: ['TST-3'] } }, { same_files: { with: ['TST-4', 'TST-5'] } }] }, false)).toEqual([
    { kind: 'blocked', words: 'Blocked by TST-3' },
    { kind: 'same_files', words: 'Same files as 2 issues' },
  ])
})
