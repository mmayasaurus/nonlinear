import { useState } from 'react'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MoreOfModel } from './not-in-wire.ts'
import { INSTRUCTIONS, lineDraft, type ChatDoes } from './props.ts'
import { settings, useWish } from './wish.ts'
import { besidesMoney, onlyMoney, plainSetting } from './words.ts'

/** What is typed into the free lines of a model. It is a draft until the server has it, and a no
    about it stands at its line. */
export interface Lines {
  textOf: (name: string) => string | undefined
  noTo: (name: string) => string | undefined
  /** It isn't on its way either, so whoever left it has to send it again. */
  isUnsent: (name: string) => boolean
  write: (name: string, text: string) => void
  /** Enter, or leaving the line. `again` sends also what the server said no to already. */
  take: (name: string, value: string, again: boolean) => void
}

interface TunerProps {
  page: ChatPage
  model: ModelView | undefined
  more: MoreOfModel | undefined
  writing: Drafting
  /** Throws a draft away, and offers the way back. */
  drop: (name: string) => void
  saving: Sending | undefined
  onTune: ChatDoes['onTune']
}

/** How one chat is set, for all its windows together: a window can close while a change is still on
    its way. What costs real money is always as the server has it, and never goes out from here:
    a change that comes late, or a second time, would undo a newer yes or no about it. A switch of
    which nobody says what it costs changes only by itself, too. But the server may not know it
    either, and would turn it off without it. So it goes along, as it is at that moment. */
export function useTuner({ page, model, more, writing, drop, saving, onTune }: TunerProps) {
  const money = onlyMoney(page.tuning, model, more)
  const free = (tuning: Tuning) => besidesMoney(tuning, model, more)
  const has = { tuning: free(page.tuning), instructions: page.instructions }
  const of = `${JSON.stringify(page.chat.place)} ${page.chat.model}`
  const { no, want, letGo, isSettled, now } = useWish(settings, has, of, saving, (set, then) => {
    const unsure = Object.fromEntries(Object.entries(money).filter(([name]) => !more?.money?.includes(name)))
    // What costs money can be known only since it was set.
    onTune({ ...free(set.tuning), ...unsure }, set.instructions, () => {
      // Whoever has written on meanwhile keeps that.
      writing.putAway(INSTRUCTIONS, set.instructions)
      for (const [name, value] of Object.entries(set.tuning)) {
        if (typeof value === 'string' && writing.drafts[lineDraft(name)]) writing.putAway(lineDraft(name), value)
      }
      then()
    })
  })
  /** Each no to a line, with the text that it was about. It stays there whatever else is set. */
  const [nos, setNos] = useState<Readonly<Record<string, { of: string; text: string; says: string }>>>({})
  const [lastNo, setLastNo] = useState(no)
  if (lastNo !== no) {
    setLastNo(no)
    const about = Object.entries(no?.about.tuning ?? {}).flatMap(([name, text]) =>
      typeof text === 'string' && text !== has.tuning[name] ? [[name, { of, text, says: no?.says ?? '' }] as const] : [])
    if (about.length > 0) setNos({ ...nos, ...Object.fromEntries(about) })
  }
  const change = (some: Tuning) => {
    setNos((now) => Object.fromEntries(Object.entries(now).filter(([name]) => !(name in some))))
    want(({ tuning, instructions }) => ({ instructions, tuning: { ...tuning, ...free(some) } }))
  }
  const lines: Lines = {
    textOf: (name) => writing.drafts[lineDraft(name)]?.text,
    noTo: (name) => {
      const one = nos[name]
      // Only a line has a draft. A no to anything else stands beside all settings.
      return one?.of === of && one.text === writing.drafts[lineDraft(name)]?.text && one.text !== has.tuning[name] ? one.says : undefined
    },
    isUnsent: (name) => {
      const text = writing.drafts[lineDraft(name)]?.text
      return text !== undefined && text !== now.tuning[name] && lines.noTo(name) === undefined
    },
    write: (name, text) => { writing.write(lineDraft(name), text) },
    take: (name, value, again) => {
      const text = writing.drafts[lineDraft(name)]?.text
      if (text === undefined) return
      if (text === value) {
        if (!isSettled) return
        writing.throwAway(lineDraft(name))
        if (no?.about.tuning[name] !== undefined) letGo()
      } else if (again || lines.noTo(name) === undefined) change({ [name]: text })
    },
  }
  return {
    tuning: { ...free(now.tuning), ...money },
    instructions: now.instructions,
    /** Why the last change was refused. */
    refused: no?.says,
    /** It was about the instructions, too. */
    isNoToText: no !== null && no.about.instructions !== has.instructions,
    /** The same, unless a line says it. */
    refusedBeside: no && Object.keys(no.about.tuning).some((name) => lines.noTo(name) !== undefined) ? undefined : no?.says,
    /** Why a line was refused that isn't saved yet, whatever was set since. */
    refusedLine: Object.keys(nos).map(lines.noTo).find((one) => one !== undefined),
    isSettled,
    lines,
    change,
    /** All of it anew, without what was typed into the lines of this model. */
    begin: (tuning: Tuning) => {
      for (const { name } of (model?.can ?? []).map(plainSetting)) if (writing.drafts[lineDraft(name)]) drop(lineDraft(name))
      want(({ instructions }) => ({ instructions, tuning: free(tuning) }))
    },
    say: (instructions: string) => { want(({ tuning }) => ({ tuning, instructions })) },
  }
}
export type Tuner = ReturnType<typeof useTuner>
