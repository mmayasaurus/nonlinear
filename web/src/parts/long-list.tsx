import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './button.tsx'
import { useGoesAway, type ReturnTo } from './hanging.ts'
import { Words } from './long-words.tsx'
import { number } from './number.ts'
import { lineOf } from './press.ts'
import { Scroller } from './scroller.tsx'
import { useGoesToItsLine } from './to-its-line.ts'
import './long-list.css'

interface ListProps<T> {
  label: string
  rows: readonly T[]
  /** The data-key when it differs from the row’s id or the value itself. */
  keyOf?: (row: T) => string | number
  first?: number
  step?: number
  /** Requests, errors and drafts come first, even if there are more than first. */
  keep?: (row: T) => boolean
  active?: (row: T) => boolean
  /** Keep these visible in their usual place, without displacing the first few. */
  chosen?: (row: T) => boolean
  /** Give every line a stable data-key. Keep headings and actions outside the list. */
  children: (shown: readonly T[]) => ReactNode
  /** For a reader such as inParts, ask for this many lines in all. */
  total?: number
  onMore?: ((count: number) => void) | undefined
  /** When the server also totals the hidden rows, let it choose the slice on collapse too. */
  onFewer?: (() => void) | undefined
  isLoading?: boolean
  problem?: string | undefined
}

