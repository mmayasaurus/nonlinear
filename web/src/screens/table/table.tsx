import { createContext, use, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type RefObject, type SetStateAction } from 'react'
import type { ColumnSize, TableState } from 'react-stately/useTableState'
import { Cell, Column, ColumnResizer, ResizableTableContainer, Row, Table, TableBody, TableColumnResizeStateContext, TableHeader, TableStateContext } from 'react-aria-components/Table'
import { Rect, TableLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { Icon } from '../../icons/icon.tsx'
import { Grip } from '../../icons/marks.tsx'
import { Button, IconButton, Lead } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Tick } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ShownIssues } from '../issues/another.ts'
import type { Group } from '../issues/arrange.ts'
import { GroupHead } from '../issues/list.tsx'
import { Look } from '../issues/row.tsx'
import { useRows } from '../issues/rows.ts'
import { Face, groupHead, issues, whoName } from '../issues/words.tsx'
import { inNumbers, RenameTitle } from './cells.tsx'
import { columnsShown, ID, TITLE, withColumn, withMoved, withoutWidth, withWidth, type ShownColumn } from './columns.ts'
import { Editor, Typed, type LeaveTyped } from './editors.tsx'
import { HeadingMenu } from './heading-menu.tsx'
import { cellNextTo, heldAt, inSentence, sortInAList, sortShown, sumOf, withoutSort, type At, type Held, type Way } from './order.ts'
import { rowsOf } from './rows-of.ts'
import { useSaving } from './saving.tsx'
import type { OpenCell, TableProps } from './use-table.tsx'
import './table.css'

/** The column with the boxes to tick, and the one of the button for another field. */
const TICK = 'tick'
const ADD = 'add'
const stays: readonly string[] = [TICK, ID, TITLE]
/** In pixels, with the line below. The heads of groups are as high as the rows, so the place of
    a row can be worked out without drawing it. */
const heights = { wide: { rowHeight: 38, headingHeight: 36 }, narrow: { rowHeight: 35, headingHeight: 36 } }
const LEAST = { title: 200, narrowTitle: 240, other: 56 }
/** So much is left for the columns that scroll, however wide somebody made those that stay. */
const ROOM = 160
const TICK_WIDTH = 38
const ID_WIDTH = 70

/** Which issue a row is stays in sight while the others scroll. React Aria has this for
    subclasses, and says so only in its source. What is around such a cell must not cut off what
    stands over its edge, or the cell stays in place in there and scrolls along with it. */
class Layout<T> extends TableLayout<T> {
  protected override buildCollection() {
    const all = super.buildCollection()
    const { virtualizer, requestedRect } = this
    /* The row with the focus is always drawn, wherever it is. When rows come above it and it is out
       of sight by that, React Aria leaves it out: it still has a note of where it was, and takes that
       for the place of now. The row would be drawn anew once it is scrolled back. A menu that hangs on
       it would close then, and a field in it begin again. So it is put in here with all its cells,
       and none of the thousands of rows between. */
    for (const key of virtualizer?.persistedKeys ?? []) {
      const item = this.collection.getItem(key)
      const row = item?.type === 'cell' && item.parentKey != null ? this.collection.getItem(item.parentKey) : item
      const body = all.find(({ layoutInfo }) => layoutInfo.type === 'rowgroup')
      if (row?.type !== 'item' || !body?.children) continue
      const height = this.getEstimatedRowHeight()
      const top = body.layoutInfo.rect.y + row.index * height
      this.requestedRect = new Rect(0, top, Infinity, height)
      const its = this.buildChild(row, this.padding, top, body.layoutInfo.key)
      this.requestedRect = requestedRect
      const others = body.children.filter(({ layoutInfo }) => layoutInfo.key !== row.key)
      const at = others.findIndex(({ layoutInfo }) => layoutInfo.rect.y > top)
      body.children = others.toSpliced(at < 0 ? others.length : at, 0, its)
      for (const [i, one] of body.children.entries()) one.index = i
    }
    for (const { layoutInfo, children } of all) {
      layoutInfo.allowOverflow = true
      // The row of the headings. The rows of the table are so already.
      if (layoutInfo.type === 'header') for (const one of children ?? []) one.layoutInfo.allowOverflow = true
    }
    return all
  }
  protected override isStickyColumn(node: { colIndex?: number | null; index: number; colSpan?: number | null }): boolean {
    const key = this.collection.columns[node.colIndex ?? node.index]?.key
    return (node.colSpan ?? 1) === 1 && stays.includes(String(key))
  }
}

/** A table of React Aria goes to the row whose text begins with a typed letter, and unlike a list
    it can't be told not to. But a letter is a shortcut of the window. No text begins with a letter
    if this stands before it. It is no space, nobody sees it, and VoiceOver says nothing for it. */
const SILENT = '\u2060'

type Line = Group | IssueRow
const isHead = (line: Line): line is Group => 'of' in line
const isIssue = (line: Line): line is IssueRow => !('of' in line)

interface Around {
  open: OpenCell | null
  /** The cell that is asked about, with what it would say then. */
  pending: ReturnType<typeof useSaving>['pending']
  onOpen: (id: string, column: string) => void
  /** Saves what a cell says now and closes it. */
  onSave: ReturnType<typeof useSaving>['save']
  onDone: (from: At, way?: Way) => void
  onLeaving: (leave: LeaveTyped | null, was?: LeaveTyped) => void
  props: TableProps
  isFolded: (id: string) => boolean
  onFold: (id: string) => void
  columns: readonly ShownColumn[]
  rows: readonly IssueRow[]
  chosen: ReadonlySet<string>
  off: string | undefined
}
const InTable = createContext<Around | null>(null)
const useInTable = () => {
  const its = use(InTable)
  if (!its) throw new Error('This is a part of the table.')
  return its
}

