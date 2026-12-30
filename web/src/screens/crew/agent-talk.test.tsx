import type { ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { draftAfter, type Draft, type Drafting } from '../../parts/drafts.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import { NumberOf, talkNumberDraft } from './agent-talk.tsx'
import { numberLines } from './talk-numbers.ts'
import { WhoIsThere } from './who-is-there.tsx'

let savePress: (() => void) | undefined
let closed = 0

vi.mock('../../parts/field-ask.tsx', () => ({
  FieldAsk({ answers }: { answers: (close: () => void) => ReactElement<{ children: [ReactElement<{ onPress: () => void }>, unknown] }> }) {
    const rendered = answers(() => { closed++ })
    savePress = rendered.props.children[0].props.onPress
    return null
  },
}))

function makeDrafts(): Drafting {
  let drafts: Record<string, Draft> = {}
  const writing: Drafting = {
    get drafts() { return drafts },
    write(name, text) { drafts[name] = { from: drafts[name]?.from ?? '', text } },
    putAway(name, sent) {
      const left = draftAfter(drafts[name], sent)
      if (left) drafts[name] = left
      else writing.throwAway(name)
    },
    throwAway(name) { drafts = Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name)) },
  }
  return writing
}

test('a custom number stays in drafts until the save is confirmed, and never clears newer typing', () => {
  const [line] = numberLines
  if (!line) throw new Error('missing line')
  const draft = talkNumberDraft(line.id)
  const writing = makeDrafts()
  writing.write(draft, '12')
  closed = 0
  let confirm: () => void = () => { throw new Error('Nothing was sent') }
  let sentValue: number | null | undefined

  renderToStaticMarkup(
    <NumberOf
      line={line}
      value={6}
      writing={writing}
      saving={{ isSaving: false, refused: undefined }}
      off={undefined}
      onChange={(value, then) => {
        sentValue = value
        if (then) confirm = then
      }}
    />,
  )

  savePress?.()
  expect(sentValue).toBe(12)
  // Before the server confirms (or on refusal), the draft stays and the popup stays open.
  expect(writing.drafts[draft]?.text).toBe('12')
  expect(closed).toBe(0)

  // Confirming without newer edits clears the draft and closes the popup.
  confirm()
  expect(writing.drafts[draft]).toBeUndefined()
  expect(closed).toBe(1)

  // If somebody typed a new number while the save was in flight, confirming keeps the newer draft.
  writing.write(draft, '15')
  closed = 0
  confirm = () => { throw new Error('Nothing was sent') }
  renderToStaticMarkup(
    <NumberOf
      line={line}
      value={12}
      writing={writing}
      saving={{ isSaving: false, refused: undefined }}
      off={undefined}
      onChange={(_value, then) => { if (then) confirm = then }}
    />,
  )
  savePress?.()
  writing.write(draft, '150')
  confirm()
  expect(writing.drafts[draft]?.text).toBe('150')
})

test('the per-agent menu button is not clipped with .unseen', () => {
  const member: CrewMember = {
    crew: { id: 1, name: 'agent-a', family: 'Claude', portrait: null, strengths: '', account: 'Codex', teams: [], teams_in_trash: [], on_shift: true },
    working: true,
    last_heard: 1_700_000_000_000,
    work: { has: [], checks: [], owns: [], lately: [], pulls: [], pulls_in_all: 0, waiting_on_you: 0, held_by: [], all: 0 },
  }
  const html = renderToStaticMarkup(
    <WhoIsThere
      members={[member]}
      retired={[]}
      accounts={[]}
      links={{ issue: () => '#', pull: () => '#', agent: () => '#', questions: () => '#', accounts: '#' }}
      writing={makeDrafts()}
      there={[]}
      pauses={[]}
      nearly={[]}
      projects={[]}
      teams={[]}
      talk="little"
      talkHref="#talk"
      onAdd={() => undefined}
      onChange={() => undefined}
      onShowSignOn={() => undefined}
      onRetire={() => undefined}
      onBringBack={() => undefined}
      onGoOn={() => undefined}
      onPause={() => undefined}
      onTakeBack={() => undefined}
      onStop={() => undefined}
      onTakeOver={() => undefined}
      onGive={() => undefined}
      onLeave={() => undefined}
      onStartAgain={() => undefined}
      onLetGoOn={() => undefined}
    />,
  )
  expect(html).toContain('class="there-more"')
  expect(html).not.toContain('there-more unseen')
})
