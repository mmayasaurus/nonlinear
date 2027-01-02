import { renderHooks, resetHooks, runEffects, runLayouts } from '../../scripts/hooks.tsx'
import type { ReactElement } from 'react'
import { afterEach, expect, test } from 'vitest'
import type { SuggestionView } from '../wire/SuggestionView.ts'
import { draftAfter, draftFrom, type Draft } from './drafts.ts'
import { Suggested } from './suggested.tsx'

afterEach(() => { resetHooks() })

const one: SuggestionView = {
  id: 4, revision: 7, author: 'agent-a', at: 0, why: '', refused: false, helped: [], sections: [], decided: null, may_decide: true,
  places: [{ was: 'It ends.', now: 'It expires.' }], changed: [], replies: [],
}

function all(node: unknown): ReactElement<Record<string, unknown>>[] {
  if (!node || typeof node !== 'object') return []
  if (Array.isArray(node)) return node.flatMap(all)
  const it = node as ReactElement<Record<string, unknown>>
  return [it, ...all(it.props['children'])]
}

/** The card with its drafts as the store keeps them. */
function card(onAnswer: () => Promise<unknown>) {
  const drafts: Record<string, Draft> = {}
  let view = one
  const keep = (name: string, now: Draft | null) => {
    if (now) drafts[name] = now
    else Reflect.deleteProperty(drafts, name)
  }
  const draw = () => {
    const tree = renderHooks(() => Suggested({
      one: view, isOpen: true, onOpen: () => undefined, people: { owner: 'You', crew: [] }, onAnswer, onReply: () => Promise.resolve(),
      useDrafts: () => ({
        drafts: { ...drafts },
        write: (name, text, from) => { keep(name, { from: draftFrom(drafts[name], from), text }) },
        putAway: (name, sent, saved) => { keep(name, draftAfter(drafts[name], sent, saved)) },
        throwAway: (name) => { keep(name, null) },
      }),
    }))
    runLayouts()
    runEffects()
    return all(tree)
  }
  const press = (name: string) => {
    const button = draw().find(({ props }) => props['children'] === name)
    ;(button?.props['onPress'] as () => void)()
  }
  const field = (label: string) => draw().find(({ props }) => props['label'] === label)
  const type = (label: string, text: string) => {
    (field(label)?.props['onChange'] as (text: string) => void)(text)
    draw()
  }
  const words = () => JSON.stringify(draw().map(({ props }) => props['children']).filter((child) => typeof child === 'string'))
  const again = () => {
    resetHooks()
    return it
  }
  const it = { drafts, draw, again, press, field, type, words, becomes: (now: Partial<SuggestionView>) => { view = { ...view, ...now } } }
  return it
}
const settled = () => new Promise((done) => { setTimeout(done) })

test('only the text that was sent goes, and whoever writes on stays in the field', async () => {
  let yes: (() => void) | undefined
  const it = card(() => new Promise<void>((done) => { yes = done }))
  it.press('Edit')
  it.type('Suggested text', 'It stops.')
  it.press('Save changes')
  await settled()
  it.type('Suggested text', 'It stops here.')
  yes?.()
  await settled()
  it.becomes({ revision: 9, places: [{ was: 'It ends.', now: 'It stops.' }] })
  expect(it.field('Suggested text')?.props['value']).toBe('It stops here.')
  expect(it.words()).not.toContain('changed while')
  it.press('Save changes')
  await settled()
  yes?.()
  await settled()
  expect(it.drafts).toEqual({})
  expect(it.field('Suggested text')).toBeUndefined()
})

test('nothing that was written goes with a no or with Cancel, and new words of somebody else show beside it', async () => {
  const it = card(() => Promise.reject(new Error('This suggestion was edited meanwhile.')))
  it.press('Edit')
  it.type('Suggested text', 'It stops.')
  it.press('Save changes')
  await settled()
  it.becomes({ revision: 8, places: [{ was: 'It ends.', now: 'It is over.' }] })
  expect(it.field('Suggested text')?.props['value']).toBe('It stops.')
  expect(it.words()).toContain('edited meanwhile')
  // It changes once more, and nobody has to press Save to learn that.
  const fresh = it.again()
  fresh.becomes({ revision: 9, places: [{ was: 'It ends.', now: 'It is gone.' }] })
  expect(fresh.words()).toContain('changed while you were writing')
  expect(fresh.draw().some(({ props }) => props['now'] === 'It is gone.')).toBe(true)
  it.press('Cancel')
  expect(it.drafts['edit-0']?.text).toBe('It stops.')
  it.press('Continue editing')
  expect(it.field('Suggested text')?.props['value']).toBe('It stops.')
  it.press('Cancel')
  it.press('Decline')
  it.type('Why? (optional)', 'Too short.')
  it.press('Cancel')
  expect(it.drafts['why']?.text).toBe('Too short.')
})