interface Props {
  its: ShownIssues
  props: TableProps
  open: OpenCell | null
  setOpen: Dispatch<SetStateAction<OpenCell | null>>
  /** The row that a question is about stays where it is, like that of an open cell. */
  asking: Held | null
  setAsking: (row: Held | null) => void
  atRef: RefObject<string>
  onFolded: (folded: readonly string[]) => void
}

const cellKey = ({ row, column }: At) => (column === '' ? row : `${row}:${column}`)
const findCell = (box: HTMLElement | null, at: At) => box?.querySelector<HTMLElement>(`[data-key="${CSS.escape(cellKey(at))}"]`) ?? null
const isPlainKey = ({ metaKey, ctrlKey, altKey, shiftKey }: KeyboardEvent) => !metaKey && !ctrlKey && !altKey && !shiftKey

/** Every issue is a row, and everything that it says a column. What can be changed is changed in
    its cell. Only what is in sight is drawn, both ways. */
export function IssueTable({ its, props, open: given, setOpen, asking, setAsking, atRef, onFolded }: Props) {
  const { groups, chosen, known, today, label, isNarrow, off, onOpen: onOpenIssue, returnTo } = its
  const { table, onTable, view, onView, folded, fields, onAddField } = props
  const box = useRef<HTMLDivElement>(null)
  const hands = useRef<TableState<unknown>>(null)
  const columns = useMemo(() => columnsShown({ columns: table.columns, hidden: table.hidden, widths: table.widths }, fields, isNarrow), [table.columns, table.hidden, table.widths, fields, isNarrow])
  const openGroups = useMemo(() => groups.filter(({ id }) => !folded.includes(id)), [groups, folded])
  const { around, list: { onAction, ...list } } = useRows({ ...its, groups: openGroups })
  const lines = useMemo(
    () => groups.flatMap((group): Line[] => {
      const rows = folded.includes(group.id) ? [] : group.rows
      return groups.length === 1 && group.of.by === 'nothing' ? group.rows : [group, ...rows]
    }),
    [groups, folded],
  )
  const heads = useMemo(() => lines.filter(isHead).map(({ id }) => id), [lines])
  const rows = useMemo(() => lines.filter(isIssue), [lines])
  const height = isNarrow ? heights.narrow : heights.wide
  const room = useWidth(box) - TICK_WIDTH - ROOM
  const least = isNarrow ? LEAST.narrowTitle : LEAST.title
  /** The widths that somebody chose for a bigger window stay saved, and are drawn smaller here. */
  const idWidth = isNarrow ? 0 : Math.min(columns.find(({ id }) => id === ID)?.chosen ?? ID_WIDTH, Math.max(ID_WIDTH, room - least))
  const most: Partial<Record<string, number>> = { [ID]: Math.max(ID_WIDTH, room - least), [TITLE]: Math.max(least, room - idWidth) }
  const openRow = given && rows.find(({ id }) => id === given.id)
  const openColumn = given && columns.find(({ id }) => id === given.column)
  /** Not if its row or its column is gone. */
  const open = openRow && openColumn ? given : null
  const [whoOpen, setWhoOpen] = useState<string | null>(null)
  const whoRow = whoOpen !== null && columns.some(({ id }) => id === 'who') ? rows.find(({ id }) => id === whoOpen) ?? null : null
  const [headingMenu, setHeadingMenu] = useState<{ id: string; width: number } | null>(null)
  const menuColumn = headingMenu !== null ? columns.find(({ id }) => id === headingMenu.id) ?? null : null
  if (whoOpen !== null && whoRow === null) setWhoOpen(null)
  if (headingMenu !== null && menuColumn === null) setHeadingMenu(null)
  const [colDrag, setColDrag] = useState<{
    column: ShownColumn
    x: number
    y: number
    drop: { to: string; place: 'before' | 'after'; toName: string; edgeX: number } | null
  } | null>(null)
  const justDraggedHeading = useRef(false)
  const isGone = given !== null && open === null
  useEffect(() => {
    if (isGone) setOpen(null)
  }, [isGone, setOpen])
  // The list keeps the table's state even while the table itself is gone.
  useEffect(() => () => {
    setOpen(null)
    setAsking(null)
    setWhoOpen(null)
    setHeadingMenu(null)
  }, [setOpen, setAsking])

  const find = (cell: At) => findCell(box.current, cell)
  const go = (to: At) => {
    const { selectionManager } = hands.current ?? {}
    atRef.current = to.column
    const there = findCell(box.current, to)
    // It has the focus in a list that draws only what is in sight, so React Aria brings it there.
    selectionManager?.setFocused(true)
    selectionManager?.setFocusedKey(cellKey(to))
    there?.focus()
  }
  const leaveTyped = useRef<LeaveTyped | null>(null)
  const [onLeaving] = useState(() => (leave: LeaveTyped | null, was?: LeaveTyped) => {
    if (leave !== null) leaveTyped.current = leave
    else if (!was || leaveTyped.current === was) leaveTyped.current = null
  })
  const ids = () => ({ rows: rows.map(({ id }) => id), columns: columns.map(({ id }) => id) })
  /** Closes the cell, and the row goes where it belongs now. `way`: the focus goes on from it. */
  const done = (from: At, way?: Way) => {
    const all = ids()
    const cell = findCell(box.current, from)
    // What was in it gives the focus back first, or nothing would have it for a moment.
    if (document.activeElement && cell?.contains(document.activeElement)) cell.focus()
    if (way) go(cellNextTo(from, way, all.rows, all.columns))
    setOpen((now) => (now?.id === from.row && now.column === from.column ? null : now))
  }
  const heading = (column: string) => box.current?.querySelector<HTMLElement>(`[data-heading="${CSS.escape(column)}"]`) ?? null
  const toggleHeadingMenu = (id: string) => {
    setHeadingMenu((now) => {
      if (now?.id === id) return null
      const col = columns.find((one) => one.id === id)
      const fallback = col ? (col.chosen ?? (isNarrow ? (col.narrow ?? col.width) : col.width)) : LEAST.other
      const measured = heading(id)?.closest<HTMLElement>('.table-heading')?.offsetWidth
      return { id, width: measured && measured > 0 ? measured : fallback }
    })
  }
  /** Why a row doesn't show. Only of an issue that is gone it says so. */
  const whereIs = (id: string) => {
    const group = groups.find((one) => one.rows.some((row) => row.id === id))
    if (group) return `${id} is in the collapsed group “${groupHead(group.of, known).title}”.`
    return its.rows.some((row) => row.id === id) ? `${id} is no longer in this table.` : `${id} is no longer available.`
  }
  const { save, asks, pending, askedOf } = useSaving({
    its, rows, columns, find, heading, whereIs,
    // From the place that it had while its cell was open.
    onAsk: (id) => { setAsking(given?.id === id ? given.held : heldAt(groups, id)) },
  })
  const holdAsked = useEffectEvent((id: string | undefined) => {
    if (id !== asking?.id) setAsking(id === undefined ? null : heldAt(groups, id))
  })
  useLayoutEffect(() => {
    holdAsked(askedOf)
  }, [askedOf])

  const onOpen = (id: string, column: string) => {
    const row = rows.find((one) => one.id === id)
    if (!row) return
    if (column === 'who') {
      if (open) {
        const left = leaveTyped.current?.()
        if (left === 'stay' || left === 'asked') return
        setOpen(null)
      }
      setWhoOpen((now) => (now === id ? null : id))
      return
    }
    const change = columns.find((one) => one.id === column)?.change
    if (!change) return
    const why = off ?? (change.as === 'one' ? change.off?.(rowsOf(id, chosen, rows, { change }), known) : undefined)
    if (why !== undefined) {
      toast({ text: why, icon: 'blocked' })
      return
    }
    if (open && (open.id !== id || open.column !== column)) {
      const left = leaveTyped.current?.()
      if (left === 'stay' || left === 'asked') return
    }
    setWhoOpen(null)
    if (change.as === 'yes_no') save({ id, column }, (all) => change.edits(all, change.value(row) !== true), change.value(row) === true ? 'No' : 'Yes')
    else setOpen({ id, column, held: heldAt(groups, id) })
  }
  const fold = (id: string) => {
    onFolded(folded.includes(id) ? folded.filter((one) => one !== id) : [...folded, id])
  }

  /** What is typed is typed in the cell itself. The others open beside the table. */
  const isBeside = openColumn?.change !== undefined && ['one', 'some', 'day'].includes(openColumn.change.as)

  // What opened beside the table gives the focus back to its cell. Only then it goes on.
  const goOn = useEffectEvent((target: EventTarget | null) => {
    if (!open?.goes) return
    const from = { row: open.id, column: open.column }
    const cell = findCell(box.current, from)
    if (target instanceof Node && cell?.contains(target)) done(from, open.goes)
    else setOpen((now) => (now?.id === from.row && now.column === from.column ? null : now))
  })
  const goes = open?.goes
  useEffect(() => {
    if (!goes) return
    const onFocus = ({ target }: Event) => {
      queueMicrotask(() => {
        goOn(target)
      })
    }
    window.addEventListener('focusin', onFocus)
    if (document.activeElement !== document.body) goOn(document.activeElement)
    return () => {
      window.removeEventListener('focusin', onFocus)
    }
  }, [goes])

  const saidRef = useRef<HTMLParagraphElement>(null)
  useInPlace({ box, say: (what) => { if (saidRef.current) saidRef.current.textContent = what }, lines, rows, groups, known, whereIs, rowHeight: height.rowHeight, openId: given?.id ?? askedOf })
  const { widths, onResizing, resizing, activeId, activeWidth } = useWidths({ onWidth: (id, width) => { onTable(withWidth(table, id, width)) } })

  const [resizePillLeft, setResizePillLeft] = useState<number | null>(null)
  useLayoutEffect(() => {
    if (activeId === null || activeWidth === null || !box.current) {
      setResizePillLeft(null)
      return
    }
    const headerCell = box.current.querySelector<HTMLElement>(`[data-heading="${CSS.escape(activeId)}"]`)?.closest<HTMLElement>('.table-heading')
    if (!headerCell) return
    const placeRect = box.current.getBoundingClientRect()
    const headRect = headerCell.getBoundingClientRect()
    setResizePillLeft(Math.max(36, Math.min(placeRect.width - 36, Math.round(headRect.right - placeRect.left))))
  }, [activeId, activeWidth, widths])

  const movableColumns = useMemo(() => columns.filter(({ id }) => id !== ID && id !== TITLE), [columns])
  const startHeadingDrag = (columnId: string, startX: number, startY: number) => {
    const col = movableColumns.find(({ id }) => id === columnId)
    if (!col) return
    const fromIndex = movableColumns.indexOf(col)
    let started = false
    let currentDrop: { to: string; place: 'before' | 'after'; toName: string; edgeX: number } | null = null
    const computeDrop = (clientX: number) => {
      const placeRect = box.current?.getBoundingClientRect()
      if (!placeRect || !box.current) return null
      const candidates = movableColumns.flatMap((one, index) => {
        const el = box.current?.querySelector<HTMLElement>(`[data-heading="${CSS.escape(one.id)}"]`)?.closest<HTMLElement>('.table-heading')
        return el ? [{ col: one, index, rect: el.getBoundingClientRect() }] : []
      })
      if (candidates.length < 2) return null
      let best: { to: string; place: 'before' | 'after'; toName: string; edgeX: number; dist: number } | null = null
      for (const { col: target, index, rect } of candidates) {
        if (target.id === columnId) continue
        const beforeDist = Math.abs(clientX - rect.left)
        const afterDist = Math.abs(clientX - rect.right)
        // Skip dropping right back into the same position.
        if (index !== fromIndex + 1 && (!best || beforeDist < best.dist)) {
          best = { to: target.id, place: 'before', toName: target.name, edgeX: Math.round(rect.left - placeRect.left), dist: beforeDist }
        }
        if (index !== fromIndex - 1 && (!best || afterDist < best.dist)) {
          best = { to: target.id, place: 'after', toName: target.name, edgeX: Math.round(rect.right - placeRect.left), dist: afterDist }
        }
      }
      if (!best) return null
      return { to: best.to, place: best.place, toName: best.toName, edgeX: best.edgeX }
    }
    const onMove = (event: globalThis.PointerEvent) => {
      if (!started && Math.hypot(event.clientX - startX, event.clientY - startY) < 6) return
      if (!started) {
        started = true
        justDraggedHeading.current = true
        setHeadingMenu(null)
      }
      const placeRect = box.current?.getBoundingClientRect()
      if (!placeRect) return
      currentDrop = computeDrop(event.clientX)
      setColDrag({
        column: col,
        x: Math.round(event.clientX - placeRect.left),
        y: Math.round(event.clientY - placeRect.top),
        drop: currentDrop,
      })
    }
    const stop = () => {
      window.removeEventListener('pointermove', onMove, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onCancel, true)
      window.removeEventListener('keydown', onEscape, true)
      setColDrag(null)
    }
    const onUp = () => {
      const finished = started
      const landed = currentDrop
      stop()
      if (finished && landed) {
        onTable(withMoved(table, columnId, landed.to, landed.place, fields))
        if (saidRef.current) saidRef.current.textContent = `Moved ${col.name} ${landed.place} ${landed.toName}.`
      }
    }
    const onCancel = () => { stop() }
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      stop()
    }
    window.addEventListener('pointermove', onMove, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onCancel, true)
    window.addEventListener('keydown', onEscape, true)
  }

  const cellAt = (target: EventTarget | null): (At & { cell: HTMLElement }) | null => {
    const cell = target instanceof Element ? target.closest<HTMLElement>('[data-column]') : null
    const [row, column] = [cell?.closest<HTMLElement>('[data-issue]')?.dataset['issue'], cell?.dataset['column']]
    return cell && row !== undefined && column !== undefined ? { cell, row, column } : null
  }
  /** A press here opens the cell, or belongs to what is open in it. The title opens the issue. */
  const isForCell = (event: PointerEvent | MouseEvent) => {
    const its = event.button === 0 && !event.metaKey && !event.shiftKey ? cellAt(event.target) : null
    if (!its) return null
    if (open?.id === its.row && open.column === its.column) return its
    if (its.column === 'who') return its
    const change = columns.find(({ id }) => id === its.column)?.change
    return change && change.as !== 'yes_no' && its.column !== TITLE ? its : null
  }
  const sort = sortShown(view.sortBy, table)
  const isChoosing = chosen.size > 0
  const count = groups.reduce((sum, group) => sum + group.rows.length, 0)
  const onSort = (by: string, isDown: boolean) => {
    const sortBy = sortInAList({ by, isDown })
    const rest = withoutSort(table)
    if (sortBy !== undefined) onView({ ...view, sortBy })
    onTable(sortBy === undefined ? { ...table, sort: { by, isDown } } : rest)
  }
  const headings = [{ id: TICK }, ...columns, ...(onAddField ? [{ id: ADD }] : [])]
  return (
    <Look value={{ ...its, isChoosing }}>
      <RenameTitle value={(id) => { onOpen(id, TITLE) }}>
      <InTable
        value={{ open, pending, onOpen, onSave: save, onDone: done, onLeaving, props, columns, rows, chosen, off, isFolded: (id) => folded.includes(id), onFold: fold }}
      >
        <div
          ref={box}
          className="table-place"
          data-narrow={isNarrow || undefined}
          onFocusCapture={({ target, relatedTarget }: FocusEvent) => {
            const its = cellAt(target)
            if (its) atRef.current = its.column
            // The arrow to the left leads from the first cell to the row as a whole.
            else if (relatedTarget && target.matches('[data-issue]') && target.contains(relatedTarget)) atRef.current = ''
            else atRef.current = target.closest<HTMLElement>('[data-heading]')?.dataset['heading'] ?? atRef.current
          }}
          onPointerDownCapture={(event) => {
            around.onPointerDownCapture(event)
            if (event.isPropagationStopped()) return
            const resizer = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-resizer]')?.dataset['resizer'] : undefined
            if (resizer !== undefined && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) onResizing(resizer)
            const headingId = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-heading]')?.dataset['heading'] : undefined
            if (headingId !== undefined && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
              justDraggedHeading.current = false
              if (headingId !== ID && headingId !== TITLE) startHeadingDrag(headingId, event.clientX, event.clientY)
            }
            const its = isForCell(event)
            if (!its) return
            event.stopPropagation()
            if (!its.cell.contains(document.activeElement)) its.cell.focus({ preventScroll: true })
          }}
          onClickCapture={(event) => {
            around.onClickCapture(event)
            if (event.isPropagationStopped()) return
            const headingId = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-heading]')?.dataset['heading'] : undefined
            if (headingId !== undefined && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) {
              event.stopPropagation()
              if (justDraggedHeading.current) {
                justDraggedHeading.current = false
                return
              }
              toggleHeadingMenu(headingId)
              return
            }
            const its = isForCell(event)
            if (!its) return
            event.stopPropagation()
            if (open?.id !== its.row || open.column !== its.column) onOpen(its.row, its.column)
          }}
          onKeyDownCapture={(event) => {
            if (open) return
            const { target } = event
            const its = cellAt(target)
            const isKey = event.key === 'Enter' && isPlainKey(event)
            const resizer = target instanceof Element ? target.closest<HTMLElement>('[data-resizer]')?.dataset['resizer'] : undefined
            if (resizer !== undefined && isKey) onResizing(resizer)
            const headingId = target instanceof Element ? target.closest<HTMLElement>('[data-heading]')?.dataset['heading'] : undefined
            if (headingId !== undefined && isKey) {
              event.preventDefault()
              event.stopPropagation()
              toggleHeadingMenu(headingId)
              return
            }
            if (its && isKey && (target === its.cell || its.column !== TICK)) {
              event.preventDefault()
              event.stopPropagation()
              if (its.column === 'who' || columns.find(({ id }) => id === its.column)?.change) onOpen(its.row, its.column)
              else onOpenIssue(its.row)
              return
            }
            // The head of a group is one wide cell. Whoever goes on over it stays in their column.
            const head = target instanceof Element ? target.closest<HTMLElement>('.table-group')?.dataset['key'] : undefined
            const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
            const next = head !== undefined && step !== 0 && isPlainKey(event) ? lines[lines.findIndex(({ id }) => id === head) + step] : undefined
            if (next && isIssue(next) && columns.some(({ id }) => id === atRef.current)) {
              event.preventDefault()
              event.stopPropagation()
              go({ row: next.id, column: atRef.current })
              return
            }
            // And over the head of the first one they come to the heading of their column.
            if (head !== undefined && head === lines[0]?.id && step === -1 && isPlainKey(event) && columns.some(({ id }) => id === atRef.current)) {
              event.preventDefault()
              event.stopPropagation()
              hands.current?.selectionManager.setFocusedKey(atRef.current)
              return
            }
            around.onKeyDownCapture(event)
          }}
          onKeyDown={around.onKeyDown}
        >
          <ResizableTableContainer className="table-around" {...resizing}>
            <Virtualizer layout={Layout} layoutOptions={height}>
              <Table
                aria-label={label}
                className="table"
                data-place="table"
                {...list}
                // A group can't be chosen, and it can still be folded.
                disabledKeys={heads}
                disabledBehavior="selection"
                onRowAction={(key) => {
                  if (heads.includes(String(key))) fold(String(key))
                  else {
                    const left = leaveTyped.current?.()
                    if (left === 'stay' || left === 'asked') return
                    onAction(key)
                  }
                }}
                {...(sort && { sortDescriptor: { column: sort.by, direction: sort.isDown ? 'descending' as const : 'ascending' as const } })}
                onSortChange={() => undefined}
              >
                <TableHeader columns={headings} dependencies={[widths, isNarrow, most[ID], most[TITLE], headingMenu?.id]}>
                  {(one) => ('name' in one ? <Heading column={one} width={widths?.get(one.id)} most={most[one.id]} isNarrow={isNarrow} isMenuOpen={headingMenu?.id === one.id} /> : one.id === TICK ? (
                    <Column id={TICK} width={TICK_WIDTH} minWidth={TICK_WIDTH} className="table-heading" data-stays>
                      <span className="unseen">Select</span>
                      <Hands onState={(state) => { hands.current = state }} onResizing={onResizing} />
                    </Column>
                  ) : (
                    <Column id={ADD} width={40} minWidth={40} className="table-heading table-add">
                      <IconButton icon="plus" size={28} label="Add a field" off={off} {...(onAddField && { onPress: onAddField })} />
                    </Column>
                  ))}
                </TableHeader>
                <TableBody items={lines} dependencies={[columns, headings.length]}>
                  {(line) => isHead(line) ? (
                    <Row id={line.id} className="table-group">
                      <Cell colSpan={headings.length} className="table-group-cell"><Head group={line} /></Cell>
                    </Row>
                  ) : (
                    <Row id={line.id} className="table-row" data-issue={line.id} columns={headings}>
                      {(one) => 'name' in one ? (
                        <Cell className="table-cell" data-column={one.id} data-side={one.side} {...(one.id === TITLE && { textValue: SILENT + line.title })}>
                          <Inside row={line} column={one} />
                        </Cell>
                      ) : (
                        <Cell className="table-cell" data-column={one.id}>{one.id === TICK && <Tick slot="selection" hideLabel label="Select" />}</Cell>
                      )}
                    </Row>
                  )}
                </TableBody>
              </Table>
            </Virtualizer>
          </ResizableTableContainer>
          {activeId !== null && activeWidth !== null && resizePillLeft !== null && (
            <span className="table-resize-pill" role="status" style={{ left: resizePillLeft }}>
              {Math.round(activeWidth)} px
            </span>
          )}
          {colDrag && (
            <>
              {colDrag.drop && <span className="table-col-drop" style={{ left: colDrag.drop.edgeX }} aria-hidden="true" />}
              <span className="table-col-ghost" style={{ left: colDrag.x, top: colDrag.y }} aria-hidden="true">
                <Grip />
                {colDrag.column.icon ? <Icon name={colDrag.column.icon} size={14} color="acc" /> : <Lead icon={colDrag.column.sign} size={14} />}
                <span><Words>{colDrag.column.name}</Words></span>
              </span>
              {colDrag.drop && (
                <span className="table-col-badge" role="status" style={{ left: colDrag.x, top: colDrag.y + 38 }}>
                  {colDrag.drop.place === 'before' ? `Before ${colDrag.drop.toName}` : `After ${colDrag.drop.toName}`}
                </span>
              )}
            </>
          )}
        </div>
        {menuColumn && headingMenu && (
          <HeadingMenu
            key={menuColumn.id}
            column={menuColumn}
            currentWidth={headingMenu.width}
            minWidth={menuColumn.id === TITLE ? (isNarrow ? LEAST.narrowTitle : LEAST.title) : LEAST.other}
            maxWidth={most[menuColumn.id]}
            sort={sort}
            canMoveLeft={movableColumns.findIndex(({ id }) => id === menuColumn.id) > 0}
            canMoveRight={movableColumns.findIndex(({ id }) => id === menuColumn.id) >= 0 && movableColumns.findIndex(({ id }) => id === menuColumn.id) < movableColumns.length - 1}
            anchor={{ get current() { return heading(menuColumn.id)?.closest<HTMLElement>('.table-heading') ?? heading(menuColumn.id) } }}
            returnTo={() => heading(menuColumn.id) ?? returnTo()}
            onSort={onSort}
            onMove={(direction) => {
              const index = movableColumns.findIndex(({ id }) => id === menuColumn.id)
              const neighbor = movableColumns[index + (direction === 'left' ? -1 : 1)]
              if (!neighbor) return
              onTable(withMoved(table, menuColumn.id, neighbor.id, direction === 'left' ? 'before' : 'after', fields))
              requestAnimationFrame(() => { heading(menuColumn.id)?.focus() })
            }}
            onWidth={(nextWidth) => {
              onTable(withWidth(table, menuColumn.id, nextWidth))
              setHeadingMenu((now) => (now ? { ...now, width: nextWidth } : null))
            }}
            onResetWidth={() => {
              onTable(withoutWidth(table, menuColumn.id))
              setHeadingMenu((now) => (now ? { ...now, width: isNarrow ? (menuColumn.narrow ?? menuColumn.width) : menuColumn.width } : null))
            }}
            onHide={() => {
              const index = movableColumns.findIndex(({ id }) => id === menuColumn.id)
              const nextFocus = movableColumns[index + 1]?.id ?? movableColumns[index - 1]?.id ?? TITLE
              onTable(withColumn(table, menuColumn.id, false, fields))
              requestAnimationFrame(() => { heading(nextFocus)?.focus() })
            }}
            onClose={() => { setHeadingMenu(null) }}
          />
        )}
        {open && !open.goes && openRow && openColumn && isBeside && (
          <Editor
            key={cellKey({ row: open.id, column: open.column })}
            row={openRow}
            column={openColumn}
            known={known}
            all={its.rows}
            today={today}
            off={off}
            find={() => find({ row: open.id, column: open.column })}
            returnTo={returnTo}
            rows={rowsOf(open.id, chosen, rows, openColumn)}
            onSave={(...how) => save({ id: open.id, column: open.column }, ...how)}
            onClose={(way) => {
              const from = { id: open.id, column: open.column }
              setOpen((now) => (now?.id === from.id && now.column === from.column ? (way ? { ...now, goes: way } : null) : now))
            }}
            {...(openColumn.own && props.onAddChoice && { onAddChoice: props.onAddChoice })}
          />
        )}
        {whoRow && (
          <Popup
            label={`Claim on ${whoRow.id}`}
            anchor={{ get current() { return find({ row: whoRow.id, column: 'who' }) } }}
            isOpen
            side="bottom start"
            width={344}
            returnTo={() => find({ row: whoRow.id, column: 'who' }) ?? returnTo()}
            onOpenChange={(isOpen) => {
              if (!isOpen) setWhoOpen(null)
            }}
          >
            <div className="table-who-pop">
              {whoRow.claim
                ? <Face name={whoRow.claim.crew} known={known} size={28} />
                : <span className="table-who-nobody"><Icon name="nobody" size={20} color="mut" /></span>}
              <div className="table-who-words">
                <strong>
                  {whoRow.claim
                    ? (whoRow.claim.kind === 'check' ? `${whoName(whoRow.claim.crew)} is checking ${whoRow.id}` : `${whoRow.id} claimed by ${whoName(whoRow.claim.crew)}`)
                    : `${whoRow.id} is unclaimed`}
                </strong>
                <span className="table-who-note">Open the issue to change the claim.</span>
              </div>
              <Button
                size="small"
                onPress={() => {
                  setWhoOpen(null)
                  onOpenIssue(whoRow.id)
                }}
              >
                Open {whoRow.id}
              </Button>
            </div>
          </Popup>
        )}
        {asks}
        {!isNarrow && (
          <p className="table-foot">
            {open ?? pending ? (
              <>
                <span><Keys press={['Enter']} silent /><span className="unseen">Enter </span>saves and goes down</span>
                <span><Keys press={['Tab']} silent /><span className="unseen">Tab </span>saves and goes right</span>
                <span><Keys press={['Esc']} silent /><span className="unseen">Escape </span>leaves it as it was</span>
              </>
            ) : <span>Press a heading to sort, move, resize or hide it. Press the pencil or <Keys press={['Enter']} silent /><span className="unseen">Enter </span>to rename a title.</span>}
            <span className="table-count">{isChoosing ? `${String(rows.filter(({ id }) => chosen.has(id)).length)} of ${String(count)} picked` : issues(count)}</span>
          </p>
        )}
        <p ref={saidRef} className="unseen" role="status" />
      </InTable>
      </RenameTitle>
    </Look>
  )
}

