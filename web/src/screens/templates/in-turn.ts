import { inTurn } from '../team/in-turn.ts'
import type { TemplateView } from './made-of.ts'

/** What a line of saves on one template has saved so far. */
interface Taken {
  /** What the server has now. */
  now: TemplateView
  /** Every confirmed state this line has begun from or saved, to tell our own earlier saves from
      somebody else's. */
  states: readonly TemplateView[]
}

type Change = (template: TemplateView) => TemplateView
const same = (a: TemplateView, b: TemplateView) => JSON.stringify(a) === JSON.stringify(b)

/** Saves a change of a template after whatever is already on its way for it. The next one goes on
    from what the earlier one saved, so two changes don't race or write over each other, while a
    change made by somebody else before the line began still clashes with the server.

    Says what it was changed from. That can be another one than whoever changed it saw: an earlier
    change was drawn already, and then the server refused it. */
export async function saveTemplateInTurn(
  key: string,
  given: TemplateView,
  change: Change,
  seen: Change,
  save: (template: TemplateView, seen: TemplateView) => Promise<unknown>,
): Promise<TemplateView> {
  let from = given
  await inTurn<Taken>(key, async (done) => {
    const base = done ? done.now : given
    from = base
    const next = change(base)
    const was = done && done.states.some((one) => same(seen(one), one)) ? done.now : seen(base)
    if (done && same(next, done.now) && same(was, done.now)) return done
    await save(next, was)
    return { now: next, states: done ? [...done.states, next] : [was, next] }
  })
  return from
}
