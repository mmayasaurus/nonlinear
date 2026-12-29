import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import { notesOfThisWindow } from '../new/notes.ts'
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

test('only a rule sent to this project can put the draft away after a reload', () => {
  const text = 'Take turns.'
  const resume = 'Go on writing: add a rule'
  const shown = (project: number | null, team: string | null) => {
    const props = {
      project: known.projects.find((one) => one.id === 1), crew: [], today: '2026-12-26',
      lines: [{ id: 3, kind: 'rule', text, project, team, at: 1, author: null, checked_at: null, check_again_on: null, last_used_at: null }],
      useAllDrafts: () => [], useField: () => ({ value: '' }), useUnsaved: () => [], useSend: () => ({}),
      useDrafts: () => ({ drafts: { 'new rule': { text, from: '' } } }),
    } as unknown as BrainProps
    return renderToStaticMarkup(<Brain {...props} />)
  }
  const box = new Map<string, string>()
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => box.get(key) ?? null,
    setItem: (key: string, value: string) => { box.set(key, value) },
    removeItem: (key: string) => { box.delete(key) },
  })
  try {
    expect(shown(null, null)).toContain(resume)
    expect(shown(1, 'TST')).toContain(resume)
    const op = { learn: { project: 1, kind: 'rule', text, source: null } }
    notesOfThisWindow('brain').put('1.rule', { request: 'one', op, texts: { text } })
    expect(shown(null, null)).toContain(resume)
    expect(shown(null, 'TST')).toContain(resume)
    expect(shown(1, 'TST')).not.toContain(resume)
  } finally {
    vi.unstubAllGlobals()
  }
})