/** Hands out what React Aria knows of the table: where the focus is, and which column is being
    resized. It is only to be had inside, and the first heading is always drawn. */
function Hands({ onState, onResizing }: { onState: (state: TableState<unknown> | null) => void; onResizing: (column: string | null) => void }) {
  const state = use(TableStateContext)
  const resize = use(TableColumnResizeStateContext)
  useLayoutEffect(() => {
    onState(state)
    onResizing(resize?.resizingColumn == null ? null : String(resize.resizingColumn))
  })
  return null
}

/** How wide it is. Before it was looked at, as wide as anything. */
function useWidth(box: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(Infinity)
  useLayoutEffect(() => {
    if (!box.current) return
    const watching = new ResizeObserver(([one]) => {
      if (one) setWidth(Math.round(one.contentRect.width))
    })
    watching.observe(box.current)
    return () => {
      watching.disconnect()
    }
  }, [box])
  return width
}

/** Says to the styles how wide the columns are that stay at the left, so that a cell that gets the
    focus scrolls out from behind them. The title takes what the others leave, so only the page
    knows it. It stands in the last one of them. */
function HowWide() {
  const here = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const place = here.current?.closest<HTMLElement>('.table-place')
    if (!place) return
    const all = [...place.querySelectorAll<HTMLElement>('[data-stays]')]
    const watching = new ResizeObserver(() => {
      place.style.setProperty('--table-stays', `${String(all.reduce((sum, one) => sum + one.offsetWidth, 0))}px`)
    })
    for (const one of all) watching.observe(one)
    return () => {
      watching.disconnect()
    }
  }, [])
  return <span ref={here} hidden />
}

