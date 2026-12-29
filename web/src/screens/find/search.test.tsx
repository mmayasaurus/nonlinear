import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { SearchHit } from './hits.ts'
import { Search } from './search.tsx'

const fileHit = (more: Partial<SearchHit> = {}): SearchHit => ({
  kind: 'file',
  id: 'TST-21',
  title: 'Bring issues over from another tracker',
  snippet: 'marker-test.csv',
  outside: false,
  by: 'agent-b',
  by_person: false,
  authors: ['agent-b'],
  reported: false,
  at: 0,
  place: 'file',
  project: null,
  comment: null,
  file: 9,
  versions: 2,
  ...more,
})

const nothing = () => undefined

function draw(hits: readonly SearchHit[], words = 'marker') {
  return renderToStaticMarkup(
    <Search words={words} onWords={nothing} found={{ words, hits }} crew={[]} onOpen={nothing} onNewIssue={nothing} onLeave={nothing} />,
  )
}

test('a file hit shows the file name first, then the issue number and title, and versions when more than one', () => {
  const html = draw([fileHit()])
  const text = html.replace(/<[^>]+>/g, '')
  const titleMatch = /class="search-title">([\s\S]*?)<\/span><span class="search-where">([\s\S]*?)<\/span>/.exec(html)
  expect(titleMatch).not.toBeNull()
  const firstLine = (titleMatch?.[1] ?? '').replace(/<[^>]+>/g, '')
  const secondLine = (titleMatch?.[2] ?? '').replace(/<[^>]+>/g, '')
  expect(firstLine).toBe('marker-test.csv')
  expect(secondLine).toBe('On TST-21, Bring issues over from another tracker, 2 versions')
  expect(text).toContain('marker-test.csv')

  // One version leaves out the version count.
  const oneVersion = draw([fileHit({ versions: 1 })])
  const oneMatch = /class="search-title">([\s\S]*?)<\/span><span class="search-where">([\s\S]*?)<\/span>/.exec(oneVersion)
  expect((oneMatch?.[1] ?? '').replace(/<[^>]+>/g, '')).toBe('marker-test.csv')
  expect((oneMatch?.[2] ?? '').replace(/<[^>]+>/g, '')).toBe('On TST-21, Bring issues over from another tracker')
})
