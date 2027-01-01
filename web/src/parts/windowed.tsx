import { useCallback, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { useGoesAway } from './hanging.ts'
import { lettersAreShortcuts, useLines, useNextLine } from './lines.ts'
import { ListLayout } from './list-layout.ts'
import './long-list.css'

/** Changing a plain list to a grid replaces its rows. Wait until the focus has left. */
export function useWindowed(count: number) {
  const [long, setLong] = useState(count > 50)
  const plain = useRef<HTMLElement | null>(null)
  const watch = useNextLine()
  const list = useCallback((box: HTMLElement | null) => {
    plain.current = box
    const stop = watch(box)
    return () => {
      plain.current = null
      stop?.()
    }
  }, [watch])
  useLayoutEffect(() => {
    if (long || count <= 50) return
    const box = plain.current?.closest('[role=group]') ?? plain.current
    // A menu or dialog opened from a row lives outside the list.
    const left = () => {
      const has = document.activeElement
      const over = has?.closest('.pop, [role=dialog], [role=alertdialog]')
      if (box?.contains(has) || (over && !over.contains(box))) return
      if (has === document.body && document.querySelector('.pop, .veil')) return
      setLong(true)
    }
    let frame = 0
    const leaving = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(left)
    }
    left()
    window.addEventListener('focusout', leaving, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('focusout', leaving, true)
    }
  }, [long, count])
  return { long, list }
}

/** For a list that is the page, or where every line needs attention. Only mount
    the lines in view. Selection and drafts belong to the caller. */
export function Windowed<T>({ label, place, className, rows, height, keyOf, textOf, children, isOwn, deps, ref, empty }: {
  empty?: ReactNode
  ref?: Ref<Pick<ReturnType<typeof useLines>, 'focusOn' | 'returnTo'>>
  /** What can change the words and actions of a line besides the row itself. */
  deps?: unknown[]
  label: string
  place: string
  className: string
  rows: readonly T[]
  height: number
  keyOf: (row: T, index: number) => string
  textOf: (row: T) => string
  children: (row: T) => ReactNode
  isOwn?: (key: string) => boolean
}) {
  const around = useGoesAway<HTMLDivElement>()
  const items = useMemo(() => rows.map((row, index) => ({ id: keyOf(row, index), row })), [rows, keyOf])
  // Updating a line without moving it mustn't interrupt focus on its way back.
  const keys = useMemo(() => JSON.stringify(items.map(({ id }) => id)), [items])
  const shown = useMemo(() => [{ id: place, keys: JSON.parse(keys) as string[] }], [keys, place])
  const lines = useLines({ around, shown, isOwn: isOwn ?? (() => false) })
  useImperativeHandle(ref, () => lines)
  return (
    <div className="windowed" ref={around}>
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: height }} shouldObserveItemSize>
        <GridList {...lettersAreShortcuts} aria-label={label} data-place={place} className={className} items={items} dependencies={deps ?? []} renderEmptyState={() => empty ?? null}>
          {({ id, row }) => <GridListItem id={id} textValue={textOf(row)}>{() => children(row)}</GridListItem>}
        </GridList>
      </Virtualizer>
    </div>
  )
}
