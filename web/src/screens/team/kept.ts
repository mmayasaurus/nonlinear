import { useState } from 'react'
import type { Draft } from '../../parts/drafts.ts'
import { useThrowAway, type Throwing } from '../../parts/thrown-away.ts'

// What every page one step behind "General" needs for what is begun there and not saved. All of it
// is a draft of the store, what is chosen too, written as a text. A draft knows what stood there
// when the first letter came (its `from`), so nothing is written over that came meanwhile. A yes
// takes away only the words that it was about (`putAway`). And if the thing itself goes, its words
// stay in sight, and it is said.

/** What was begun on such a page, by a name of its own. */
export interface Begun extends Pick<Throwing, 'placeAgain'> {
  heading?: string | undefined
  drafts: Readonly<Record<string, Draft>>
  /** Puts one back as it was, for the Undo. */
  write: (key: string, text: string, from: string) => void
  throwAway: (key: string) => void
  /** Where it was written, if that isn't there any more. Nothing for one whose place is there. */
  gone: (key: string) => string | null
}

/** The same for the page to draw, with the one way to throw something away. */
export interface Kept extends Begun {
  drop: (key: string) => void
}

export function useKept(begun: Begun): Kept {
  const drop = useThrowAway(begun)
  return { ...begun, drop }
}

/** What VoiceOver hears on such a page. `open` is what is open there, as it is now. If somebody
    else takes that away, it is said, and nothing else opens in its place by itself. `isOurs`: it
    was taken away here. */
export function useSaid(open: { id: number; name: string } | undefined, what: string, isOurs: (id: number) => boolean = () => false) {
  const [said, setSaid] = useState('')
  const [was, setWas] = useState(open)
  if (was?.id !== open?.id || was?.name !== open?.name) {
    setWas(open)
    if (was && !open && !isOurs(was.id)) setSaid(`${what}“${was.name}” is no longer available.`)
  }
  return { said, setSaid }
}
