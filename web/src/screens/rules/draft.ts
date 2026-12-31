import { defaults, type RuleDraft, type RuleView, type RuleWords } from './made-of.ts'

// A rule while somebody makes or changes it. It is a draft of the store like any other, and a draft
// is a text, so all of it is written as one. Then the store's rules hold for it as well: it stays
// when the page is left, it knows what it began from, and a yes takes away only what was sent.

/** The name of the draft of a new rule. That of another one is its number. */
export const NEW = 'new'

/** With the same order of its parts each time: the store compares it as a text. */
export const textOf = ({ options, name, only_if, then, on, before }: RuleWords): string => JSON.stringify({ options, name, only_if, then, on, before })
export const wordsOf = ({ options, name, only_if, then, on }: RuleView): RuleWords => ({ options, name, only_if, then, on, before: null })
/** What is written of a draft. Whoever saves a rule turns it on. */
export const textOfDraft = ({ options, name, only_if, then, before }: RuleDraft): string => textOf({ options, name, only_if, then, on: true, before })

function readOne(text: string): RuleWords | undefined {
  try {
    const one = JSON.parse(text) as Partial<RuleWords> | null
    if (!one || typeof one.name !== 'string' || !Array.isArray(one.only_if) || !Array.isArray(one.then)) return undefined
    return { options: one.options, name: one.name, only_if: one.only_if, then: one.then, on: one.on !== false, before: typeof one.before === 'number' ? one.before : null }
  } catch {
    return undefined
  }
}

/** Between the texts of two windows the store puts an empty line. No text of a rule has one. */
const BETWEEN = '\n\n'
/** What a draft says. If two windows wrote at once it is the last valid one, and `others` are the
    rest, so that none of it goes without a word. */
export function read(text: string): { words: RuleWords | undefined; others: string[] } {
  const all = text.split(BETWEEN).flatMap((one) => {
    const words = readOne(one)
    return words ? [{ text: one, words }] : []
  })
  const last = all.at(-1)
  return { words: last?.words, others: all.slice(0, -1).map((one) => one.text) }
}

/** As it goes out and as the server keeps it: no spaces at the ends, and no condition that asks
    nothing. */
export const cleaned = <T extends Pick<RuleWords, 'name' | 'only_if'>>(one: T): T => ({ ...one, name: one.name.trim(), only_if: one.only_if.filter(({ any }) => any.length > 0) })

/** Whether two of them ask and do the same. */
function content(words: RuleWords) {
  const { when, minute, hour } = words.options ?? defaults
  return textOf({ ...cleaned(words), options: { when, minute, hour, why: null, stopped_at: null }, on: true, before: null })
}

export const isSame = (a: RuleWords, b: RuleWords) => content(a) === content(b)

/** The draft as the dialog shows it. `from`: what stood there when it was begun, and nothing for a
    new rule. */
export function draftOf(key: string, { words, from }: { words: RuleWords; from: RuleWords | undefined }): RuleDraft {
  const { options, name, only_if, then, before } = words
  // Its place was saved with what it goes on from.
  return { options, id: key === NEW ? null : Number(key), name, only_if, then, before: from && from.before === before ? null : before, from: from ? cleaned(from) : null }
}