function Heading({ column: { id, name, icon, width, narrow = width, side, chosen }, width: now, most, isNarrow, isMenuOpen }: { column: ShownColumn; width: ColumnSize | undefined; most: number | undefined; isNarrow: boolean; isMenuOpen: boolean }) {
  const isTitle = id === TITLE
  return (
    <Column
      id={id}
      isRowHeader={isTitle}
      allowsSorting
      className="table-heading"
      data-side={side}
      data-takes-press
      data-menu-open={isMenuOpen || undefined}
      data-stays={stays.includes(id) || undefined}
      width={now ?? chosen ?? (isTitle ? '1fr' : isNarrow ? narrow : width)}
      {...(most !== undefined && { maxWidth: most })}
      minWidth={isTitle ? (isNarrow ? LEAST.narrowTitle : LEAST.title) : LEAST.other}
    >
      {({ sortDirection }) => (
        <>
          {/* It takes the focus, as React Aria's own example has it: a press or Enter opens its column menu. */}
          <span className="table-name" tabIndex={-1} title={name} data-heading={id} aria-expanded={isMenuOpen || undefined}>
            {icon && <Icon name={icon} size={14} color="acc" />}
            <span className="table-words"><Words>{name}</Words></span>
            {sortDirection && <span className="table-arrow" data-to={sortDirection}><Icon name="chevron" size={13} /></span>}
          </span>
          {isTitle && <HowWide key={String(isNarrow)} />}
          <ColumnResizer className="table-resizer" data-resizer={id} aria-label={`Width of ${name}`} />
        </>
      )}
    </Column>
  )
}

