import { expect, test } from 'vitest'
import { hasToShow, placeAfterDrop } from './kinds.ts'

const all = [10, 20, 30, 40].map((id) => ({ id }))

test('a status lands where it was dropped, and nowhere if it stands there already', () => {
  expect(placeAfterDrop(all, 10, 30, 'after')).toEqual({ from: 0, to: 2 })
  expect(placeAfterDrop(all, 10, 30, 'before')).toEqual({ from: 0, to: 1 })
  expect(placeAfterDrop(all, 40, 10, 'before')).toEqual({ from: 3, to: 0 })
  expect(placeAfterDrop(all, 20, 10, 'after')).toBeUndefined()
  expect(placeAfterDrop(all, 20, 30, 'before')).toBeUndefined()
  // Dropped on itself, or on one that went away meanwhile.
  expect(placeAfterDrop(all, 20, 20, 'after')).toBeUndefined()
  expect(placeAfterDrop(all, 20, 99, 'after')).toBeUndefined()
})

test('the last one of a kind that Nonlinear needs has to show', () => {
  const status = (id: number, kind: string, hidden = false) => ({ id, name: kind, kind, hidden })
  const todo = status(1, 'todo')
  expect(hasToShow(todo, [todo, status(2, 'review')])).toBe(true)
  expect(hasToShow(todo, [todo, status(2, 'todo', true)])).toBe(true)
  expect(hasToShow(todo, [todo, status(2, 'todo')])).toBe(false)
  expect(hasToShow(status(2, 'review'), [todo, status(2, 'review')])).toBe(false)
})
