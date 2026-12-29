import { isSame } from './draft.ts'
import type { RuleDraft, RuleWords } from './made-of.ts'

/** What the server has taken, and of which rule. */
interface Taken {
  id: number
  words: RuleWords
}

const wordsOf = ({ name, only_if, then, before }: RuleDraft): RuleWords => ({ name, only_if, then, on: true, before })

/** The last save of each rule that is on its way, by its draft. It belongs to the window and not to
    a page: whoever comes back to the rules can save once more before the first answer is there. */
const underWay = new Map<string, Promise<Taken | undefined>>()

/** Saves a rule after what is on its way of it. Then it goes on from what that one saved: else the
    server would find a change of somebody else, which was the owner's own, or a new rule would be
    made twice. If just these words are there by then, nothing is sent. Gives the number of the
    rule, and breaks as `save` does. */
export async function saveInTurn(about: string, name: string, draft: RuleDraft, save: (draft: RuleDraft) => Promise<number>): Promise<number> {
  const keyOf = (its: string) => `${about} ${its}`
  const words = wordsOf(draft)
  const mineOf = [keyOf(name)]
  const before = underWay.get(keyOf(name))
  const run = async (): Promise<Taken> => {
    const done = await before
    if (!done) return { id: await save(draft), words }
    // A new rule has a number by now, and is gone on with under that.
    mineOf.push(keyOf(String(done.id)))
    underWay.set(keyOf(String(done.id)), quiet)
    if (isSame(done.words, words) && done.words.before === words.before) return done
    return { id: await save({ ...draft, id: done.id, before: done.words.before === words.before ? null : words.before, from: done.words }), words }
  }
  // `run` waits at once, so `quiet` is there before it goes on.
  const mine = run()
  // A no to this one says nothing about the next one. That goes out as it was written.
  const quiet: Promise<Taken | undefined> = mine.catch(() => undefined)
  underWay.set(keyOf(name), quiet)
  try {
    const { id } = await mine
    return id
  } finally {
    for (const one of mineOf) if (underWay.get(one) === quiet) underWay.delete(one)
  }
}
