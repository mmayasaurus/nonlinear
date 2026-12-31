import { useRef, type ReactNode } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { lettersAreShortcuts, useLines } from './lines.ts'
import { ListLayout } from './list-layout.ts'
import './long-list.css'

/** For a list that is the page, or where every line needs attention. Only mount
    the lines in view. Selection and drafts belong to the caller. */
export function Windowed<T>({ label, place, className, rows, height, keyOf, textOf, children, isOwn }: {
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
  const around = useRef<HTMLDivElement>(null)
  const items = rows.map((row, index) => ({ id: keyOf(row, index), row }))
  useLines({ around, shown: [{ id: place, keys: items.map(({ id }) => id) }], isOwn: isOwn ?? (() => false) })
  return (
    <div className="windowed" ref={around}>
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: height }} shouldObserveItemSize>
        <GridList {...lettersAreShortcuts} aria-label={label} data-place={place} className={className} items={items} dependencies={[children]}>
          {({ id, row }) => <GridListItem id={id} textValue={textOf(row)}>{children(row)}</GridListItem>}
        </GridList>
      </Virtualizer>
    </div>
  )
}
