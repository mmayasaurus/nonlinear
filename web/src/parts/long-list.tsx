import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './button.tsx'
import { useGoesAway, type ReturnTo } from './hanging.ts'
import { Words } from './long-words.tsx'
import { number } from './number.ts'
import { Scroller } from './scroller.tsx'
import { useGoesToItsLine } from './to-its-line.ts'
import './long-list.css'

interface ListProps<T> {
  label: string
  rows: readonly T[]
  first?: number
  step?: number
  /** Requests, errors, drafts and selections come first, even if there are more than first. */
  keep?: (row: T) => boolean
  active?: (row: T) => boolean
  /** Give every line a stable data-key. Keep headings and actions outside the list. */
  children: (shown: readonly T[]) => ReactNode
  /** For a reader such as inParts, ask for this many lines in all. */
  total?: number
  onMore?: ((count: number) => void) | undefined
  isLoading?: boolean
  problem?: string | undefined
}

export function LongList<T>({ label, rows, first = 5, step = 100, keep, active, children, total, onMore, isLoading, problem }: ListProps<T>) {
  const needsMore = (total ?? rows.length) > first || !!onMore
  const [long, setLong] = useState(needsMore)
  if (!long && needsMore) setLong(true)
  const [extra, setExtra] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const before = useRef<Set<string | undefined> | null>(null)
  const closing = useRef(false)
  const loading = useRef(false)
  const askedMore = useRef<readonly T[] | null>(null)
  const required: T[] = []
  const inUse: T[] = []
  const rest: T[] = []
  for (const row of rows) {
    if (keep?.(row)) required.push(row)
    else if (active?.(row)) inUse.push(row)
    else rest.push(row)
  }
  const least = Math.max(first, required.length)
  // Keep grouped rows in their original order while the whole list is open.
  const shown = least + extra >= rows.length && !active ? rows : [...required, ...inUse, ...rest].slice(0, least + extra)
  const all = total ?? rows.length
  const next = Math.min(100, Math.max(1, step), all - shown.length)
  const unknown = onMore && total === undefined && next <= 0
  const lines = () => [...(box.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])]
  useLayoutEffect(() => {
    if (closing.current) {
      closing.current = false
      box.current?.querySelector('.long-scroll')?.scrollTo(0, 0)
      box.current?.querySelector<HTMLButtonElement>('.long-controls button')?.focus()
    }
    const finished = loading.current && !isLoading
    loading.current = !!isLoading
    const old = before.current
    if (!old) return
    const line = lines().find((one) => !old.has(one.dataset['key']))
    if (problem || (document.activeElement !== document.body && !box.current?.contains(document.activeElement))) {
      before.current = null
    } else if (line) {
      before.current = null
      if (!line.hasAttribute('tabindex')) line.tabIndex = -1
      const target = line.querySelector<HTMLElement>('input[type=checkbox]:enabled') ?? line
      target.focus()
    } else if (!onMore || finished || (isLoading === undefined && askedMore.current && askedMore.current !== rows)) {
      // A later change to the list isn't an answer to this press.
      before.current = null
    }
  })
  const more = () => {
    before.current = new Set(lines().map((one) => one.dataset['key']))
    const count = shown.length + (unknown ? Math.min(100, step) : next)
    askedMore.current = count > rows.length ? rows : null
    setExtra(count - least)
    if (count > rows.length) onMore?.(count)
  }
  const open = extra > 0 && shown.length > least
  return (
    <div className={long ? 'long-list' : undefined} ref={box}>
      <Scroller className={long ? 'long-scroll' : ''} label={label}>{children(long ? shown : rows)}</Scroller>
      {long && <div className="long-controls">
        <span role="status" className="long-count"><span className="unseen"><Words>{label}</Words>, </span>{number(shown.length)} of {number(all)}{onMore && total === undefined ? ' loaded' : ''}</span>
        {(next > 0 || unknown) && (
          <More count={unknown ? undefined : next} open={open} isLoading={isLoading} onPress={more} />
        )}
        {open && <Button look="text" onPress={() => {
          before.current = null
          closing.current = true
          setExtra(0)
        }}>Show fewer</Button>}
      </div>}
      {problem && <p role="alert"><Words>{problem}</Words></p>}
    </div>
  )
}

/** After a sentence with few(), the first three names are already there. */
export function RestOf({ names, label = 'Issues' }: { names: readonly string[]; label?: string }) {
  if (names.length <= 3) return null
  return (
    <LongList label={label} rows={names} first={3}>
      {(shown) => shown.length > 3 && <ul aria-label={label}>{shown.slice(3).map((name, i) => <li key={i} data-key={i}><Words>{name}</Words></li>)}</ul>}
    </LongList>
  )
}

/** Folder searches have a continuation but no total. */
export function More({ onPress, returnTo, count, open, isLoading }: {
  onPress: () => void
  returnTo?: ReturnTo
  count?: number | undefined
  open?: boolean
  isLoading?: boolean | undefined
}) {
  const back = useGoesAway<HTMLDivElement>(returnTo)
  const here = useGoesToItsLine<HTMLButtonElement>()
  return (
    <div ref={returnTo ? back : undefined} className={returnTo ? 'folder-more' : undefined}>
      <Button ref={returnTo ? undefined : here} look={returnTo ? 'secondary' : 'text'} again aria-expanded={open} isPending={isLoading ?? false} onPress={onPress}>
        {count === undefined ? 'Load more' : `Show ${number(count)} more`}
      </Button>
    </div>
  )
}
