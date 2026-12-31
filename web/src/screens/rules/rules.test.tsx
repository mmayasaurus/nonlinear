import { isValidElement, type EffectCallback, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { Draft } from '../../parts/drafts.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { NEW, textOf, wordsOf } from './draft.ts'
import { madeRuleId, markMadeMoved, noteMadeRule, saveInTurn } from './in-turn.ts'
import type { RuleDraft, RuleView } from './made-of.ts'

const effects: EffectCallback[] = []
vi.mock('react', async (original) => ({
  ...await original<typeof import('react')>(),
  useEffect: (start: EffectCallback) => { effects.push(start) },
}))

const { RuleForm } = await import('./rule-form.tsx')
const { Rules } = await import('./rules.tsx')
type RulesProps = import('./rules.tsx').RulesProps

const [firstTeam] = known.teams
if (!firstTeam) throw new Error('The made-up things have no team.')
const team: TeamView = firstTeam

const sameWords = {
  name: 'Texts can wait',
  only_if: [{ by: 'type' as const, is: true, any: ['docs'] }],
  then: [{ leave_triage: { to: 'Backlog' } }],
  on: true,
  times: 0,
  switched_off: null,
}

function draw(rules: readonly RuleView[], from: string, text: string) {
  const props: RulesProps = {
    team,
    known,
    types: ['docs'],
    areas: [],
    tabs: [],
    rules,
    timesHref: ({ id }) => `#rule-${String(id)}`,
    onSave: () => Promise.resolve(5),
    onTurn: () => Promise.resolve(),
    onMove: () => Promise.resolve(),
    tried: null,
    onTry: () => undefined,
    handOns: 3,
    onHandOns: () => Promise.resolve(),
    useDrafts: () => ({
      drafts: { [NEW]: { from, text } },
      write: () => undefined,
      putAway: () => undefined,
      throwAway: () => undefined,
    }),
    write: () => undefined,
  }
  return renderToStaticMarkup(<Rules {...props} />)
}

const rowOf = (html: string, id: number) => html.slice(html.indexOf(`data-rule="${String(id)}"`), html.indexOf(`data-rule="${String(id)}"`) + 600)

test('a remaining draft of a new rule goes only to the rule whose ID the save returned, never an identical existing one', () => {
  const existing: RuleView = { id: 4, ...sameWords }
  const created: RuleView = { id: 5, ...sameWords }
  const saved = textOf(wordsOf(created))
  const edited = textOf({ ...wordsOf(created), name: 'Texts can wait, newer' })

  // Without a saved ID, an identical existing rule never gets the draft.
  const withoutId = draw([created, existing], saved, edited)
  expect(rowOf(withoutId, 4)).not.toContain('You have unsaved edits.')
  expect(rowOf(withoutId, 5)).not.toContain('You have unsaved edits.')

  // Once save returns ID 5, the draft goes to rule 5 even when rule 4 has identical words and comes last.
  expect(noteMadeRule(`rules-${String(team.id)}`, saved, 5)).toBe(true)
  const withId = draw([created, existing], saved, edited)
  expect(rowOf(withId, 5)).toContain('You have unsaved edits.')
  expect(rowOf(withId, 4)).not.toContain('You have unsaved edits.')

  // Even if rule 5 was renamed meanwhile, the draft still matches rule 5 by ID, not rule 4 by words.
  const renamed = draw([{ ...created, name: 'Renamed by another' }, existing], saved, edited)
  expect(rowOf(renamed, 5)).toContain('You have unsaved edits.')
  expect(rowOf(renamed, 4)).not.toContain('You have unsaved edits.')

  // While rule 5 is not yet in the list, rule 4 still does not receive the draft.
  expect(madeRuleId(`rules-${String(team.id)}`, { from: saved, text: edited }, [existing], { [NEW]: { from: saved, text: edited } })).toBeUndefined()

  // Once moved off `new`, a follow-up save for ID 5 does not touch a brand-new draft in `new`.
  markMadeMoved(`rules-${String(team.id)}`, saved)
  expect(noteMadeRule(`rules-${String(team.id)}`, edited, 5)).toBe(false)
})

function findFormSave(node: ReactNode): (() => void) | undefined {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) {
      const found = findFormSave(child)
      if (found) return found
    }
    return undefined
  }
  if (!isValidElement<{ onSave?: () => void; children?: ReactNode }>(node)) return undefined
  if (node.type === RuleForm && typeof node.props.onSave === 'function') return node.props.onSave
  return findFormSave(node.props.children)
}

