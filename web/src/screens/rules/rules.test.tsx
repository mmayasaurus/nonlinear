import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { known } from '../../gallery/made-up.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { NEW, textOf, wordsOf } from './draft.ts'
import { madeRuleId, markMadeMoved, noteMadeRule } from './in-turn.ts'
import type { RuleView } from './made-of.ts'
import { Rules, type RulesProps } from './rules.tsx'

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
  expect(rowOf(withoutId, 4)).not.toContain('You were changing this.')
  expect(rowOf(withoutId, 5)).not.toContain('You were changing this.')

  // Once save returns ID 5, the draft goes to rule 5 even when rule 4 has identical words and comes last.
  expect(noteMadeRule(`rules-${String(team.id)}`, saved, 5)).toBe(true)
  const withId = draw([created, existing], saved, edited)
  expect(rowOf(withId, 5)).toContain('You were changing this.')
  expect(rowOf(withId, 4)).not.toContain('You were changing this.')

  // Even if rule 5 was renamed meanwhile, the draft still matches rule 5 by ID, not rule 4 by words.
  const renamed = draw([{ ...created, name: 'Renamed by another' }, existing], saved, edited)
  expect(rowOf(renamed, 5)).toContain('You were changing this.')
  expect(rowOf(renamed, 4)).not.toContain('You were changing this.')

  // While rule 5 is not yet in the list, rule 4 still does not receive the draft.
  expect(madeRuleId(`rules-${String(team.id)}`, { from: saved, text: edited }, [existing], { [NEW]: { from: saved, text: edited } })).toBeUndefined()

  // Once moved off `new`, a follow-up save for ID 5 does not touch a brand-new draft in `new`.
  markMadeMoved(`rules-${String(team.id)}`, saved)
  expect(noteMadeRule(`rules-${String(team.id)}`, edited, 5)).toBe(false)
})
