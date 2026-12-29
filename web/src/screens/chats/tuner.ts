import type { Drafting, Sending } from '../../parts/drafts.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MoreOfModel } from './not-in-wire.ts'
import { INSTRUCTIONS, lineDraft, type ChatDoes } from './props.ts'
import { settings, useWish } from './wish.ts'
import { besidesMoney, onlyMoney } from './words.ts'

/** What is typed into the free lines of a model. It is a draft until the server has it, and a no
    about it stands at its line. */
export interface Lines {
  textOf: (name: string) => string | undefined
  noTo: (name: string) => string | undefined
  write: (name: string, text: string) => void
  /** Enter, or leaving the line. `again` sends also what the server said no to already. */
  take: (name: string, value: string, again: boolean) => void
}

/** How one chat is set, for all its windows together: a window can close while a change is still on
    its way. What costs real money is always as the server has it. */
export function useTuner(page: ChatPage, more: MoreOfModel | undefined, writing: Drafting, saving: Sending | undefined, onTune: ChatDoes['onTune']) {
  const money = onlyMoney(page.tuning, more)
  const has = { tuning: besidesMoney(page.tuning, more), instructions: page.instructions }
  const of = `${JSON.stringify(page.chat.place)} ${page.chat.model}`
  const { no, want, letGo, isSettled, now } = useWish(settings, has, of, saving, (set, then) => {
    onTune({ ...set.tuning, ...money }, set.instructions, () => {
      // Whoever has written on meanwhile keeps that.
      writing.putAway(INSTRUCTIONS, set.instructions)
      for (const [name, value] of Object.entries(set.tuning)) {
        if (typeof value === 'string' && writing.drafts[lineDraft(name)]) writing.putAway(lineDraft(name), value)
      }
      then()
    })
  })
  const change = (some: Tuning) => { want(({ tuning, instructions }) => ({ instructions, tuning: { ...tuning, ...besidesMoney(some, more) } })) }
  const lines: Lines = {
    textOf: (name) => writing.drafts[lineDraft(name)]?.text,
    noTo: (name) => (no && typeof no.about.tuning[name] === 'string' && no.about.tuning[name] !== has.tuning[name] ? no.says : undefined),
    write: (name, text) => { writing.write(lineDraft(name), text) },
    take: (name, value, again) => {
      const text = writing.drafts[lineDraft(name)]?.text
      if (text === undefined) return
      if (text === value) {
        if (!isSettled) return
        writing.throwAway(lineDraft(name))
        if (no?.about.tuning[name] !== undefined) letGo()
      } else if (again || no?.about.tuning[name] !== text) change({ [name]: text })
    },
  }
  return {
    tuning: { ...now.tuning, ...money },
    instructions: now.instructions,
    /** Why the last change was refused. */
    refused: no?.says,
    /** It was about the instructions, too. */
    isNoToText: no !== null && no.about.instructions !== has.instructions,
    /** The same, unless a line says it. */
    refusedBeside: no && Object.keys(no.about.tuning).some((name) => lines.noTo(name) !== undefined) ? undefined : no?.says,
    isSettled,
    lines,
    change,
    /** All of it anew, without what was typed into the lines. */
    begin: (tuning: Tuning) => {
      for (const name of Object.keys(writing.drafts)) if (name.startsWith(lineDraft(''))) writing.throwAway(name)
      want(({ instructions }) => ({ instructions, tuning: besidesMoney(tuning, more) }))
    },
    say: (instructions: string) => { want(({ tuning }) => ({ tuning, instructions })) },
  }
}
export type Tuner = ReturnType<typeof useTuner>
