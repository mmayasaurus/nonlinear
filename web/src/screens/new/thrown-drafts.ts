import { useRef } from 'react'
import { toast } from '../../parts/toast.tsx'

interface Throwing {
  /** They go at once, and not to the trash. */
  onThrowAway: (id: string) => void
  /** For as long as the word about it shows. */
  onPutBack: (id: string) => void
  /** The word about these is gone, and they weren't put back. */
  onForget: (ids: string[]) => void
}

/** A draft that goes, by its `id`, and what it is called in the message. */
interface Goes {
  id: string
  name: string
}

/** Throws a draft away. There is one message for all of them, with one way back. Several would
    push each other out, and a draft is nowhere else once its message is gone. */
export function useThrownDrafts({ onThrowAway, onPutBack, onForget }: Throwing): (one: Goes) => void {
  /** What the message is about, while it shows. */
  const thrown = useRef<{ gone: readonly Goes[]; close?: () => void }>({ gone: [] })
  return (one) => {
    onThrowAway(one.id)
    const { gone: before, close } = thrown.current
    const gone = [...before, one]
    const mine: typeof thrown.current = { gone }
    // Before the old message goes, which would begin anew otherwise.
    thrown.current = mine
    close?.()
    let isBack = false
    mine.close = toast({
      text: gone.length === 1 ? 'The draft is thrown away' : `${String(gone.length)} drafts are thrown away`,
      note: gone.map(({ name }) => name).join(', '),
      icon: 'trash',
      action: {
        name: gone.length === 1 ? 'Put it back' : 'Put them back',
        icon: 'undo',
        onPress: () => {
          isBack = true
          for (const { id } of gone) onPutBack(id)
        },
      },
      onlyWayBack: true,
      onGone: () => {
        if (thrown.current !== mine) return
        thrown.current = { gone: [] }
        // A message goes first, and only then does what its button is for.
        queueMicrotask(() => {
          if (!isBack) onForget(gone.map(({ id }) => id))
        })
      },
    })
  }
}
