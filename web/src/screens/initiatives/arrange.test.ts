import { expect, test } from 'vitest'
import type { Initiative, PlannedProject } from '../planning/made-of.ts'
import { roadmap, summed } from './arrange.ts'

const goal = (id: number, parent: number | null, projects: number[], position = id): Initiative => ({
  id, name: `Goal ${String(id)}`, goal: '', color: null, state: 'running', priority: 0, labels: [], due_on: null, due_by: 'day', parent, position, said: null, projects,
})
const project = (id: number, all = 10, done = 4) => ({ project: { id, name: `Project ${String(id)}` }, all, begun: 0, done }) as PlannedProject
const all = [project(1), project(2), project(3)]
const shape = (goals: Initiative[], folded: number[] = []) => roadmap(goals, all, new Set(folded)).map(({ key, deep }) => `${'  '.repeat(deep)}${key}`)

test('a goal is followed by its own projects, and then by the smaller goals below it', () => {
  expect(shape([goal(1, null, [1]), goal(2, 1, [2, 3]), goal(3, null, [])])).toEqual(['goal 1', '  goal 1 project 1', '  goal 2', '    goal 2 project 2', '    goal 2 project 3', 'goal 3'])
  // By the places that they were given, and not by their numbers.
  expect(shape([goal(1, null, [], 2), goal(2, null, [], 1)])).toEqual(['goal 2', 'goal 1'])
})

test('what is folded keeps to itself what stands below it', () => {
  expect(shape([goal(1, null, [1]), goal(2, 1, [2]), goal(3, null, [3])], [1])).toEqual(['goal 1', 'goal 3', '  goal 3 project 3'])
  expect(shape([goal(1, null, [1]), goal(2, 1, [2])], [2])).toEqual(['goal 1', '  goal 1 project 1', '  goal 2'])
})

test('only a goal with something below it can be folded', () => {
  const lines = roadmap([goal(1, null, []), goal(2, 1, []), goal(3, null, [2]), goal(4, null, [])], all, new Set([1, 4]))
  expect(lines.map(({ key, hasMore, isOpen }) => [key, hasMore, isOpen])).toEqual([
    ['goal 1', true, false], ['goal 3', true, true], ['goal 3 project 2', false, false], ['goal 4', false, false],
  ])
})

test('a project can stand in two goals, and counts once in what holds both', () => {
  const goals = [goal(1, null, []), goal(2, 1, [1, 2]), goal(3, 1, [1])]
  expect(shape(goals)).toEqual(['goal 1', '  goal 2', '    goal 2 project 1', '    goal 2 project 2', '  goal 3', '    goal 3 project 1'])
  const [top] = roadmap(goals, all, new Set())
  expect(top?.projects.map(({ project }) => project.id)).toEqual([1, 2])
  expect(summed(top?.projects ?? [])).toEqual({ all: 20, done: 8 })
})

test('nothing is lost: not a goal whose parent isn’t here, not one that goes in a circle', () => {
  expect(shape([goal(1, 9, [1]), goal(2, null, [])])).toEqual(['goal 1', '  goal 1 project 1', 'goal 2'])
  expect(shape([goal(1, 2, []), goal(2, 1, []), goal(3, null, [])]).map((one) => one.trim()).sort()).toEqual(['goal 1', 'goal 2', 'goal 3'])
  // A project that isn't here any more has no line, and the others stay.
  expect(shape([goal(1, null, [7, 2])])).toEqual(['goal 1', '  goal 1 project 2'])
})

test('fifty goals below each other are fifty lines', () => {
  const deep = Array.from({ length: 50 }, (_, i) => goal(i + 1, i === 0 ? null : i, i === 49 ? [1] : []))
  const lines = roadmap(deep, all, new Set())
  expect(lines).toHaveLength(51)
  expect(lines[0]?.projects).toHaveLength(1)
})
