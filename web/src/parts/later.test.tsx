import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { known } from '../gallery/made-up.ts'
import { choicesFor, cycleChoices, OneOfThem, TickSections } from '../screens/issues/choices.tsx'
import { finds, soFar } from './later.tsx'
import { MenuLines } from './menu.tsx'
import { Picker } from './picker.tsx'

const [first] = known.teams
if (!first) throw new Error('No team.')
/** Cycles 1 to 5 are over, and 6 is the current one. The `id` is never the number. */
const planned = (many: number, before = 2000) => ({ ...first, cycle_choices: Array.from({ length: many }, (_, i): [number, number, boolean] => [i + before + 1, i + 1, i < 5]) })
const nothing = () => { /* Nothing is chosen here. */ }

test('a long plan shows its next hundred cycles, and has all of them to find', () => {
  const choices = cycleChoices(planned(1250))
  expect(choices).toHaveLength(1245)
  const names = (typed: string, asked = 0, chosen = 0) => {
    const { shown, ...rest } = soFar(choices, typed, asked, ({ id }) => id === chosen)
    return { ...rest, names: shown.filter((choice) => finds(choice, typed)).map(({ name }) => name) }
  }
  const start = names('')
  expect([start.names[0], start.names.at(-1), start.names.length, start.left]).toEqual(['Cycle 6', 'Cycle 106', 101, 1144])
  const more = names('', start.ask)
  expect([more.names.at(-1), more.left]).toEqual(['Cycle 206', 1044])
  expect(names('', 0, 3204).names.at(-1)).toBe('Cycle 1204')
  for (const typed of ['1204', '1,204', 'cycle 1,204']) expect(names(typed).names).toEqual(['Cycle 1204'])
  // A search that finds hundreds shows more of them in the same way.
  const many = names('1')
  expect(many.left).toBeGreaterThan(0)
  expect(names('1', many.ask).names).toHaveLength(many.names.length + 100)
})

test('a short plan waits for nothing, and a finished cycle is there only for whoever needs it', () => {
  expect(cycleChoices(planned(106)).some(({ later }) => later)).toBe(false)
  expect(cycleChoices(planned(7)).map(({ name }) => name)).toEqual(['Cycle 6', 'Cycle 7'])
  expect(cycleChoices(planned(7), 2002).map(({ name }) => name)).toEqual(['Cycle 2', 'Cycle 6', 'Cycle 7'])
  expect(cycleChoices(planned(7), true)).toHaveLength(7)
})

test('a menu draws the first ones with a way to the others, and a later one that is chosen has its name', () => {
  const teams = [planned(1250), { ...planned(8, 9000), id: 2, prefix: 'OPS' }]
  const choices = choicesFor('cycle', [], { ...known, teams })
  const lines = (menu: string) => menu.split('class="pop-line"').length - 1
  const draw = (children: ReactNode) => renderToStaticMarkup(<MenuLines label="Cycle" search="Cycle" onClose={nothing}>{children}</MenuLines>)
  const ticks = draw(<TickSections label="Cycle" choices={choices} value={['3204']} onChange={nothing} />)
  // Those of both teams, the chosen one, "Show 100 more" and "No cycle".
  expect(lines(ticks)).toBe(106 + 8 + 1 + 1 + 1)
  expect(ticks).toContain('TST · Cycle 1204')
  expect(ticks).toContain('Show 100 more')
  const one = draw(<OneOfThem label="Cycle" choices={choices} value={null} onChange={nothing} />)
  expect(one).not.toContain('Cycle 1204')
  expect(one).toContain('Show 100 more')
  expect(renderToStaticMarkup(<Picker label="Cycle" none="Cycle" choices={cycleChoices(planned(1250))} value={3204} onChange={nothing} />)).toContain('Cycle 1204')
})
