import { expect, test } from 'vitest'
import { projectsIn } from './several.ts'

test.each([
  ['Cups\nThey hold tea.\n\nTea\nHot.\n\n', ['Cups: They hold tea.', 'Tea: Hot.']],
  // One alone, as a script prints it and as somebody marks it by hand.
  ['Cups\nThey hold tea.\n\n', ['Cups: They hold tea.']],
  ['Cups\r\nThey hold tea.', ['Cups: They hold tea.']],
  // Only names, one of them twice.
  ['The cups\nTea\nthe  CUPS\n\n', ['The cups: ', 'Tea: ']],
])('%j', (text, all) => {
  expect(projectsIn(text).map(({ name, goal }) => `${name}: ${goal}`)).toEqual(all)
})
