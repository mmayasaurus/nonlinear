import { useLayoutEffect, useState } from 'react'
import { BothValues } from '../../parts/both-values.tsx'
import { toast } from '../../parts/toast.tsx'
import { useNotNow, useStore, useUnsaved } from '../../store/hooks.tsx'
import { ownerName } from '../../store/ops.ts'
import type { Unsaved } from '../../store/store.ts'
import { words } from '../../store/words.ts'
import { ABOUT, isIt, NAME } from './owners-name.ts'

const isAsked = (one: Unsaved) => isIt(one) && one.state === 'changed'

/** The owner's name was changed elsewhere while it was written in this window. Both are shown, and
    neither is written over unseen. It is there once, beside all screens: whoever has left the
    field by the time of the answer is asked too. */
export function NameChanged() {
  const store = useStore()
  const off = useNotNow()
  useLayoutEffect(() => store.showsItself(isAsked), [store])
  const one = useUnsaved().find(isAsked)
  // It says the same while it closes.
  const [last, setLast] = useState(one)
  if (one && one !== last) setLast(one)
  const shown = one ?? last
  const now = shown?.both?.now ?? null
  const mine = (shown && ownerName(shown.op)) ?? ''
  return (
    <BothValues
      title="Your name is another one by now"
      sub="It was changed after you began to write."
      isOpen={one !== undefined}
      // What was written stays a draft, and the next Enter asks again.
      onClose={() => {
        one?.drop()
      }}
      answers={[
        {
          press: typeof now === 'string' ? words.keep(now) : 'Keep it without a name',
          note: words.itIsThere,
          onPress: () => {
            one?.drop()
            const text = store.drafts(ABOUT).drafts[NAME]?.text
            if (text === undefined) return
            store.write(ABOUT, NAME, null)
            if (text.trim() !== mine) {
              // Somebody has written on since that was sent, and nobody asked about those words.
              // They go on from the name that stays.
              store.write(ABOUT, NAME, text, typeof now === 'string' ? now : '')
              return
            }
            toast({
              text: words.putAway,
              note: words.itWas('Your name'),
              stays: true,
              action: {
                name: words.undo,
                icon: 'undo',
                onPress: () => {
                  // Two names can't share the field. Keep the earlier one in sight instead.
                  const newer = store.drafts(ABOUT).drafts[NAME]
                  if (newer) {
                    if (newer.text !== text) toast({ text: words.newerName, note: text, stays: true })
                    return
                  }
                  store.write(ABOUT, NAME, text, store.basics()?.owner_name ?? '')
                },
              },
            })
          },
          off,
        },
        { press: words.changeTo(mine), note: words.youWanted, onPress: () => one?.answer('mine', now), off },
      ]}
    />
  )
}