/** The head of a group, with what its numbers are together. */
function Head({ group }: { group: Group }) {
  const { known } = use(Look)
  const { isFolded, onFold, columns } = useInTable()
  const isOpen = !isFolded(group.id)
  const sums = columns.flatMap(({ name, sum, addsUp }) => {
    const all = sum && addsUp?.(known, group.rows) !== false ? sumOf(group.rows, sum) : null
    return all === null ? [] : `${inNumbers(all)} ${inSentence(name)}`
  })
  return (
    <div className="table-group-inside">
      <span className="table-fold" data-open={isOpen || undefined}>
        <IconButton
          icon="chevron" size={26} iconSize={13} aria-expanded={isOpen}
          label={`${isOpen ? 'Fold' : 'Open'} ${groupHead(group.of, known).title}`}
          onPress={() => {
            onFold(group.id)
          }}
        />
      </span>
      <GroupHead group={group} known={known} />
      {sums.length > 0 && <span className="table-sums"><Words>{sums.join(', ')}</Words></span>}
    </div>
  )
}

/** The table leaves the arrow keys, Home and Tab alone while something is typed in one of its
    cells. That is what React Aria has this for. */
function KeysAreTheField() {
  const state = use(TableStateContext)
  const setOff = useEffectEvent((isOff: boolean) => {
    state?.setKeyboardNavigationDisabled(isOff)
  })
  useLayoutEffect(() => {
    setOff(true)
    return () => {
      setOff(false)
    }
  }, [])
  return null
}

