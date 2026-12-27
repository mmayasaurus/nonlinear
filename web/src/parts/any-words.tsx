import { Children, type ReactNode } from 'react'
import { Words } from './long-words.tsx'

interface AnyWordsProps {
  children: ReactNode
  /** The part is a flex box or a grid. Then a text is one piece of it, in every browser. */
  inRow?: boolean
}

/** What a part is given to show. If it is only text, somebody may have written it, so it goes
    into `Words`. Anything else stays as it is: whoever made that has seen to its texts. */
export function AnyWords({ children, inRow = false }: AnyWordsProps) {
  // JSX hands over `{n} of {m}` in pieces.
  const pieces = Children.toArray(children)
  if (pieces.length === 0 || !pieces.every((one) => typeof one === 'string' || typeof one === 'number')) return children
  const words = <Words>{pieces.join('')}</Words>
  return inRow ? <span>{words}</span> : words
}
