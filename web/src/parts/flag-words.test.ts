import { expect, test } from 'vitest'
import { flagOthers, flagWords } from './flag-words.ts'

test('a flag about other issues names one, and counts more', () => {
  expect(flagWords({ blocked: { by: ['TST-21'] } })).toBe('Blocked by TST-21')
  expect(flagWords({ blocked: { by: ['TST-21', 'TST-3', 'TST-9'] } })).toBe('Blocked by 3 issues')
  expect(flagWords({ same_files: { with: ['TST-3'] } })).toBe('Same files as TST-3')
  expect(flagWords({ same_files: { with: ['TST-3', 'TST-4'] } })).toBe('Same files as 2 issues')
})

test('any other flag says its name, and so does one that names nobody', () => {
  expect(flagWords('stuck')).toBe('Stuck')
  expect(flagWords('flagged')).toBe('Flagged by you')
  expect(flagWords({ blocked: { by: [] } })).toBe('Blocked')
  expect(flagWords({ same_files: { with: [] } })).toBe('Same files')
})

test('the others of a flag are those that it names', () => {
  expect(flagOthers({ blocked: { by: ['TST-21', 'TST-3'] } })).toEqual(['TST-21', 'TST-3'])
  expect(flagOthers({ same_files: { with: ['TST-3'] } })).toEqual(['TST-3'])
  expect(flagOthers('running_quiet')).toEqual([])
})