function Inside({ row: its, column }: { row: IssueRow; column: ShownColumn }) {
  const { open, pending, onOpen, onSave, onDone, onLeaving, props: { drafts }, rows, chosen, off } = useInTable()
  const { change } = column
  const isOpen = open?.id === its.id && open.column === column.id && !open.goes
  const isAsked = pending?.id === its.id && pending.column === column.id
  const row = isAsked ? pending.row : its
  if (change?.as === 'yes_no') {
    return (
      <>
        <Tick
          hideLabel label={`${column.name}, ${row.id}`} off={off} isSelected={change.value(row) === true}
          onChange={() => {
            onOpen(row.id, column.id)
          }}
        />
        {isAsked && <span className="table-frame" />}
      </>
    )
  }
  if (isOpen && change && (change.as === 'text' || change.as === 'number' || change.as === 'link')) {
    return (
      <div className="table-inside" data-open>
        <KeysAreTheField />
        <Typed
          key={cellKey({ row: row.id, column: column.id })}
          {...{ row, change, drafts, off, onLeaving }}
          rows={rowsOf(row.id, chosen, rows, column)}
          column={column}
          onSave={(...how) => onSave({ id: row.id, column: column.id }, ...how)}
          onClose={(way) => {
            onDone({ row: row.id, column: column.id }, way)
          }}
        />
      </div>
    )
  }
  const isEmpty = change?.as === 'one' && column.own !== undefined && change.value(row, { teams: [], projects: [], labels: [], crew: [] }) === null
  return (
    <div className="table-inside" data-open={isOpen || isAsked || undefined}>
      {isOpen && isEmpty ? <span className="table-none">Pick one</span> : <column.Cell row={row} column={column} />}
    </div>
  )
}

