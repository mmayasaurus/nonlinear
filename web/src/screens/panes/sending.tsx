import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Words } from '../../parts/long-words.tsx'

/** What is on its way, or didn't get there, by the key of what it belongs to. */
interface OnItsWay {
  isSending: boolean
  problem?: string
}

const still: OnItsWay = { isSending: false }

/** Sends something, and remembers for each thing on the screen whether it is on its way or why
    it didn't get there. `then` comes only after the server has taken it. So what somebody has
    written is put away there, and never before.

    What is on its way isn't sent twice. With `again` it is: for a setting, where the last choice
    counts. */
export function useSending() {
  const [all, setAll] = useState<Readonly<Record<string, OnItsWay>>>({})
  /** The number of the last one for each key that is on its way. */
  const under = useRef(new Map<string, number>())
  const last = useRef(0)
  const set = (key: string, now: OnItsWay) => {
    setAll((before) => ({ ...before, [key]: now }))
  }
  const send = (key: string, what: () => Promise<void>, then?: () => void, again = false) => {
    if (under.current.has(key) && !again) return
    const number = ++last.current
    under.current.set(key, number)
    set(key, { isSending: true })
    const end = (now: OnItsWay) => {
      if (under.current.get(key) !== number) return
      under.current.delete(key)
      set(key, now)
    }
    // In a `then`, so that whatever goes wrong at once is said as well.
    Promise.resolve()
      .then(what)
      .then(
        () => {
          end(still)
          then?.()
        },
        (wrong: unknown) => {
          end({ isSending: false, problem: wrong instanceof Error && wrong.message ? wrong.message : 'This couldn’t be sent.' })
        },
      )
  }
  return { send, stateOf: (key: string): OnItsWay => all[key] ?? still }
}

/** Why something didn't get there. */
export function Problem({ children, kept = false }: { children: string | undefined; kept?: boolean }) {
  if (children === undefined) return null
  return (
    <p className="problem" role="alert">
      <Icon name="blocked" size={16} />
      <span>
        <Words>{children}</Words>
        {kept && ' Your text is still here.'}
      </span>
    </p>
  )
}

/** Texts that aren't sent yet. They belong to the window and not to a screen, so that they are
    still there after somebody has looked at something else, and after a new start. */
export interface Drafts {
  drafts: Readonly<Record<string, string>>
  /** Each time that something is typed. `null` puts the draft away: it was sent, or somebody
      said so. */
  onDraft: (key: string, text: string | null) => void
}
