import { use, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Input } from 'react-aria-components/Input'
import { Cell, Column, Row, Table, TableBody, TableHeader, TableStateContext } from 'react-aria-components/Table'
import { TableLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { restKeys } from '../../parts/hanging.ts'
import { useLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff, useOff } from '../../parts/off.tsx'
import { Title } from '../../parts/title.tsx'
import type { CellChange } from './made-of.ts'
import { isSame, linesOf, placed, placeOf, rowAt, unsaved, writtenIn, type Rows } from './rows.ts'

const HIGH = 34
/** The first column names a row, and React Aria calls its cells by another role. */
const CELL = '[role=gridcell], [role=rowheader]'
/** How wide a column has to be for a text of so many letters, about. A longer one ends with "…",
    and all of it is read by whoever points at it or writes in it. */
const wideFor = (letters: number) => Math.min(340, Math.max(110, 26 + letters * 9))

/** So many rows down, and so many columns to the right. */
type Goes = readonly [number, number]

interface GridProps {
  name: string
  heading: readonly string[]
  rows: Rows
  changes: readonly CellChange[]
  /** All that is changed now. It comes with each letter, so that none of them is only in a field. */
  onChanges: (changes: readonly CellChange[]) => void
  off?: string | undefined
}

/** The cell that is being written in. */
interface At {
  /** Of the change that comes of it. */
  id: number
  /** The line of the screen, and not the number of the row: that can be another one by now. */
  line: number
  column: number
  /** What it begins with: a letter that was typed takes the place of what was there. */
  begins: string | null
}

/** A table to write in. The arrow keys go from cell to cell, Enter or a letter begins to write, Enter
    and Tab go on, and Esc leaves the cell as it was. It draws only what is in sight. */
export function Grid({ name, heading, rows, changes: all, onChanges, off: given }: GridProps) {
  const allOff = use(AllOff)
  const off = given ?? allOff
  const [at, setAt] = useState<At | null>(null)
  const [lines, setLines] = useState(() => linesOf(rows))
  /** The number of the row that is being written in, before the table became another one. */
  const [rowBefore, setRowBefore] = useState(0)
  // While somebody writes, the table is drawn from all but their own change: with each letter only
  // their cell has other words, and a long table would take its time.
  const others = at === null ? all : all.filter(({ id }) => id !== at.id)
  const [changes, setChanges] = useState(others)
  if (lines.rows !== rows) {
    const own = at === null ? null : { row: lines.ids.indexOf(at.line), column: at.column }
    if (own) setRowBefore(own.row)
    // The changes are still those of the table as it was. Whatever was saved of them is gone from `all`.
    setLines(linesOf(rows, lines, writtenIn(lines.rows, changes, own)))
  }
  if (changes.length !== others.length || changes.some((one, i) => !isSame(one, others[i]))) setChanges(others)
  const mine = at === null ? undefined : all.find(({ id }) => id === at.id)
  const row = at === null ? -1 : lines.ids.indexOf(at.line)
  /** Somebody else took the row away that is being written in, or changed it, or the change stands in
      another row than the field. What was typed is one of the changes, and nobody can go on writing
      it here. */
  const isLost = at !== null && lines.rows === rows && (row < 0 || (mine !== undefined && placeOf(rows, mine.row) !== row))
  /** The cell that stands there now, once one was closed for that. */
  const [closed, setClosed] = useState<{ cell: string } | null>(null)
  if (isLost) {
    setClosed({ cell: `${String(Math.max(0, Math.min(rows.length - 1, row < 0 ? rowBefore : row)))}:${String(at.column)}` })
    setAt(null)
  }
  const around = useRef<HTMLDivElement>(null)
  /** Where the focus goes once nobody writes any more: `to`, or `from` if that isn't drawn. */
  const next = useRef<{ to: string; from: string; isByKey: boolean } | null>(null)
  /** The highest number that a change of this table had. */
  const last = useRef(0)
  const { cells } = useMemo(() => placed(rows, changes), [rows, changes])
  const written = useMemo(() => new Set(unsaved(rows, changes).map((one) => one.row)), [rows, changes])
  /** The row that somebody writes in has its bar with the first letter. */
  const isWrittenNow = at !== null && (written.has(row) || (mine !== undefined && unsaved(rows, [mine]).length > 0))
  const { wide, columns } = useMemo(() => {
    // The longest row says how many columns there are. How wide they are goes by the first rows, or
    // it would take a while in a long table.
    const count = rows.reduce((most, one) => Math.max(most, one.length), heading.length)
    const first = [heading, ...rows.slice(0, 200)]
    return {
      wide: count,
      columns: Array.from({ length: count }, (_, id) => ({ id, name: heading[id] ?? '', least: wideFor(Math.max(...first.map((one) => one[id]?.length ?? 0))) })),
    }
  }, [heading, rows])
  // Not the number alone: React Aria takes a row called 0 for none, and lets go of it when it
  // scrolls out of sight, with the field that somebody writes in.
  const shown = useMemo(() => lines.ids.map((line, i) => ({ id: `r${String(line)}`, row: i })), [lines])
  const lineKeys = useMemo(() => [{ id: name, keys: shown.map(({ id }) => id) }], [name, shown])
  useLines({ around, shown: lineKeys, isOwn: () => false })
  const valueOf = (one: number, column: number) => cells.get(`${String(one)}:${String(column)}`)?.to ?? rows[one]?.[column] ?? ''
  useLayoutEffect(() => {
    if (at !== null || next.current === null) return
    const { to, from, isByKey } = next.current
    next.current = null
    const cellAt = (cell: string) => around.current?.querySelector<HTMLElement>(`[data-cell="${cell}"]`)?.closest<HTMLElement>(CELL)
    const focus = () => (cellAt(to) ?? cellAt(from))?.focus()
    if (isByKey) focus()
    // Whoever went somewhere else is there a moment later, and stays there.
    else requestAnimationFrame(() => { if (document.activeElement === null || document.activeElement === document.body) focus() })
  }, [at])
  useLayoutEffect(() => {
    if (!closed) return
    // Nobody here closed it, and somebody may be in the middle of a word.
    restKeys()
    around.current?.querySelector<HTMLElement>(`[data-cell="${closed.cell}"]`)?.closest<HTMLElement>(CELL)?.focus()
  }, [closed])
  const nextId = () => {
    last.current = all.reduce((most, { id }) => Math.max(most, id), last.current) + 1
    return last.current
  }
  const begin = (one: number, column: number, begins: string | null) => {
    const line = lines.ids[one]
    if (off !== undefined || line === undefined) return
    const id = nextId()
    setAt({ id, line, column, begins })
    if (begins !== null && begins !== valueOf(one, column)) onChanges([...all, { id, row: rowAt(rows, one), column, to: begins }])
  }
  /** What stands in the cell now, letter by letter. `null`: what stood there before. */
  const write = (to: string | null) => {
    if (!at || isLost || off !== undefined) return
    const { id, column } = at
    onChanges(to === null || to === valueOf(row, column) ? others : [...others, { id, row: mine?.row ?? rowAt(rows, row), column, to }])
  }
  /** Ends the writing, and goes on to another cell. `null`: somebody went away from the cell. */
  const end = (goes: Goes | null) => {
    if (!at || isLost) return
    const [down, right] = goes ?? [0, 0]
    const within = (to: number, count: number) => Math.max(0, Math.min(count - 1, to))
    next.current = { to: `${String(within(row + down, rows.length))}:${String(within(at.column + right, wide))}`, from: `${String(row)}:${String(at.column)}`, isByKey: goes !== null }
    setAt(null)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (at !== null || !(event.target instanceof Element)) return
    const its = event.target.closest(CELL)?.querySelector<HTMLElement>('[data-cell]')?.dataset['cell']
    if (its === undefined) return
    const [one = 0, column = 0] = its.split(':').map(Number)
    const isLetter = event.key.length === 1 && !event.metaKey && !event.ctrlKey && event.key !== ' '
    if (event.key !== 'Enter' && event.key !== 'F2' && event.key !== 'Backspace' && !isLetter) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Backspace') {
      if (off === undefined && valueOf(one, column) !== '') onChanges([...all, { id: nextId(), row: rowAt(rows, one), column, to: '' }])
      return
    }
    begin(one, column, isLetter ? event.key : null)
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
          <TableBody items={shown} dependencies={[cells, at, row, columns, off, isWrittenNow, written]}>
            {({ id, row: one }) => (
              <Row id={id} textValue={valueOf(one, 0)} className="grid-row" data-written={(at !== null && one === row ? isWrittenNow : written.has(one)) || undefined}>
                <Cell className="grid-number">{one + 1}</Cell>
                <>
                  {columns.map(({ id: column, name: called }) => (
                    <Cell key={column} className="grid-cell" textValue={valueOf(one, column)}>
                      <span
                        data-cell={`${String(one)}:${String(column)}`}
                        className="grid-words"
                        onDoubleClick={() => {
                          begin(one, column, null)
                        }}
                      >
                        {at?.column === column && one === row ? (
                          <Writes
                            label={`${called === '' ? `Column ${String(column + 1)}` : called}, ${valueOf(one, 0) || `row ${String(one + 1)}`}`}
                            stands={valueOf(one, column)}
                            begins={at.begins}
                            onText={write}
                            onEnd={end}
                            off={off}
                          />
                        ) : (
                          <Title lines={1}>{valueOf(one, column)}</Title>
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
  /** What stands in the cell. It shows until somebody types. */
  stands: string
  begins: string | null
  /** `null`: the cell gets back what stood in it. */
  onText: (text: string | null) => void
  onEnd: (goes: Goes | null) => void
  off?: string | undefined
}

/** The cell that is being written in. Meanwhile the arrow keys are its own, and not the table's. */
function Writes({ label, stands, begins, onText, onEnd, off }: WritesProps): ReactNode {
  const [typed, setTyped] = useState(begins)
  const { isOff, whileOff, describedBy, why } = useOff(off)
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
  const end = (goes: Goes | null) => {
    if (isOver.current) return
    isOver.current = true
    onEnd(goes)
  }
  return (
    <>
      <Input
        {...whileOff}
        ref={field}
        aria-label={label}
        aria-describedby={describedBy}
        readOnly={isOff}
        className="grid-field"
        value={typed ?? stands}
        onChange={({ target }) => {
          if (isOff) return
          setTyped(target.value)
          onText(target.value)
        }}
        onBlur={() => {
          whileOff.onBlur?.()
          end(null)
        }}
        onKeyDown={(event) => {
          // Nothing of what is typed here is for the table around it, but ⌘S is for the file.
          if (event.metaKey || event.ctrlKey) {
            if (!isOff && event.key.toLowerCase() === 's') end([0, 0])
            return
          }
          event.stopPropagation()
          // Nothing can be written there, and Backspace is "one page back" to WebKit.
          if (isOff && event.key === 'Backspace') {
            event.preventDefault()
            return
          }
          // The Enter of an input method never gets here: web/src/parts/composing.ts.
          const back = event.shiftKey ? -1 : 1
          const goes = new Map<string, Goes>([['Enter', [back, 0]], ['Tab', [0, back]], ['Escape', [0, 0]]]).get(event.key)
          if (!goes) return
          event.preventDefault()
          if (event.key === 'Escape' && !isOff) onText(null)
          end(goes)
        }}
      />
      {why}
    </>
  )
}
