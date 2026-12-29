import { use, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Input } from 'react-aria-components/Input'
import { Cell, Column, Row, Table, TableBody, TableHeader, TableStateContext } from 'react-aria-components/Table'
import { TableLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { isComposing } from '../../parts/composing.ts'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import type { CellChange } from './made-of.ts'

const HIGH = 34
/** The first column names a row, and React Aria calls its cells by another role. */
const CELL = '[role=gridcell], [role=rowheader]'
/** How wide a column has to be for a text of so many letters, about. A longer one ends with "…",
    and all of it is read by whoever points at it or writes in it. */
const wideFor = (letters: number) => Math.min(340, Math.max(110, 26 + letters * 9))

/** What stands in each cell now: the file, with what was changed here put over it. The last change
    of a cell counts. */
export function changedCells(changes: readonly CellChange[]): ReadonlyMap<string, string> {
  return new Map(changes.map(({ row, column, to }) => [`${String(row)}:${String(column)}`, to]))
}

interface GridProps {
  name: string
  heading: readonly string[]
  rows: readonly (readonly string[])[]
  changes: readonly CellChange[]
  /** All that is changed now. It comes with each letter, so that none of them is only in a field. */
  onChanges: (changes: readonly CellChange[]) => void
  off?: string | undefined
}

/** The cell that is being written in, and with what it began: a letter that was typed takes the
    place of what was there. */
interface At {
  row: number
  column: number
  begins: string | null
  /** What was changed before. The whole table is drawn from it while somebody writes: only their
      cell has other words then, and a long table would take its time with each letter. */
  before: readonly CellChange[]
}

/** A table to write in. The arrow keys go from cell to cell, Enter or a letter begins to write, Enter
    and Tab go on, and Esc leaves the cell as it was. It draws only what is in sight. */
export function Grid({ name, heading, rows, changes: all, onChanges, off }: GridProps) {
  const [at, setAt] = useState<At | null>(null)
  const changes = at?.before ?? all
  const around = useRef<HTMLDivElement>(null)
  /** The cell that has the focus once nobody writes in it any more. */
  const next = useRef<string | null>(null)
  const cells = useMemo(() => changedCells(changes), [changes])
  const written = useMemo(() => new Set(changes.filter(({ row, column, to }) => (rows[row]?.[column] ?? '') !== to).map(({ row }) => row)), [changes, rows])
  const { wide, columns } = useMemo(() => {
    // The longest row says how many columns there are. How wide they are goes by the first rows, or
    // it would take a while in a long table.
    const count = rows.reduce((most, row) => Math.max(most, row.length), heading.length)
    const first = [heading, ...rows.slice(0, 200)]
    return {
      wide: count,
      columns: Array.from({ length: count }, (_, id) => ({ id, name: heading[id] ?? '', least: wideFor(Math.max(...first.map((row) => row[id]?.length ?? 0))) })),
    }
  }, [heading, rows])
  const lines = useMemo(() => rows.map((_, id) => ({ id })), [rows])
  const valueOf = (row: number, column: number) => cells.get(`${String(row)}:${String(column)}`) ?? rows[row]?.[column] ?? ''
  const cellAt = (row: number, column: number) => around.current?.querySelector<HTMLElement>(`[data-cell="${String(row)}:${String(column)}"]`)?.closest<HTMLElement>(CELL)
  useLayoutEffect(() => {
    if (at !== null || next.current === null) return
    const [row = 0, column = 0] = next.current.split(':').map(Number)
    next.current = null
    cellAt(row, column)?.focus()
  }, [at])
  const begin = (row: number, column: number, begins: string | null) => {
    if (off !== undefined) return
    setAt({ row, column, begins, before: all })
    if (begins !== null && begins !== valueOf(row, column)) onChanges([...all, { row, column, to: begins }])
  }
  /** What stands in the cell now, letter by letter. `null`: what stood there before. */
  const write = (to: string | null) => {
    if (!at) return
    const { row, column, before } = at
    onChanges(to === null || to === valueOf(row, column) ? before : [...before, { row, column, to }])
  }
  /** Ends the writing, and goes on to another cell. */
  const end = ([down, right]: readonly [number, number]) => {
    if (!at) return
    const { row, column } = at
    const [nextRow, nextColumn] = [Math.min(rows.length - 1, row + down), column + right]
    const isOver = nextColumn < 0 || nextColumn >= wide
    next.current = isOver ? `${String(row)}:${String(column)}` : `${String(nextRow)}:${String(nextColumn)}`
    setAt(null)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (at !== null || !(event.target instanceof Element)) return
    const its = event.target.closest(CELL)?.querySelector<HTMLElement>('[data-cell]')?.dataset['cell']
    if (its === undefined) return
    const [row = 0, column = 0] = its.split(':').map(Number)
    const isLetter = event.key.length === 1 && !event.metaKey && !event.ctrlKey && event.key !== ' '
    if (event.key !== 'Enter' && event.key !== 'F2' && event.key !== 'Backspace' && !isLetter) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Backspace') {
      if (off === undefined && valueOf(row, column) !== '') onChanges([...all, { row, column, to: '' }])
      return
    }
    begin(row, column, isLetter ? event.key : null)
  }
  return (
    <div ref={around} className="grid-around" onKeyDownCapture={onKeyDown}>
      <Virtualizer layout={TableLayout} layoutOptions={{ rowHeight: HIGH, headingHeight: HIGH }}>
        <Table aria-label={name} className="grid" data-place={`table-${name}`}>
          <TableHeader>
            {/* The number of a row names it, and what stands first in it says more. */}
            <Column id="number" width={44} minWidth={44} className="grid-number"><span className="unseen">Row</span></Column>
            <>
              {columns.map((column) => (
                <Column key={column.id} id={`c${String(column.id)}`} isRowHeader={column.id === 0} minWidth={column.least} className="grid-heading">
                  <Words>{column.name}</Words>
                </Column>
              ))}
            </>
          </TableHeader>
          <TableBody items={lines} dependencies={[cells, at, columns, off]}>
            {({ id: row }) => (
              <Row id={row} textValue={valueOf(row, 0)} className="grid-row" data-written={written.has(row) || undefined}>
                <Cell className="grid-number">{row + 1}</Cell>
                <>
                  {columns.map(({ id: column, name: called }) => (
                    <Cell key={column} className="grid-cell" textValue={valueOf(row, column)}>
                      <span
                        data-cell={`${String(row)}:${String(column)}`}
                        className="grid-words"
                        onDoubleClick={() => {
                          begin(row, column, null)
                        }}
                      >
                        {at?.row === row && at.column === column ? (
                          <Writes
                            label={`${called === '' ? `Column ${String(column + 1)}` : called}, ${valueOf(row, 0) || `row ${String(row + 1)}`}`}
                            begins={at.begins ?? valueOf(row, column)}
                            onText={write}
                            onEnd={end}
                          />
                        ) : (
                          <Title lines={1}>{valueOf(row, column)}</Title>
                        )}
                      </span>
                    </Cell>
                  ))}
                </>
              </Row>
            )}
          </TableBody>
        </Table>
      </Virtualizer>
    </div>
  )
}

