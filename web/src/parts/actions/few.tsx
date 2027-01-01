import { useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../button.tsx'
import { useGoesAway, type ReturnTo } from '../hanging.ts'

/** Keep chosen lines, warnings and drafts visible without reordering a list that can be dragged. */
export function useFew<T>(all: readonly T[], keep: (one: T) => boolean, first = 8, returnTo?: ReturnTo) {
  const [extra, setExtra] = useState(0)
  let room = extra
  let nextAt = -1
  const shown: T[] = []
  for (const [i, one] of all.entries()) {
    if (i < first || keep(one) || room-- > 0) shown.push(one)
    else if (nextAt < 0) nextAt = i
  }
  const left = all.length - shown.length
  const more = (left > 0 || (extra > 0 && all.length > first)) && (
    <More {...{ left, nextAt, extra, setExtra, returnTo }} total={all.length} />
  )
  return { shown, more }
}

function More({ left, nextAt, extra, setExtra, total, returnTo }: { returnTo: ReturnTo | undefined; total: number; left: number; nextAt: number; extra: number; setExtra: (n: number) => void }) {
  const list = useRef<HTMLElement | null>(null)
  const box = useGoesAway<HTMLDivElement>(() => {
    const before = returnTo?.() ?? list.current
    if (before && !before.hasAttribute('tabindex')) before.tabIndex = -1
    return before
  })
  const focus = useRef<number | undefined>(undefined)
  useLayoutEffect(() => {
    const buttons = box.current
    const before = buttons?.previousElementSibling
    if (!buttons || !(before instanceof HTMLElement)) return
    list.current = before.matches('.wiki-link') ? buttons.parentElement : before
    const index = focus.current
    focus.current = undefined
    if (index === undefined) return
    const row = list.current?.children[index]
    const line = row instanceof HTMLElement && row.matches('[role=row]') ? row : row?.querySelector<HTMLElement>('a, button')
    ;(line ?? buttons.querySelector('button'))?.focus()
  })
  const next = Math.min(100, left)
  const fewer = () => { focus.current = -1; setExtra(0) }
  const more = () => { focus.current = nextAt; setExtra(extra + next) }
  return (
    <div ref={box} className="more-lines">
      <Button look="text" size="small" again={left > 0} onPress={left > 0 ? more : fewer}>
        {left > 0 ? `Show ${String(next)} more` : 'Show fewer'}
      </Button>
      {left > next && <span>{String(total)} total</span>}
      {left > 0 && extra > 0 && <Button look="text" size="small" onPress={fewer}>Show fewer</Button>}
    </div>
  )
}
