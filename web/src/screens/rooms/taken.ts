import { useState } from 'react'
import { useSentIt } from '../../parts/hanging.ts'
import type { Sending } from '../../parts/drafts.ts'

/** For a button that sends one thing and goes away once the page shows it, as `Question` does it:
    between the server's yes and that moment nothing can be pressed a second time. And whoever
    pressed isn't in the middle of a word when the button goes. */
export function useSentOnce({ isSaving }: Pick<Sending, 'isSaving'>) {
  const { sent, taken, isOwn } = useSentIt(isSaving)
  const [isTaken, setTaken] = useState(false)
  return {
    /** For `isPending` of the button: it takes no press then. */
    isBusy: isSaving || isTaken,
    isOwn,
    /** `go` gets the `then` of what it sends. */
    send: (go: (then: () => void) => void) => {
      sent()
      go(() => {
        taken()
        setTaken(true)
      })
    },
  }
}
