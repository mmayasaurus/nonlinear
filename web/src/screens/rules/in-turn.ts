import type { Draft } from '../../parts/drafts.ts'
import { inTurn } from '../team/in-turn.ts'
import { isSame } from './draft.ts'
import type { RuleDraft, RuleView, RuleWords } from './made-of.ts'

/** What the server has taken, and of which rule. */
interface Taken {
  id: number
  words: RuleWords
}

const wordsOf = ({ options, name, only_if, then, before }: RuleDraft): RuleWords => ({ options: options && { ...options, why: null, stopped_at: null }, name, only_if, then, on: true, before })

/** Saves a rule after what is on its way of it. Then it goes on from what that one saved: else the
    server would find a change of somebody else, which was the owner's own, or a new rule would be
    made twice. If just these words are there by then, nothing is sent. Gives the number of the
    rule, and breaks as `save` does. */
export async function saveInTurn(about: string, name: string, draft: RuleDraft, save: (draft: RuleDraft) => Promise<number>): Promise<number> {
  const keyOf = (its: string) => `${about} ${its}`
  const words = wordsOf(draft)
  const { id } = await inTurn<Taken>(keyOf(name), async (done, moveTo) => {
    if (!done) {
      const saved = await save(draft)
      // A new rule has a number by now, and is gone on with under that.
      moveTo(keyOf(String(saved)))
      return { id: saved, words }
    }
    moveTo(keyOf(String(done.id)))
    if (isSame(done.words, words) && done.words.before === words.before) return done
    const saved = await save({ ...draft, id: done.id, before: done.words.before === words.before ? null : words.before, from: done.words })
    return { id: saved, words }
  })
  return id
}

/** What a line of hand-on saves has confirmed so far. */
interface TakenHandOns {
  /** What the server has now. */
  now: number
  /** Every confirmed count this line has begun from or saved, to tell our own earlier saves from
      somebody else's. */
  states: readonly number[]
}

/** Saves the hand-on count after whatever is already on its way for this team. Each save begins
    from the last confirmed count in the line, while a `from` outside the line still clashes with
    the server. */
export async function saveHandOnsInTurn(
  key: string,
  count: number,
  from: number,
  save: (count: number, from: number) => Promise<unknown>,
): Promise<void> {
  await inTurn<TakenHandOns>(key, async (done) => {
    const was = done && done.states.includes(from) ? done.now : from
    if (done && count === done.now && was === done.now) return done
    await save(count, was)
    return { now: count, states: done ? [...done.states, count] : [was, count] }
  })
}

/** Which rule a team's `new` draft became when its save succeeded. Belongs to the window so it
    survives leaving and returning to the Rules page, and never guesses a rule by matching words. */
const made = new Map<string, { id: number; from: string; moved: boolean }>()

/** Notes the rule ID returned by saving a `new` draft. Returns `false` if that rule's remaining
    draft was already moved off `new` (so a follow-up save won't touch a brand-new draft in `new`). */
export function noteMadeRule(about: string, from: string, id: number): boolean {
  const before = made.get(about)
  if (before && before.id === id && before.moved) return false
  made.set(about, { id, from, moved: false })
  return true
}

/** Marks that the remaining `new` draft was moved onto its rule's own draft key. */
export function markMadeMoved(about: string, from: string): void {
  const one = made.get(about)
  if (one && one.from === from) one.moved = true
}

/** The number of the rule that a remaining draft of `new` became, even before `rules` has
    refreshed to include it. */
export function madeIdOf(about: string, fresh: Draft | undefined): number | undefined {
  if (!fresh || fresh.from === '') return undefined
  const one = made.get(about)
  if (!one || one.moved || one.from !== fresh.from) return undefined
  return one.id
}

/** The number of the rule that a remaining draft of `new` belongs to, once that rule is present
    and has no draft of its own yet. */
export function madeRuleId(
  about: string,
  fresh: Draft | undefined,
  rules: readonly Pick<RuleView, 'id'>[],
  drafts: Readonly<Record<string, Draft>>,
): number | undefined {
  const id = madeIdOf(about, fresh)
  if (id === undefined || drafts[String(id)] !== undefined) return undefined
  return rules.some((one) => one.id === id) ? id : undefined
}
