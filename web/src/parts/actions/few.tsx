import { useState } from 'react'
import { Button } from '../button.tsx'

/** Keep the chosen lines, warnings and drafts in sight even in a folded list.
    Keep the order of lines that can be dragged. */
export function useFew<T>(all: readonly T[], keep: (one: T) => boolean, first = 8) {
  const [extra, setExtra] = useState(0)
  let room = extra
  const shown = all.filter((one, i) => i < first || keep(one) || room-- > 0)
  const left = all.length - shown.length
  const next = Math.min(100, left)
  const more = (left > 0 || (extra > 0 && all.length > first)) && (
    <div className="more-lines">
      {left > 0 && <Button look="text" size="small" again onPress={() => { setExtra(extra + 100) }}>{`Show ${String(next)} more`}</Button>}
      {left > next && <span>{String(all.length)} total</span>}
      {extra > 0 && <Button look="text" size="small" onPress={() => { setExtra(0) }}>Show fewer</Button>}
    </div>
  )
  return { shown, more }
}
