import { expect, test } from 'vitest'
import type { WhoChecksLine } from '../wire/WhoChecksLine.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { basicsWith } from './shown.ts'
import { fewBasics } from './listed.ts'
import { asLine, lineInWords, lineNow, nearest, whoChoices, whoName, withLine } from './who-checks.ts'

const line = (project: number | null, type: string | null, issues: WhoChecksLine['issues'], pulls: WhoChecksLine['pulls'] = null): WhoChecksLine => ({ project, type, issues, pulls })
const own = line(null, null, 'other_kind')

test('the four choices have the words of the page', () => {
  expect(whoChoices.map(({ name }) => name)).toEqual(['Different model if available', 'Any other agent', 'Only me', 'No review'])
  expect(whoName('owner')).toBe('Only me')
})

test('what is there in a place is what an edit expects to find', () => {
  const lines = [line(null, null, 'owner', 'nobody'), line(3, 'bug', 'nobody')]
  expect(lineNow(lines, { project: null, type: null })).toEqual({ project: null, type: null, issues: 'owner', pulls: 'nobody' })
  expect(lineNow(lines, { project: 3, type: 'bug' })).toEqual({ project: 3, type: 'bug', issues: 'nobody', pulls: null })
  // No line: nothing of its own. The team's own line is always there.
  expect(lineNow(lines, { project: 3, type: null })).toEqual({ project: 3, type: null, issues: null, pulls: null })
  expect(lineNow([], { project: null, type: null })).toEqual({ project: null, type: null, issues: 'other_kind', pulls: null })
})

test('the nearest line counts, with and without each of the four', () => {
  const places = [
    { from: 'team', line: line(null, null, 'any_other') },
    { from: 'type', line: line(null, 'bug', 'owner') },
    { from: 'project', line: line(3, null, 'nobody') },
    { from: 'type_in_project', line: line(3, 'bug', 'any_other') },
  ] as const
  for (let has = 0; has < 16; has++) {
    const lines = places.filter((_, bit) => (has & (1 << bit)) !== 0).map((place) => place.line)
    const among = (bits: number) => {
      const found = places.findLast((_, bit) => (has & bits & (1 << bit)) !== 0)
      return found ? { who: found.line.issues, from: found.from } : { who: 'other_kind', from: 'team' }
    }
    expect(nearest(lines, { project: 3, type: 'bug' }), String(has)).toEqual(among(0b1111))
    expect(nearest(lines, { project: 3, type: 'docs' }), String(has)).toEqual(among(0b0101))
    expect(nearest(lines, { project: 3, type: null }), String(has)).toEqual(among(0b0101))
    expect(nearest(lines, { project: 4, type: 'bug' }), String(has)).toEqual(among(0b0011))
    expect(nearest(lines, { project: null, type: 'bug' }), String(has)).toEqual(among(0b0011))
    expect(nearest(lines, { project: null, type: null }), String(has)).toEqual(among(0b0001))
  }
})

test('a line that is set stands where the server puts it, and one that goes is gone', () => {
  const names = new Map([[3, 'zebra'], [4, 'Apple']])
  let lines: WhoChecksLine[] = [own]
  for (const next of [line(3, 'docs', 'nobody'), line(3, null, 'owner'), line(null, 'docs', 'any_other'), line(4, 'bug', 'owner'), line(null, 'bug', 'nobody')]) {
    lines = withLine(lines, next, names)
  }
  expect(lines).toEqual([own, line(null, 'bug', 'nobody'), line(null, 'docs', 'any_other'), line(4, 'bug', 'owner'), line(3, null, 'owner'), line(3, 'docs', 'nobody')])
  // Another choice in a line that is there.
  lines = withLine(lines, line(3, null, 'any_other'), names)
  expect(lines[4]).toEqual(line(3, null, 'any_other'))
  expect(lines).toHaveLength(6)
  // Taken away. The team's own line stays, with the first choice.
  lines = withLine(lines, { project: 3, type: null, issues: null, pulls: null }, names)
  expect(lines).toHaveLength(5)
  lines = withLine(lines, line(null, null, 'owner'), names)
  expect(lines[0]).toEqual(line(null, null, 'owner'))
  expect(withLine(lines, { project: null, type: null, issues: null, pulls: null }, names)[0]).toEqual(own)
})

test('a change shows at once in the lines of its team, and in no other', () => {
  const [team] = fewBasics.teams
  if (!team) throw new Error('The made-up basics have a team.')
  const basics = { ...fewBasics, teams: [team, { ...team, id: 2, prefix: 'OTH' }] }
  const to = { project: null, type: 'docs', issues: 'owner', pulls: null }
  const from = { ...to, issues: null }
  const after = basicsWith(basics, { what: { team: team.prefix }, changes: [{ field: 'who_checks', from, to }] })
  expect(after.teams[0]?.who_checks).toEqual([own, line(null, 'docs', 'owner')])
  expect(after.teams[1]?.who_checks).toEqual([own])
  // And goes again.
  const back = basicsWith(after, { what: { team: team.prefix }, changes: [{ field: 'who_checks', from: to, to: from }] })
  expect(back.teams[0]?.who_checks).toEqual([own])
})

test('what the server says of a line is read, and anything else isn’t', () => {
  expect(asLine({ project: 3, type: null, issues: 'owner', pulls: null })).toEqual({ project: 3, type: null, issues: 'owner', pulls: null })
  expect(asLine({ issues: 'nobody' })).toEqual({ project: null, type: null, issues: 'nobody', pulls: null })
  for (const odd of [null, true, 'owner', [], { issues: 'anybody' }, { project: 'three', issues: 'owner' }, { type: 3, issues: 'owner' }, { issues: 'owner', pulls: 1 }]) {
    expect(asLine(odd as JsonValue)).toBeUndefined()
  }
})

test('a line reads in a few words', () => {
  const names = new Map([[3, 'Website']])
  expect(lineInWords(line(null, null, 'owner'))).toBe('Only me')
  expect(lineInWords(line(null, 'docs', 'nobody'), names)).toBe('docs: No review')
  expect(lineInWords({ ...line(null, 'docs', 'any_other'), pulls: 'owner' }, names)).toBe('docs: Any other agent, pull requests: Only me')
  expect(lineInWords(line(3, null, 'any_other'), names)).toBe('Website: Any other agent')
  expect(lineInWords(line(3, 'docs', 'other_kind'), names)).toBe('docs in Website: Different model if available')
  expect(lineInWords({ project: 3, type: null, issues: null, pulls: null }, names)).toBe('Website: no line')
  expect(lineInWords(line(9, null, 'owner'), names)).toBe('a project: Only me')
})