export function LongList<T>({ label, rows, keyOf, first = 5, step = 100, keep, active, chosen, children, total, onMore, onFewer, isLoading, problem }: ListProps<T>) {
  const needsMore = (total ?? rows.length) > first || !!onMore
  const [long, setLong] = useState(needsMore)
  if (!long && needsMore) setLong(true)
  const [extra, setExtra] = useState(0)
  const box = useRef<HTMLDivElement>(null)
  const before = useRef<{ keys: Set<string | undefined>; button: Element; asked?: readonly T[] } | null>(null)
  const closing = useRef(false)
  const loading = useRef(false)
  const wasOpen = useRef(false)
  const [focus, setFocus] = useState<{ key: string; kept: boolean } | null>(null)
  const key = (row: T) => String(keyOf ? keyOf(row) : row && typeof row === 'object' && 'id' in row ? row.id : row)
  const focused = focus && rows.find((row) => key(row) === focus.key)
  const required: T[] = []
  const inUse: T[] = []
  const rest: T[] = []
  for (const row of rows) {
    // Unchecking a switch must leave it in place until focus leaves its line.
    if (keep?.(row) === true || (focus?.kept === true && row === focused)) required.push(row)
    else if (active?.(row)) inUse.push(row)
    else rest.push(row)
  }
  // A line that is taken away takes the focus with it, and WebKit says nothing of that.
  if (focus && !focused) setFocus(null)
  else if (focus && !focus.kept && required.some((row) => row === focused)) setFocus({ ...focus, kept: true })
  const least = Math.max(first, required.length)
  const ordered = keep || active ? [...required, ...inUse, ...rest] : rows
  const end = onFewer ? rows.length : least + extra
  const visible = (row: T) => row === focused || chosen?.(row)
  const shown = chosen !== undefined || focus !== null ? ordered.filter((row, i) => i < end || visible(row)) : ordered.slice(0, end)
  const open = (onFewer !== undefined || extra > 0) && shown.length > least
  const all = total ?? rows.length
  const next = Math.min(100, Math.max(1, step), all - shown.length)
  const unknown = onMore && total === undefined && next <= 0
  const lines = () => [...(box.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])]
  useLayoutEffect(() => {
    if (wasOpen.current && !open) setExtra(0)
    wasOpen.current = open
  }, [open])
  useLayoutEffect(() => {
    if (closing.current && !open) {
      closing.current = false
      box.current?.querySelector('.long-scroll')?.scrollTo(0, 0)
      box.current?.querySelector<HTMLButtonElement>('.long-controls button')?.focus()
    }
    const finished = loading.current && !isLoading
    loading.current = !!isLoading
    const old = before.current
    if (!old) return
    const line = lines().find((one) => !old.keys.has(one.dataset['key']))
    const here = document.activeElement
    if (problem || (here !== old.button && (here !== document.body || old.button.isConnected))) {
      before.current = null
    } else if (line) {
      before.current = null
      if (!line.hasAttribute('tabindex')) line.tabIndex = -1
      const target = line.querySelector<HTMLElement>('input[type=checkbox]:enabled') ?? line
      target.focus()
    } else if (!onMore || finished || (isLoading === undefined && old.asked && (onFewer ? old.asked.length !== rows.length : old.asked !== rows))) {
      // A later change to the list isn't an answer to this press.
      before.current = null
    } else {
      const moved = (event: FocusEvent) => {
        if (event.target !== old.button) before.current = null
      }
      document.addEventListener('focusin', moved, true)
      return () => { document.removeEventListener('focusin', moved, true) }
    }
    return undefined
  })
  const more = (button: Element) => {
    const count = shown.length + (unknown ? Math.min(100, step) : next)
    before.current = { keys: new Set(lines().map((one) => one.dataset['key'])), button, ...(count > rows.length && { asked: rows }) }
    // A chosen line beyond the cutoff was already visible. It doesn't count as a new line.
    let limit = count
    if ((chosen !== undefined || focus !== null) && count < rows.length) {
      let left = next
      for (const [i, row] of ordered.entries()) {
        if (i < end || visible(row)) continue
        if (--left === 0) {
          limit = i + 1
          break
        }
      }
    }
    setExtra(limit - least)
    if (count > rows.length) onMore?.(count)
  }
  return (
    <div className={long ? 'long-list' : undefined} ref={box}
      onFocusCapture={({ target }) => {
        const here = lineOf(target)
        if (here !== null && here !== focus?.key) setFocus({ key: here, kept: required.some((row) => key(row) === here) })
      }}
      onBlurCapture={({ relatedTarget }) => {
        if (focus && lineOf(relatedTarget) !== focus.key) setFocus(null)
      }}
    >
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
          onFewer?.()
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
  onPress: (button: Element) => void
  returnTo?: ReturnTo
  count?: number | undefined
  open?: boolean
  isLoading?: boolean | undefined
}) {
  const back = useGoesAway<HTMLDivElement>(returnTo)
  const here = useGoesToItsLine<HTMLButtonElement>()
  return (
    <div ref={returnTo ? back : undefined} className={returnTo ? 'folder-more' : undefined}>
      <Button ref={returnTo ? undefined : here} look={returnTo ? 'secondary' : 'text'} again aria-expanded={open} isPending={isLoading ?? false} onPress={({ target }) => { onPress(target) }}>
        {count === undefined ? (returnTo ? 'Load more' : 'Show more') : `Show ${number(count)} more`}
      </Button>
    </div>
  )
}

export const PAGE_ROWS = 100

/** Observe the end of this page, whether rows come from memory or the server. */
export function usePageRows(root: string, list = '') {
  const [read, setRead] = useState({ list, many: PAGE_ROWS })
  if (read.list !== list) setRead({ list, many: PAGE_ROWS })
  const watch = useCallback((end: HTMLElement | null) => {
    if (!end) return
    const near = new IntersectionObserver(([it]) => {
      if (it?.isIntersecting) setRead((now) => now.list === list ? { list, many: now.many + PAGE_ROWS } : now)
    }, { root: end.closest(root), rootMargin: '800px' })
    near.observe(end)
    return () => { near.disconnect() }
  }, [root, list])
  return { many: read.list === list ? read.many : PAGE_ROWS, watch }
}

/** All of them, a hundred at a time: the next ones come before somebody gets to the end. */
export function PageRows<T>({ rows, children, root }: { rows: readonly T[]; children: (row: T) => ReactNode; root: string }) {
  const { many, watch } = usePageRows(root)
  return (
    <>
      {rows.slice(0, many).map(children)}
      {many < rows.length && <li key={many} ref={watch} aria-hidden="true" />}
    </>
  )
}
