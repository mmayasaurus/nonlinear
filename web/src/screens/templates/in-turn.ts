import { inTurn } from '../team/in-turn.ts'
import type { DefaultFor, TemplateView } from './made-of.ts'

/** What a line of saves on one template has saved so far. */
interface Taken {
  /** What the server has now. */
  now: TemplateView
  /** Every confirmed state this line has begun from or saved, to tell our own earlier saves from
      somebody else's. */
  states: readonly TemplateView[]
  /** The defaults that this line has replaced: for whom each was one, and what is left of it. */
  replaced: ReadonlyMap<number, { was: readonly DefaultFor[]; left: DefaultFor }>
}

type Change = (template: TemplateView) => TemplateView
const same = (a: TemplateView, b: TemplateView) => JSON.stringify(a) === JSON.stringify(b)

/** Whether two templates would be the default for the same people. */
export const overlaps = (one: DefaultFor, other: DefaultFor) => one !== 'nobody' && other !== 'nobody' && (one === 'both' || other === 'both' || one === other)

/** Whose default a template stays when another one becomes it for `takes`. */
const leaves = (was: DefaultFor, takes: DefaultFor): DefaultFor => was !== 'both' || takes === 'both' ? 'nobody' : takes === 'owner' ? 'agents' : 'owner'

/** Saves a change of a template after whatever is already on its way for it. The next one goes on
    from what the earlier one saved, so two changes don't race or write over each other, while a
    change made by somebody else before the line began still clashes with the server.

    `old`: the other defaults that this change replaces, as the owner saw them. An earlier change
    of this line can have replaced some of them already.

    Says what it was changed from. That can be another one than whoever changed it saw: an earlier
    change was drawn already, and then the server refused it. */
export async function saveTemplateInTurn(
  key: string,
  given: TemplateView,
  change: Change,
  seen: Change,
  save: (template: TemplateView, seen: TemplateView, old: readonly TemplateView[]) => Promise<unknown>,
  old: readonly TemplateView[] = [],
): Promise<TemplateView> {
  let from = given
  await inTurn<Taken>(key, async (done) => {
    const base = done ? done.now : given
    from = base
    const next = change(base)
    const was = done?.states.some((one) => same(seen(one), one)) ? done.now : seen(base)
    if (done && same(next, done.now) && same(was, done.now)) return done
    const replaced = new Map(done?.replaced)
    const still = old.flatMap((one) => {
      const before = replaced.get(one.id)
      const now = before?.was.includes(one.default_for) ? before.left : one.default_for
      if (!overlaps(now, next.default_for)) return []
      replaced.set(one.id, { was: [...before?.was ?? [], now], left: leaves(now, next.default_for) })
      return [{ ...one, default_for: now }]
    })
    await save(next, was, still)
    return { now: next, states: done ? [...done.states, next] : [was, next], replaced }
  })
  return from
}
