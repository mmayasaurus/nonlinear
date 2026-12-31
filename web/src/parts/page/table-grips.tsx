import { useEffect, useEffectEvent, useState, type CSSProperties, type DragEvent } from 'react'
import { moveColCommand, moveRowCommand } from '@milkdown/kit/preset/gfm'
import { TextSelection } from '@milkdown/kit/prose/state'
import { cellAround, TableMap } from '@milkdown/kit/prose/tables'
import { callCommand } from '@milkdown/kit/utils'
import { Grip } from '../../icons/marks.tsx'
import { MayBeOff } from '../button.tsx'
import { Menu } from '../menu.tsx'
import { ColumnLines, RowLines } from './block-menu.tsx'
import { useGrip } from './grip.ts'
import type { OpenedPage } from './milkdown.ts'

type Way = 'row' | 'column'
interface At {
  row: number
  column: number
  /** Where the table begins. */
  pos: number
  cell: HTMLElement
  table: HTMLElement
}

/** The place of a cell in its table, counted from 0. The first row is the header. */
function placeOf({ view }: OpenedPage, cell: HTMLElement): At | undefined {
  const table = cell.closest('table')
  if (!table || !view.dom.contains(cell)) return undefined
  const $cell = cellAround(view.state.doc.resolve(view.posAtDOM(cell, 0)))
  if (!$cell) return undefined
  const { top: row, left: column } = TableMap.get($cell.node(-1)).findCell($cell.pos - $cell.start(-1))
  return { row, column, pos: $cell.before(-1), cell, table }
}

/** The cell that the cursor is in. */
export function cellWithCursor({ view }: OpenedPage): HTMLElement | undefined {
  const $cell = cellAround(view.state.selection.$from)
  const dom = $cell && view.nodeDOM($cell.pos)
  return dom instanceof HTMLElement ? dom : undefined
}

/** What changes a table goes by where the cursor is. */
function goInto(page: OpenedPage, cell: HTMLElement) {
  if (cellWithCursor(page) === cell) return
  page.run(({ doc, tr }, dispatch) => {
    dispatch?.(tr.setSelection(TextSelection.near(doc.resolve(page.view.posAtDOM(cell, 0)))))
    return true
  })
}

interface TableGripsProps {
  page: OpenedPage
  /** The cell that the pointer or the cursor is in. */
  cell: HTMLElement
  /** What both are placed in. */
  box: HTMLElement
  /** A menu is open, or something is dragged: the cell stays the same one meanwhile. */
  onBusy: (isBusy: boolean) => void
  onDone: () => void
}

interface OneGripProps {
  way: Way
  place: CSSProperties
  canDrag: boolean
  page: OpenedPage
  onOpen: (isOpen: boolean) => void
  onHeld: () => void
  /** The table or its cell can go while a grip of it is in use. */
  onGone: (isBusy: false) => void
  onDone: () => void
}

function OneGrip({ way, place, canDrag, page, onOpen, onHeld, onGone, onDone }: OneGripProps) {
  const [isOpen, setOpen] = useState(false)
  const { onOpenChange, onPointerDownCapture } = useGrip((opens) => {
    setOpen(opens)
    onOpen(opens)
  })
  useEffect(() => () => { onGone(false) }, [onGone])
  const isRow = way === 'row'
  return (
    <span
      className="page-table-grip"
      data-way={way}
      style={place}
      draggable={canDrag}
      onPointerDownCapture={onPointerDownCapture}
      onDragStart={(event: DragEvent) => {
        event.stopPropagation()
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData('application/x-nonlinear-table', way)
        onHeld()
      }}
    >
      <Menu
        label={isRow ? 'This row' : 'This column'}
        width={220}
        side="bottom start"
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        returnTo={() => page.view.dom}
        button={<MayBeOff className="icon-button" aria-label={isRow ? 'Change or move this row' : 'Change or move this column'}><Grip /></MayBeOff>}
      >
        {isRow ? <RowLines page={page} onDone={onDone} /> : <ColumnLines page={page} onDone={onDone} />}
      </Menu>
    </span>
  )
}

/** The two small grips of a table: one over the column, and one before the row. A press opens what can
    be done with it, and both can be dragged to another place. */
export function TableGrips({ page, cell, box, onBusy, onDone }: TableGripsProps) {
  const [held, setHeld] = useState<Way>()
  /** What is dragged goes to the place of this one. */
  const [over, setOver] = useState<At>()
  const at = placeOf(page, cell)

  const end = useEffectEvent(() => {
    setHeld(undefined)
    setOver(undefined)
    onBusy(false)
    onDone()
  })
  // The grip can be gone by then, and its cell too. So the window hears of the end.
  useEffect(() => {
    if (!held) return
    const till = new AbortController()
    window.addEventListener('dragend', () => { end() }, { capture: true, signal: till.signal })
    return () => { till.abort() }
  }, [held])

  // The text would take what is let go over it for a piece of text, so this hears of it first.
  useEffect(() => {
    if (!held || !at) return
    const till = new AbortController()
    const under = (event: globalThis.DragEvent) => {
      const found = event.target instanceof Element ? event.target.closest<HTMLElement>('td, th') : null
      const place = found?.closest('table') === at.table ? placeOf(page, found) : undefined
      // Nothing goes above the header.
      return place && (held === 'column' || place.row > 0) ? place : undefined
    }
    const options = { capture: true, signal: till.signal }
    box.addEventListener('dragover', (event) => {
      event.preventDefault()
      event.stopPropagation()
      const place = under(event)
      if (event.dataTransfer) event.dataTransfer.dropEffect = place ? 'move' : 'none'
      setOver((now) => (now?.cell === place?.cell ? now : place))
    }, options)
    box.addEventListener('drop', (event) => {
      event.preventDefault()
      event.stopPropagation()
      const place = under(event)
      const [from, to] = [at[held], place?.[held]]
      if (to !== undefined && to !== from) {
        goInto(page, cell)
        callCommand((held === 'row' ? moveRowCommand : moveColCommand).key, { from, to, pos: at.pos + 1 })(page.ctx)
      }
      end()
    }, options)
    return () => { till.abort() }
  })

  if (!at) return null
  const [around, its, whole] = [box, cell, at.table].map((one) => one.getBoundingClientRect())
  if (!around || !its || !whole) return null
  const grip = (way: Way) => {
    const isRow = way === 'row'
    const isHead = isRow && at.row === 0
    const place = isRow
      ? { left: whole.left - around.left - 12, top: its.top - around.top + its.height / 2 - 12 }
      : { left: its.left - around.left + its.width / 2 - 12, top: whole.top - around.top - 12 }
    return (
      <OneGrip
        key={way}
        way={way}
        place={place}
        canDrag={!isHead}
        page={page}
        onOpen={(isOpen) => {
          onBusy(isOpen)
          if (isOpen) goInto(page, cell)
        }}
        onHeld={() => {
          onBusy(true)
          setHeld(way)
        }}
        onGone={onBusy}
        onDone={onDone}
      />
    )
  }
  const line = held && over && over[held] !== at[held] ? over.cell.getBoundingClientRect() : undefined
  const isAfter = held !== undefined && over !== undefined && over[held] > at[held]
  return (
    <>
      {grip('column')}
      {grip('row')}
      {line && (
        <span
          className="page-table-goes"
          style={held === 'row'
            ? { left: whole.left - around.left, width: whole.width, height: 2, top: (isAfter ? line.bottom : line.top) - around.top - 1 }
            : { top: whole.top - around.top, height: whole.height, width: 2, left: (isAfter ? line.right : line.left) - around.left - 1 }}
        />
      )}
    </>
  )
}