/** The widths while somebody drags the edge of a heading. After that only the one whose edge
    was dragged is kept: the title goes on taking what the others leave. */
export function useWidths({ onWidth }: { onWidth: (id: string, width: number) => void }) {
  const [widths, setWidths] = useState<ReadonlyMap<string, ColumnSize> | null>(null)
  const [live, setLive] = useState<{ id: string; width: number } | null>(null)
  const active = useRef<string | null>(null)
  const began = useRef<ReadonlyMap<string, ColumnSize>>(new Map())
  const all = (sizes: ReadonlyMap<string | number, ColumnSize>) => new Map([...sizes].map(([key, size]) => [String(key), size]))
  return {
    widths,
    activeId: live?.id ?? null,
    activeWidth: live?.width ?? null,
    onResizing: (id: string | null) => {
      if (id !== null) active.current = id
    },
    resizing: {
      onResizeStart: (sizes: Map<string | number, ColumnSize>) => {
        const mapped = all(sizes)
        began.current = mapped
        const id = active.current
        const now = id === null ? undefined : mapped.get(id)
        if (id !== null && typeof now === 'number') setLive({ id, width: now })
      },
      onResize: (sizes: Map<string | number, ColumnSize>) => {
        const mapped = all(sizes)
        setWidths(mapped)
        const id = active.current
        const now = id === null ? undefined : mapped.get(id)
        if (id !== null && typeof now === 'number') setLive({ id, width: now })
      },
      onResizeEnd: (sizes: Map<string | number, ColumnSize>) => {
        const id = active.current
        const now = id === null ? undefined : all(sizes).get(id)
        if (id !== null && typeof now === 'number' && now !== began.current.get(id)) onWidth(id, Math.round(now))
        active.current = null
        setWidths(null)
        setLive(null)
      },
    },
  }
}

