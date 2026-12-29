import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { happenedInWords, tellings } from './telling.ts'

test('there is a switch for every kind of notice that the Mac can show, by its own name', () => {
  const desk = readFileSync(new URL('../../../../crates/server/src/desk.rs', import.meta.url), 'utf8')
  const kinds = /pub enum NoticeKind \{([^}]*)\}/.exec(desk)?.[1] ?? ''
  const names = [...kinds.matchAll(/^ {4}([A-Z]\w+),$/gm)].map(([, name = '']) => name.replace(/(?<=.)[A-Z]/g, (letter) => `_${letter}`).toLowerCase())
  expect(names).toContain('new_folder')
  expect(tellings.map(({ id }) => id).sort()).toEqual(names.sort())
})

test('a new folder is told at first, and what the page says of it names neither the folder nor the name', () => {
  expect(tellings.find(({ id }) => id === 'new_folder')).toMatchObject({ name: 'Nonlinear asks me about a new folder', usual: true })
  expect(happenedInWords({ what: 'new_folder', by: 'agent-a', at: 0 })).toBe('Nonlinear asked you about a new folder')
})
