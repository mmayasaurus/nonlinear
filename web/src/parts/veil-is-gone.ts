import { useEffect, useState } from 'react'

/** A small window holds the focus until it has left the page, and gives it back a picture later.
    What opens before that would lose it again at once, and wouldn't know where it came from.
    `staying`: so many stay, such as the dialog that the guide is read beside.
    A new turn waits again when a command opens something already on the page. Null waits for no command. */
export function useVeilIsGone(staying = 0, turn: number | null = 0): boolean {
  const [goneFor, setGoneFor] = useState<number>()
  const isGone = goneFor === turn
  useEffect(() => {
    if (isGone || turn === null) return
    let left = 3
    let frame = requestAnimationFrame(function look() {
      if (document.querySelectorAll('.veil').length <= staying) left -= 1
      if (left === 0 || (left < 3 && document.activeElement !== document.body)) setGoneFor(turn)
      else frame = requestAnimationFrame(look)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [isGone, staying, turn])
  return isGone
}