test('saving a remaining draft of a new rule before the refreshed rule appears in rules joins the created rule instead of creating a duplicate', async () => {
  const otherTeam: TeamView = { ...team, id: 91 }
  const about = `rules-${String(otherTeam.id)}`
  const existing: RuleView = { id: 4, ...sameWords }
  const created: RuleView = { id: 5, ...sameWords }
  const saved = textOf(wordsOf(created))
  const edited = textOf({ ...wordsOf(created), name: 'Texts can wait, newer' })
  const asked: { draft: RuleDraft; yes: (id: number) => void }[] = []
  const onSave = (draft: RuleDraft) => new Promise<number>((yes) => { asked.push({ draft, yes }) })

  // A follow-up save is already under way on rule 5's line while `rules` still has not refreshed with ID 5.
  const inFlight = saveInTurn(about, '5', { ...wordsOf(created), id: 5, name: 'Texts can wait, middle', from: wordsOf(created) }, onSave)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(asked).toHaveLength(1)

  expect(noteMadeRule(about, saved, 5)).toBe(true)

  let pressSave: (() => void) | undefined
  function Harness() {
    const tree = Rules({
      team: otherTeam,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules: [existing],
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave,
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({
        drafts: { [NEW]: { from: saved, text: edited } },
        write: () => undefined,
        putAway: () => undefined,
        throwAway: () => undefined,
      }),
      write: () => undefined,
    })
    pressSave = findFormSave(tree)
    return null
  }
  renderToStaticMarkup(<Harness />)
  if (!pressSave) throw new Error('RuleForm.onSave not found.')
  pressSave()
  await new Promise((resolve) => setTimeout(resolve, 0))

  // It must wait on rule 5's line instead of starting a parallel `new` save with id: null.
  expect(asked).toHaveLength(1)
  asked[0]?.yes(5)
  await inFlight
  await new Promise((resolve) => setTimeout(resolve, 0))

  expect(asked).toHaveLength(2)
  expect(asked[1]?.draft).toMatchObject({ id: 5, name: 'Texts can wait, newer', from: { name: 'Texts can wait, middle' } })
  asked[1]?.yes(5)
  await new Promise((resolve) => setTimeout(resolve, 0))

  // Even after the line is idle, saving again before `rules` refreshes still updates ID 5 instead of creating a duplicate.
  const idleTeam: TeamView = { ...team, id: 92 }
  const idleAbout = `rules-${String(idleTeam.id)}`
  const idleAsked: RuleDraft[] = []
  expect(noteMadeRule(idleAbout, saved, 5)).toBe(true)
  let idleSave: (() => void) | undefined
  function IdleHarness() {
    const tree = Rules({
      team: idleTeam,
      known,
      types: ['docs'],
      areas: [],
      tabs: [],
      rules: [existing],
      timesHref: ({ id }) => `#rule-${String(id)}`,
      onSave: (draft) => {
        idleAsked.push(draft)
        return Promise.resolve(5)
      },
      onTurn: () => Promise.resolve(),
      onMove: () => Promise.resolve(),
      tried: null,
      onTry: () => undefined,
      handOns: 3,
      onHandOns: () => Promise.resolve(),
      useDrafts: () => ({
        drafts: { [NEW]: { from: saved, text: edited } },
        write: () => undefined,
        putAway: () => undefined,
        throwAway: () => undefined,
      }),
      write: () => undefined,
    })
    idleSave = findFormSave(tree)
    return null
  }
  renderToStaticMarkup(<IdleHarness />)
  if (!idleSave) throw new Error('RuleForm.onSave not found.')
  idleSave()
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(idleAsked).toHaveLength(1)
  expect(idleAsked[0]).toMatchObject({ id: 5, name: 'Texts can wait, newer', from: { name: 'Texts can wait' } })
})

