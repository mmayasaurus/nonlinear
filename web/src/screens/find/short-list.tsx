import { useRef, useState, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { inNumbers } from '../../parts/number.ts'
import './short-list.css'

const FIRST = 5

/** Small lists inside Finding and Preview. Keep the controls outside the scroller. */
export function ShortList<T>({ items, children }: { items: readonly T[]; children: (item: T) => ReactNode }) {
  const [limit, show] = useState(FIRST)
  const button = useRef<HTMLButtonElement>(null)
  const fewer = useGoesAway<HTMLButtonElement>(() => button.current)
  const rest = items.length - limit
  return (
    <>
      <div className="finding-lines">{items.slice(0, limit).map(children)}</div>
      {items.length > FIRST && rest > 100 && <span>{inNumbers(limit)} of {inNumbers(items.length)}</span>}
      {items.length > FIRST && (
        <Button ref={button} look="text" onPress={() => { show(rest > 0 ? limit + 100 : FIRST) }}>
          {rest > 0 ? `Show ${inNumbers(Math.min(100, rest))} more` : 'Show fewer'}
        </Button>
      )}
      {limit > FIRST && rest > 0 && <Button ref={fewer} look="text" onPress={() => { show(FIRST) }}>Show fewer</Button>}
    </>
  )
}
