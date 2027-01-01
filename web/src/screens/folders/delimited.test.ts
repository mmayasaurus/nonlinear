import { expect, test } from 'vitest'
import { tableOf } from './delimited.ts'
import { rowAt } from './rows.ts'

test('editing and reopening a cell preserves the other fields, quotes and final line end', () => {
  const file = 'id,name\n"001","first\nline"\n"001","first\nline"\n'
  const table = tableOf('table.csv', file)
  if (!table) throw new Error('The table could not be read.')
  const changed = table.write([{ id: 1, row: rowAt(table.rows, 1), column: 1, to: 'a,"b"' }])
  expect(changed).toBe('id,name\n"001","first\nline"\n"001","a,""b"""\n')
  expect(table.write(table.recover(changed) ?? [])).toBe(changed)
  expect(table.recover(changed + 'more,words')).toBeUndefined()
  expect(tableOf('table.csv', file + '1,"unfinished')).toBeUndefined()
})
