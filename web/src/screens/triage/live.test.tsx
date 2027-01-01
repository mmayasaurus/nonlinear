import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { LiveTriage } from './live.tsx'
import type { InTriage } from './made-of.ts'

const due = new Date(2026, 11, 31, 10).getTime()
vi.mock('../../store/hooks.tsx', () => ({
  useStore: () => ({ row: () => undefined }),
  useAnswer: () => ({ answer: { waiting: [{ issue: { id: 'TST-1' }, away: { until: null, until_ms: due } }] } }),
  useBasics: () => ({ teams: [] }),
  usePref: () => [[]],
  useNotNow: () => undefined,
  useDrafts: vi.fn(), useAllDrafts: vi.fn(),
}))
vi.mock('../shell/around.ts', () => ({ useKept: () => [null], useScreenKeys: vi.fn(), useTeamShown: () => undefined }))
vi.mock('../shell/noted.ts', () => ({ useSaidEdit: vi.fn() }))
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: vi.fn() }))
vi.mock('./triage.tsx', () => ({
  Triage: ({ waiting }: { waiting: InTriage[] }) => waiting[0]?.away ? 'deferred' : 'waiting',
}))

test('a timed deferral ends on the open page before the next change arrives', () => {
  vi.useFakeTimers()
  try {
    vi.setSystemTime(due - 1)
    expect(renderToStaticMarkup(<LiveTriage />)).toBe('deferred')
    vi.setSystemTime(due)
    expect(renderToStaticMarkup(<LiveTriage />)).toBe('waiting')
  } finally {
    vi.useRealTimers()
  }
})