interface InPlaceProps {
  box: RefObject<HTMLElement | null>
  /** Says to VoiceOver what happened. */
  say: (what: string) => void
  lines: readonly Line[]
  rows: readonly IssueRow[]
  groups: readonly Group[]
  known: ShownIssues['known']
  whereIs: (id: string) => string
  rowHeight: number
  /** The row with an open cell, or the one that is asked about: the focus isn't in it. */
  openId: string | undefined
}

/** The row that somebody is in stays where it is on the screen while rows come, go or move
    around it, and also if it moves itself. What happened to it is said. */
function useInPlace({ box, say, lines, rows, groups, known, whereIs, rowHeight, openId }: InPlaceProps) {
  const before = useRef({ lines, groups })
  const again = useRef(0)
  const look = useEffectEvent(() => {
    const was = before.current
    before.current = { lines, groups }
    if (was.lines === lines) return
    const has = document.activeElement?.closest<HTMLElement>('[data-issue]')
    const id = openId ?? (has && box.current?.contains(has) ? has.dataset['issue'] : undefined)
    if (id === undefined) return
    const [from, to] = [was.lines, lines].map((all) => all.findIndex((line) => line.id === id))
    const scroller = box.current?.querySelector('[role=grid]')
    if (from === undefined || to === undefined || from < 0) return
    if (!rows.some((row) => row.id === id)) {
      say(whereIs(id))
      return
    }
    const group = (all: readonly Group[]) => all.find((one) => one.rows.some((row) => row.id === id))
    const now = group(groups)
    if (now && group(was.groups)?.id !== now.id) say(`${id} is in ${groupHead(now.of, known).title} now.`)
    if (!scroller) return
    const top = from * rowHeight - scroller.scrollTop
    const isInSight = top >= -rowHeight && top < scroller.clientHeight
    if (!isInSight || from === to) return
    const wanted = scroller.scrollTop + (to - from) * rowHeight
    scroller.scrollTop = wanted
    // The table gets its new height right after this, and until then it ends where it did.
    if (Math.abs(scroller.scrollTop - wanted) > 1) {
      cancelAnimationFrame(again.current)
      again.current = requestAnimationFrame(() => { scroller.scrollTop = wanted })
    }
  })
  useLayoutEffect(() => {
    look()
  }, [lines])
}