function splitDrafts(initial: Record<string, Draft>, rule: RuleView) {
  let drafts: Record<string, Draft> = { ...initial }
  let writes = 0
  const write = (_about: string, name: string, text: string | null, shown = '') => {
    writes++
    drafts = text === null
      ? Object.fromEntries(Object.entries(drafts).filter(([key]) => key !== name))
      : { ...drafts, [name]: { from: drafts[name]?.from ?? shown, text } }
  }
  const win = new EventTarget()
  for (let turn = 0; turn < 6; turn++) {
    effects.length = 0
    const before = writes
    renderToStaticMarkup(
      <Rules
        team={{ ...team, id: 93 }}
        known={known}
        types={['docs']}
        areas={[]}
        tabs={[]}
        rules={[rule]}
        timesHref={({ id }) => `#rule-${String(id)}`}
        onSave={() => Promise.resolve(rule.id)}
        onTurn={() => Promise.resolve()}
        onMove={() => Promise.resolve()}
        tried={null}
        onTry={() => undefined}
        handOns={3}
        onHandOns={() => Promise.resolve()}
        useDrafts={() => ({
          drafts,
          write: () => undefined,
          putAway: () => undefined,
          throwAway: (name) => { write('', name, null) },
        })}
        write={write}
      />,
    )
    vi.stubGlobal('window', win)
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
    const cleanups: (() => void)[] = []
    try {
      for (const start of effects.splice(0)) {
        const stop = start()
        if (typeof stop === 'function') cleanups.push(stop)
      }
    } finally {
      for (const stop of cleanups) stop()
      vi.unstubAllGlobals()
    }
    if (writes === before) return { drafts, turns: turn, settled: true }
  }
  return { drafts, turns: 6, settled: false }
}

test('splitting joined drafts never loops on an unparseable tail and never overwrites an existing other draft', () => {
  const rule: RuleView = { id: 2, ...sameWords }
  const from = textOf(wordsOf(rule))
  const first = textOf({ ...wordsOf(rule), name: 'First' })
  const second = textOf({ ...wordsOf(rule), name: 'Second' })
  const third = textOf({ ...wordsOf(rule), name: 'Third' })

  // Unparseable last segment: must settle without duplicating drafts on every render.
  const broken = splitDrafts({ '2': { from, text: `${first}\n\nnot json` } }, rule)
  expect(broken.settled).toBe(true)
  expect(Object.keys(broken.drafts)).toEqual(['2'])

  // Unparseable last segment after two valid ones: splits the first, keeps the second, and settles.
  const twoAndBroken = splitDrafts({ '2': { from, text: `${first}\n\n${second}\n\nnot json` } }, rule)
  expect(twoAndBroken.settled).toBe(true)
  expect(twoAndBroken.drafts['2']?.text).toBe(second)
  expect(Object.values(twoAndBroken.drafts).map((one) => one.text).sort()).toEqual([first, second].sort())

  // Existing `other 2 2` when Object.keys(drafts).length === 2 must not be overwritten.
  const collision = splitDrafts({ 'other 2 2': { from, text: first }, '2': { from, text: `${second}\n\n${third}` } }, rule)
  expect(collision.settled).toBe(true)
  expect(collision.drafts['other 2 2']?.text).toBe(first)
  expect(collision.drafts['2']?.text).toBe(third)
  expect(Object.values(collision.drafts).map((one) => one.text).sort()).toEqual([first, second, third].sort())
})

function collectNodes(node: ReactNode, match: (el: React.ReactElement<Record<string, unknown>>) => boolean, out: React.ReactElement<Record<string, unknown>>[] = []): React.ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(node)) {
    for (const child of node as readonly ReactNode[]) collectNodes(child, match, out)
    return out
  }
  if (!isValidElement<Record<string, unknown>>(node)) return out
  if (match(node)) out.push(node)
  collectNodes(node.props['children'] as ReactNode, match, out)
  collectNodes(node.props['add'] as ReactNode, match, out)
  return out
}

test('the label menu under Then groups labels under their group headings', () => {
  let tree: ReactNode = null
  function Harness() {
    tree = RuleForm({
      isOpen: true,
      draft: { id: null, name: '', only_if: [], then: [], before: null, from: null },
      onChange: () => undefined,
      onClose: () => undefined,
      onCancel: () => undefined,
      returnTo: () => null,
      gone: false,
      said: '',
      rules: [],
      onSave: () => undefined,
      isSaving: false,
      refused: undefined,
      tried: null,
      onTry: () => undefined,
      off: undefined,
      known,
      team,
      types: ['docs'],
      areas: [],
    })
    return null
  }
  renderToStaticMarkup(<Harness />)
  const thenPart = collectNodes(tree, (el) => el.props['name'] === 'Then')[0]
  if (!thenPart) throw new Error('Then part not found.')
  const labelSubMenu = collectNodes(thenPart, (el) => el.props['label'] === 'Label' && el.props['children'] !== undefined)[0]
  if (!labelSubMenu) throw new Error('Label SubMenu not found.')
  const sections = collectNodes(labelSubMenu.props['children'] as ReactNode, (el) => 'onChange' in el.props && ('title' in el.props || 'label' in el.props))
  expect(sections.map((el) => el.props['title'] ?? el.props['label'])).toEqual(['Kind', 'Label'])
})
