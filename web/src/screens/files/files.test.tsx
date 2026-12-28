import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { Going } from '../usage-and-files.ts'
import { Files, howMany, staysWithNext } from './files.tsx'

const nothing = () => undefined
const one = (key: string, more: Going extends infer G ? (G extends Going ? Omit<G, 'key' | 'name' | 'size'> : never) : never, name = `${key}.png`): Going => ({ key, name, size: 2048, ...more })
const drawn = (going: Going[]) =>
  renderToStaticMarkup(
    <Files files={[]} going={going} fileHref={() => '#'} onAttach={nothing} onStop={nothing} onStopAll={nothing} onAgain={nothing} onTakeAway={nothing} />,
  )

test('the count says how many were attached, and how many weren’t', () => {
  const attached = one('1', { state: 'attached' })
  expect(howMany([])).toBe('')
  expect(howMany([attached, one('2', { state: 'going', sent: 1 }), one('3', { state: 'next', version: null })])).toBe('1 of 3 attached')
  // The server went away with the last one. It wasn't attached, so it still counts.
  expect(howMany([attached, attached, attached, one('4', { state: 'refused', why: 'No answer.' })])).toBe('3 of 4 attached, 1 wasn’t')
  expect(howMany([attached, one('2', { state: 'too_big' }), one('3', { state: 'stopped' })])).toBe('1 of 3 attached, 2 weren’t')
})

test('the next files take away only what is over: what is on its way or was refused stays', () => {
  const all = [
    one('1', { state: 'attached' }), one('2', { state: 'going', sent: 1 }), one('3', { state: 'next', version: null }),
    one('4', { state: 'too_big' }), one('5', { state: 'refused', why: 'No answer.' }), one('6', { state: 'stopped' }),
  ]
  expect(all.filter(staysWithNext).map(({ state }) => state)).toEqual(['going', 'next', 'refused'])
})

test('a line says why its file isn’t attached, and offers only what fits', () => {
  const page = drawn([
    one('1', { state: 'refused', why: 'The disk is full.' }),
    one('2', { state: 'stopped' }),
    one('3', { state: 'next', version: 3 }),
  ])
  expect(page).toContain('The disk is full.')
  expect(page).toContain('Stopped, so it isn’t attached')
  expect(page).toContain('Comes next, as version 3')
  expect(page.match(/aria-label="[^"]*"/g)).toEqual([
    'aria-label="Files"', 'aria-label="Try again: 1.png"', 'aria-label="Take away the line about 1.png"', 'aria-label="Take away the line about 2.png"', 'aria-label="Stop 3.png"',
  ])
  // Something is on its way, so the button at the top stops it.
  expect(page).toContain('Stop all of them')
  expect(drawn([one('1', { state: 'refused', why: 'No.' })])).not.toContain('Stop all of them')
})

test('a name is shown with its letters in the order in which they are written', () => {
  const page = drawn([one('1', { state: 'next', version: null }, 'invoice\u202etxt.exe')])
  expect(page).toContain('invoicetxt.exe')
  expect(page).not.toContain('\u202e')
})
