import { useState } from 'react'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import { INSTRUCTIONS, lineDraft, type ChatDoes } from './props.ts'
import { settings, useWish } from './wish.ts'

/** What is typed into the free lines of a model. It is a draft until the server has it, and a no
    about it stands at its line. */
export interface Lines {
  textOf: (name: string) => string | undefined
  noTo: (name: string) => string | undefined
  /** It isn't on its way either, so whoever left it has to send it again. `value`: what shows. */
  isUnsent: (name: string, value: string) => boolean
  write: (name: string, text: string) => void
  /** Enter, or leaving the line. `again` sends also what the server said no to already. */
  take: (name: string, value: string, again: boolean) => void
}

interface TunerProps {
  page: ChatPage
  writing: Drafting
  /** Throws a draft away, and offers the way back. */
  drop: (name: string) => void
  saving: Sending | undefined
  onTune: ChatDoes['onTune']
}

/** How one chat is set, for all its windows together: a window can close while a change is still on
    its way. Only what somebody sets here goes out. So nothing that comes late, or a second time,
    changes anything else, such as a switch that costs money. */
export function useTuner({ page, writing, drop, saving, onTune }: TunerProps) {
  const has = { tuning: page.tuning, instructions: page.instructions }
  const of = `${JSON.stringify(page.chat.place)} ${page.chat.model}`
  const { no, want, letGo, open, now } = useWish(
    settings, has, of, saving,
    ({ tuning, instructions }, then) => { onTune(tuning, instructions ?? null, then) },
    ({ tuning, instructions }) => {
      // Whoever has written on meanwhile keeps that.
      if (instructions !== undefined) writing.putAway(INSTRUCTIONS, instructions)
      for (const [name, value] of Object.entries(tuning)) {
        if (typeof value === 'string' && writing.drafts[lineDraft(name)]) writing.putAway(lineDraft(name), value)
      }
    },
  )
  /** Each no to a line, with the text that it was about. It stays there whatever else is set. */
  const [nos, setNos] = useState<Readonly<Record<string, { of: string; text: string; says: string }>>>({})
  const [lastNo, setLastNo] = useState(no)
  if (lastNo !== no) {
    setLastNo(no)
    const about = Object.entries(no?.about.tuning ?? {}).flatMap(([name, text]) =>
      typeof text === 'string' ? [[name, { of, text, says: no?.says ?? '' }] as const] : [])
    if (about.length > 0) setNos({ ...nos, ...Object.fromEntries(about) })
  }
  const change = (tuning: Tuning) => {
    setNos((all) => Object.fromEntries(Object.entries(all).filter(([name]) => !(name in tuning))))
    want({ tuning })
  }
  const lines: Lines = {
    textOf: (name) => writing.drafts[lineDraft(name)]?.text,
    noTo: (name) => {
      const one = nos[name]
      // Only a line has a draft. A no to anything else stands beside all settings.
      return one?.of === of && one.text === writing.drafts[lineDraft(name)]?.text && one.text !== has.tuning[name] ? one.says : undefined
    },
    isUnsent: (name, value) => {
      const text = writing.drafts[lineDraft(name)]?.text
      return text !== undefined && text !== value && lines.noTo(name) === undefined
    },
    write: (name, text) => { writing.write(lineDraft(name), text) },
    take: (name, value, again) => {
      const text = writing.drafts[lineDraft(name)]?.text
      if (text === undefined) return
      if (text === value) {
        // On its way it is a draft until the server has it.
        if (open && name in open.tuning) return
        writing.throwAway(lineDraft(name))
        if (no && name in no.about.tuning) letGo()
      } else if (again || lines.noTo(name) === undefined) change({ [name]: text })
    },
  }
  return {
    tuning: now.tuning,
    instructions: now.instructions,
    /** Why the last change was refused. */
    refused: no?.says,
    /** It was about the instructions, too. */
    isNoToText: no?.about.instructions !== undefined,
    /** The same, unless a line says it. */
    refusedBeside: no && Object.keys(no.about.tuning).some((name) => lines.noTo(name) !== undefined) ? undefined : no?.says,
    /** Why a line was refused that isn't saved yet, whatever was set since. */
    refusedLine: Object.keys(nos).map(lines.noTo).find((one) => one !== undefined),
    /** The server has the instructions as they are here. */
    isTextThere: open?.instructions === undefined,
    lines,
    change,
    /** These settings anew, as `to` has them or as they usually are, without what was typed into
        their lines. */
    begin: (names: readonly string[], to: Tuning) => {
      for (const name of names) if (writing.drafts[lineDraft(name)]) drop(lineDraft(name))
      change(Object.fromEntries(names.map((name) => [name, to[name] ?? null])))
    },
    say: (instructions: string) => { want({ tuning: {}, instructions }) },
  }
}
export type Tuner = ReturnType<typeof useTuner>
