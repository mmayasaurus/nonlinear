import { renderHooks, renderWithHooks, resetHooks, runLayouts } from '../../../scripts/hooks.tsx'
import type { ComponentProps, ReactNode } from 'react'
import { beforeEach, expect, test, vi } from 'vitest'
import { draftFrom, type Draft } from '../../parts/drafts.ts'
import type { BothValues } from '../../parts/both-values.tsx'
import type { IssueView } from '../../wire/IssueView.ts'
import type { OpinionRound } from '../../wire/OpinionRound.ts'
import { Build } from './build.tsx'
import { useOpinions } from './issue.tsx'

const drafts: Record<string, Draft | undefined> = {}
const send = vi.fn()
const value: OpinionRound = {
  round: 1, built: false, asked: [], options: { code: true, docs: true, brain: true, second: false },
  until: null, ended: 1, second: false, writer: null, writer_unavailable: false,
  summary: { agree: [{ text: '**Agreement**', by: [1] }], differ: [], questions: [] },
  opinions: [{ crew: 1, name: 'agent-a', original: null, answer: {
    advice: 'do_it', size: 3, why: '**Reason**', steps: ['**Step**'], risk: '**Risk**', read: [],
  } }],
}
const issue = (description: string) => ({ id: 'TST-1', description, done_means: [] }) as unknown as IssueView
vi.mock('../../store/hooks.tsx', () => ({
  useDrafts: () => ({
    drafts,
    write(name: string, text: string, from?: string) { drafts[name] = { text, from: draftFrom(drafts[name], from) } },
    throwAway(name: string) { drafts[name] = undefined },
  }),
  useSend: () => ({ send, changed: vi.fn(), forget: vi.fn() }),
  useNotNow: () => undefined, useBasics: () => ({ teams: [], crew: [] }),
  useLast: (answer: unknown) => answer, useAnswer: () => ({ answer: { rounds: [value], total: 1 } }),
}))
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => ({}) }))
vi.mock('../new/new-issue.tsx', () => ({ DoneMeans: () => null }))
vi.mock('../../parts/segments.tsx', () => ({ Segments: () => null }))
vi.mock('../../parts/dialog.tsx', () => ({ Dialog: ({ children, actions }: { children: ReactNode; actions: ReactNode }) => <>{children}{actions}</> }))
let type: (text: string) => void
let save: () => void
let both: ComponentProps<typeof BothValues> | undefined
vi.mock('../../parts/field.tsx', () => ({ Field: ({ onChange }: { onChange: typeof type }) => { type = onChange; return null } }))
vi.mock('../../parts/button.tsx', async (original) => ({
  ...await original<typeof import('../../parts/button.tsx')>(),
  Button: ({ look, isDisabled, onPress }: { look: string; isDisabled: boolean; onPress: () => void }) => {
    if (look === 'primary') save = () => { if (!isDisabled) onPress() }
    return null
  },
}))
vi.mock('../../parts/both-values.tsx', () => ({ BothValues: (props: ComponentProps<typeof BothValues>) => { both = props; return null } }))

beforeEach(resetHooks)
test('a reopened plan cannot overwrite a newer description, even after resolving an earlier change', () => {
  const show = (description: string) => renderWithHooks(<Build issue={issue(description)} value={value} close={vi.fn()} />, runLayouts)
  show('Original')
  type('My plan')
  resetHooks()
  show('Intervening edit')
  save()
  expect(send).not.toHaveBeenCalled()
  expect(both?.isOpen).toBe(true)
  if (!both || !('texts' in both)) throw new Error('Missing descriptions')
  expect(both.texts.map((one) => one.text)).toEqual(['Intervening edit', 'My plan'])
  both.onBoth?.()
  show('Another edit')
  save()
  expect(send).not.toHaveBeenCalled()
  expect(both.texts[1].text).toContain('Intervening edit')
  expect(both.texts[1].text).toContain('My plan')
  both.texts[1].onPress()
  show('Another edit')
  save()
  expect(send.mock.calls[0]?.[0]).toMatchObject({ owner: { build_opinion: { from: 'Another edit', description: 'Intervening edit\n\nMy plan' } } })
})

test('agent explanations, steps, risks and cited summary lines use the shared Markdown renderer', () => {
  const card = renderHooks(() => useOpinions(issue('Original')))
  resetHooks()
  const html = renderWithHooks(card.opinions, runLayouts)
  for (const word of ['Reason', 'Step', 'Risk', 'Agreement']) expect(html).toContain(`<strong>${word}</strong>`)
})
