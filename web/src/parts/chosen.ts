import { useEffectEvent, useLayoutEffect, useMemo, useState } from 'react'
import { restKeys } from './hanging.ts'
import type { ShownLines } from './lines.ts'

interface ChosenProps {
  /** All lists, and only what can be seen in them: nothing that is folded or filtered away.
      The same as `useLines` gets. */
  shown: readonly ShownLines[]
  /** Whether whoever sits here took this line away, and not an agent. */
  isOwn: (key: string) => boolean
}

/** For a screen where several lines can be chosen, and a bar changes them all: which ones are
    chosen. What can't be seen isn't chosen, so a line that is folded or filtered away is let go.

    While something is chosen, a key is for that. With nothing chosen it is for the line that
    has the focus. So when the last chosen ones go by themselves, the next key would change
    another issue than the one that was meant a moment ago. The keys rest then, unless they
    were taken away here. If only some of them go, a key is still for the others. */
export function useChosen({ shown, isOwn }: ChosenProps) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  /** The last ones, when they went without anybody letting go of them. */
  const [gone, setGone] = useState<readonly string[]>([])
  const seen = useMemo(() => new Set(shown.flatMap(({ keys }) => keys)), [shown])
  const left = [...chosen].filter((key) => seen.has(key))
  if (left.length < chosen.size) {
    setChosen(new Set(left))
    if (left.length === 0) setGone([...chosen])
  }
  const rest = useEffectEvent(() => {
    if (gone.length > 0 && !gone.every(isOwn)) restKeys()
  })
  // Before a key can be pressed.
  useLayoutEffect(() => {
    rest()
  }, [gone])
  return {
    chosen,
    /** Somebody chose these, or let go of some. Only what can be seen counts. The set stays
        the one that came if nothing is left out: a list of React Aria remembers in it where
        Shift began. */
    choose: (keys: ReadonlySet<string>) => {
      const kept = [...keys].filter((key) => seen.has(key))
      setChosen(kept.length === keys.size ? keys : new Set(kept))
    },
  }
}
