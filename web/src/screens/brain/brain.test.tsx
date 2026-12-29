import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { Brain, type BrainProps } from './brain.tsx'

function visit(id: number, everywhere?: ReadonlySet<number>) {
  const props = {
    project: known.projects.find((one) => one.id === id), lines: [], everywhere, crew: [], today: '2026-12-26',
    useAllDrafts: () => [
      { about: 'fact-4', name: 'text.1', from: 'Before', text: 'Words for this line' },
      { about: 'fact-7', name: 'text', from: '', text: 'Older words' },
      { about: 'project-1', name: 'text', from: '', text: 'Unrelated words' },
    ],
    useField: () => ({ value: '' }), useDrafts: () => ({ drafts: {} }), useUnsaved: () => [], useSend: () => ({}),
  } as unknown as BrainProps
  return renderToStaticMarkup(<Brain {...props} />)
}

test('a fresh visit shows words for a missing line only in its project', () => {
  expect(visit(1)).toContain('Words for this line')
  expect(visit(2)).not.toContain('Words for this line')
})

test('older words with no project are still reachable from either project', () => {
  for (const id of [1, 2]) {
    const page = visit(id, new Set())
    expect(page).toContain('Older words')
    expect(page).toContain('Its project is unknown')
    expect(page).not.toContain('Unrelated words')
  }
})

test('older words are only called lost once it is known that no project has their line', () => {
  expect(visit(1)).not.toContain('Older words')
  expect(visit(1, new Set([7]))).not.toContain('Older words')
})