interface WritesProps {
  label: string
  begins: string
  /** `null`: the cell gets back what stood in it. */
  onText: (text: string | null) => void
  onEnd: (goes: readonly [number, number]) => void
}

/** The cell that is being written in. Meanwhile the arrow keys are its own, and not the table's. */
function Writes({ label, begins, onText, onEnd }: WritesProps): ReactNode {
  const [text, setText] = useState(begins)
  const state = use(TableStateContext)
  const field = useRef<HTMLInputElement>(null)
  const isOver = useRef(false)
  useLayoutEffect(() => {
    state?.setKeyboardNavigationDisabled(true)
    const { current: its } = field
    its?.focus()
    its?.setSelectionRange(its.value.length, its.value.length)
    return () => {
      state?.setKeyboardNavigationDisabled(false)
    }
    // Once, when the writing begins: the state of the table is another object with each draw.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const end = (goes: readonly [number, number]) => {
    if (isOver.current) return
    isOver.current = true
    onEnd(goes)
  }
  return (
    <Input
      ref={field}
      aria-label={label}
      className="grid-field"
      value={text}
      onChange={({ target }) => {
        setText(target.value)
        onText(target.value)
      }}
      onBlur={() => {
        end([0, 0])
      }}
      onKeyDown={(event) => {
        // Nothing of what is typed here is for the table around it, but ⌘S is for the file.
        if (event.metaKey || event.ctrlKey) {
          if (event.key.toLowerCase() === 's') end([0, 0])
          return
        }
        event.stopPropagation()
        if (isComposing(event)) return
        const goes = { Enter: [event.shiftKey ? -1 : 1, 0], Tab: [0, event.shiftKey ? -1 : 1], Escape: [0, 0] }[event.key]
        if (!goes) return
        event.preventDefault()
        if (event.key === 'Escape') onText(null)
        end(goes as [number, number])
      }}
    />
  )
}
