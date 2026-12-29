import { useLayoutEffect, useRef } from 'react'

/** For a small window that closes once the server has what was written in it. The answer can take
    longer than closing it and opening it again, and then the yes must not close the next one,
    in which somebody is in the middle of a word.

    `says`: everything that is written in it now. What this gives back belongs to one press: it
    says whether this very window is still there, and whether nobody has written on in it. Ask it
    before anything is put away, because that draws the window anew. */
export function useStillSays(says: string): () => boolean {
  const now = useRef<string>(undefined)
  useLayoutEffect(() => {
    now.current = says
    return () => {
      now.current = undefined
    }
  })
  return () => now.current === says
}
