import { usePaneSize } from '../../parts/panes/active.ts'
import { Fragment, memo, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeSpot } from '../../wire/CodeSpot.ts'
import type { NotePlace } from '../../wire/NotePlace.ts'
import type { ReviewThread } from '../../wire/ReviewThread.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import { useMedia } from '../appearance/wear.ts'
import { beginningOf } from '../canvas/said.ts'
import { asOneLine } from '../said/folders.ts'
import { compare, folded, linesOf, named, type Line, type Row } from './compare.ts'
import { NoteBox, type Boxes } from './note-box.tsx'
import { useStays } from './stays.ts'

/** Old and new below one another, or side by side. */
export type Side = 'one' | 'two'

export interface LineRange {
  side?: Marked['side'] | undefined
  from: number
  to: number
}

export interface QuotedLines {
  side: Marked['side']
  from: number
  to: number
  code: string
}

/** Lines that somebody has marked, as a note keeps them. */
export type Marked = Pick<CodeSpot, 'side' | 'from' | 'to' | 'quote'>

/** The notes on the open file. This part only knows where they are, and draws what it is given. */
export interface NotesHere {
  /** Those whose lines are in the file. */
  places: readonly NotePlace[]
  sign: (note: number) => ReactNode
  /** The thread that is open. If its lines aren't on the page, it stands at the top. */
  open: { note: number; thread: ReactNode } | null
  boxes: Boxes
  /** Those whose lines are gone. They stand at the top. */
  lost: ReactNode
  /** A note that somebody is writing. */
  writing: { spot: Marked; form: ReactNode } | null
  /** What happens with marked lines, for a button: "Add note". */
  act: string
  onMark: (spot: Marked) => void
  off: string | undefined
}

export interface ThreadsHere {
  conversation?: string
  places: readonly ReviewThread[]
  draw: (places: readonly ReviewThread[]) => ReactNode
}

interface ChangesProps {
  threads?: ThreadsHere | undefined
  notes?: NotesHere | undefined
  path: string
  summary: ReactNode
  writer: string | undefined
  comparedWith: string
  file: CodeFile
  /** The name of the file, and what stands beside it. */
  head: (more: ReactNode) => ReactNode
  side: Side
  onSide: (side: Side) => void
  /** Keeps the focus here when the button that was pressed goes. */
  stay: () => void
  /** When set, shows "Quote in chat" and enables clicking/dragging lines to mark them. */
  onQuote?: ((quoted: QuotedLines) => void) | undefined
  /** Lines to unfold, highlight, and scroll to (e.g. after pressing a quote tag in chat). */
  highlightLines?: LineRange | undefined
  /** Forces unified view (used in narrow sidebars). */
  forceUnified?: boolean | undefined
}

/** So many rows are drawn at first, and with each "Show more lines". */
const ROWS = 400
/** So many letters of one line are shown at first, and colored. */
const LETTERS = 4096
/** Maximum lines included when quoting a file without marking specific lines. */
const MAX_WHOLE_QUOTE_LINES = 120
/** A note is about at most so many lines. The server says the same. */
const MAX_NOTE_LINES = 200
const many = (count: number) => count.toLocaleString('en-US')

/** The thread that is open, if there is one. */
export function OpenThread({ notes: { open, boxes } }: { notes: Pick<NotesHere, 'open' | 'boxes'> }) {
  return open && <NoteBox key={open.note} of={open.note} boxes={boxes}>{open.thread}</NoteBox>
}

/** A file can stop showing text while somebody is still writing. */
export function WithoutLines({ notes }: { notes: Pick<NotesHere, 'open' | 'boxes' | 'writing'> }) {
  return <>
    <OpenThread notes={notes} />
    {notes.writing && <NoteBox of="new" boxes={notes.boxes}>{notes.writing.form}</NoteBox>}
  </>
}

export function Changes({ file, head, stay, ...rest }: ChangesProps) {
  const [shown, show] = useState(false)
  const thread = rest.threads ? rest.threads.draw(rest.threads.places) : rest.notes && <WithoutLines notes={rest.notes} />
  if (file.kind === 'other') {
    return <>{head(null)}{thread}<Empty icon="file" title="No preview available">Open the folder in another app to see this file.</Empty></>
  }
  if (file.kind === 'picture') return <>{head(null)}{thread}{rest.summary}<Pictures file={file} /></>
  if (file.kind === 'generated' && !shown) {
    return (
      <>
        {head(null)}
        {thread}
        <Empty icon="file" title="Generated file" actions={<Button onPress={() => { stay(); show(true) }}>Show changes</Button>}>
          A tool wrote this file, so there’s usually nothing to review.
        </Empty>
      </>
    )
  }
  return <Text {...{ file, head, stay, ...rest }} />
}

function Pictures({ file: { before, now } }: { file: CodeFile }) {
  return (
    <div className="code-pictures" role="region" aria-label="Pictures" tabIndex={0}>
      {before !== null && <figure><figcaption>Before</figcaption><img src={before} alt="Before the change" /></figure>}
      {now !== null && <figure><figcaption>{before === null ? 'New picture' : 'After'}</figcaption><img src={now} alt="After the change" /></figure>}
    </div>
  )
}

/** Rows that are marked. `before` is said only side by side, where somebody marks the old lines. */
interface Range { start: number; end: number; side?: Marked['side'] | undefined }

/** Where the focus goes when what stood above the lines is gone. */
export const readingIn = (around: HTMLElement) => around.querySelector<HTMLElement>('.code-reading')

export function quoteFromRows(rows: readonly Row[], range: Range, texts: Record<Marked['side'], readonly string[]>): QuotedLines | null {
  const marked = markedIn(rows, range, texts)
  if (!marked) return null
  const { side, from, to, quote } = marked
  return { side, from, to, code: quote.lines }
}

const bare = (line: string) => line.replace(/\r?\n$/, '')
const sideOf = (row: Row, side: Marked['side']) => side === 'before' ? row.left?.before : (row.right ?? row.left)?.after

/** The rows of these lines, or nothing if none of them is shown. */
function rowsOf(rows: readonly Row[], { side, from, to }: Pick<Marked, 'side' | 'from' | 'to'>): Range | null {
  const isIn = (row: Row) => { const n = sideOf(row, side); return n !== undefined && n >= from && n <= to }
  const start = rows.findIndex(isIn)
  return start < 0 ? null : { start, end: rows.findLastIndex(isIn), side }
}

/** What a note keeps of marked rows: the lines as they are now, or if all of them are gone, as they were. */
function markedIn(rows: readonly Row[], { start, end, side: only }: Range, texts: Record<Marked['side'], readonly string[]>): Marked | null {
  const its = rows.slice(start, end + 1)
  for (const side of ['now', 'before'] as const) {
    if (only === 'before' && side === 'now') continue
    const numbers = its.map((row) => sideOf(row, side)).filter((n) => n !== undefined)
    const [from, to] = [numbers[0], numbers.at(-1)]
    if (from === undefined || to === undefined) continue
    return markedLines(side, from, to, texts[side])
  }
  return null
}

export function markedLines(side: Marked['side'], from: number, to: number, lines: readonly string[]): Marked {
  const piece = (a: number, b: number) => lines.slice(Math.max(0, a), b).map(bare).join('\n')
  return { side, from, to, quote: { lines: piece(from - 1, to), above: piece(from - 4, from - 1), below: piece(to, to + 3) } }
}

/** The marked lines of a note that isn't sent yet. The file can change while somebody writes. */
function stillAt({ side, from, to, quote }: Marked, texts: Record<Marked['side'], readonly string[]>): Marked | null {
  const [all, marked] = [texts[side].map(bare), quote.lines.split('\n')]
  let best: number | undefined
  for (let at = 0; at + marked.length <= all.length; at++) {
    if (marked.every((line, i) => all[at + i] === line) && (best === undefined || Math.abs(at + 1 - from) < Math.abs(best - from))) best = at + 1
  }
  return best === undefined ? null : { side, from: best, to: best + to - from, quote }
}

function quoteWholeFile(rows: readonly Row[], texts: Record<Marked['side'], readonly string[]>): QuotedLines | null {
  if (rows.length === 0) return null
  // Prefer the first changed region when the file is long.
  if (rows.length > MAX_WHOLE_QUOTE_LINES) {
    const firstChanged = rows.findIndex((row) => !row.isSame)
    const start = firstChanged >= 0 ? Math.max(0, firstChanged - 3) : 0
    return quoteFromRows(rows, { start, end: Math.min(rows.length - 1, start + MAX_WHOLE_QUOTE_LINES - 1) }, texts)
  }
  return quoteFromRows(rows, { start: 0, end: rows.length - 1 }, texts)
}

/** An old line number never identifies a line in the current file. Keep those threads
    with their own excerpts, as well as any beyond the end of a shortened file. */
function threadsIn(rows: readonly Row[], places: readonly ReviewThread[]) {
  const at = new Map<number, ReviewThread[]>()
  const unfolded = new Set<string>()
  const apart: ReviewThread[] = []
  for (const thread of places) {
    const { side, from, to } = thread
    const range = !thread.outdated && to !== null ? rowsOf(rows, { side, from: from ?? to, to }) : null
    const last = range && rows[range.end]
    if (!range || !last || sideOf(last, side) !== to) {
      apart.push(thread)
      continue
    }
    for (const row of rows.slice(range.start, range.end + 1)) unfolded.add(row.id)
    const group = at.get(range.end)
    if (group) group.push(thread)
    else at.set(range.end, [thread])
  }
  return { at, apart, unfolded }
}

function Text({ file: { before, now, cut }, head, side, onSide, stay, path, summary, writer, comparedWith, onQuote, highlightLines, forceUnified, notes, threads }: ChangesProps) {
  const canMark = onQuote !== undefined || notes !== undefined
  const pane = usePaneSize()
  const wideWindow = useMedia('(min-width: 1201px)')
  const wide = (pane ? pane.width >= 1201 : wideWindow) && !forceUnified
  const beside = wide && side === 'two'
  const [lines, setLines] = useState(() => named(now ?? ''))
  const [opened, open] = useState<ReadonlySet<string>>(new Set())
  const [most, more] = useState(ROWS)
  const next = lines.text === (now ?? '') ? lines : named(now ?? '', lines)
  const [edited, mark] = useState<number>()
  if (next !== lines) {
    // A save tells us which lines changed since the last one, never the editor’s caret.
    mark(next.names.findLastIndex((name) => name >= lines.next) + 1)
    setLines(next)
  }
  const color = /\.(?:rs|[cm]?[jt]sx?|swift|c|cpp|cc|h|hpp|m|mm|java|kt|cs|go|json|css|scala|dart)$/i.test(path)
  const { rows, added, removed, isGuess } = useMemo(() => compare(before ?? '', next, beside), [before, next, beside])

  // Track user-marked range (row indices) and highlightLines from a clicked chat quote tag.
  const highlightKey = highlightLines ? `${highlightLines.side ?? 'now'}-${String(highlightLines.from)}-${String(highlightLines.to)}` : ''
  const [marked, setMarked] = useState<Range & { anchor: number } | null>(null)
  const [dismissedHighlight, setDismissedHighlight] = useState<string>('')
  const [cursorRow, setCursorRow] = useState<number | null>(null)
  const draggingAnchor = useRef<{ rows: readonly Row[]; at: number; side: Marked['side'] | undefined } | null>(null)
  // Row numbers belong to one comparison. A save can put other lines at the same numbers.
  const [compared, setCompared] = useState(rows)
  if (compared !== rows) {
    setCompared(rows)
    setMarked(null)
    setCursorRow(null)
  }

  const highlightedRows = useMemo((): Range | null => {
    if (!highlightLines || dismissedHighlight === highlightKey) return null
    return rowsOf(rows, { ...highlightLines, side: highlightLines.side ?? 'now' })
  }, [highlightLines, highlightKey, dismissedHighlight, rows])

  const activeMark: Range & { anchor: number } | null = marked ?? (highlightedRows ? { ...highlightedRows, anchor: highlightedRows.start } : null)

  const texts = useMemo(() => ({ now: next.lines, before: linesOf(before ?? '') }), [next, before])
  const places = notes?.places
  const written = notes?.writing?.spot
  const noted = useMemo(() => {
    const at = new Map<number, Range>()
    for (const place of places ?? []) {
      const its = rowsOf(rows, place)
      if (its) at.set(place.note, its)
    }
    const still = written && stillAt(written, texts)
    return { at, written: still ? rowsOf(rows, still) : null }
  }, [places, written, rows, texts])
  const openRows = notes?.open ? noted.at.get(notes.open.note) ?? null : null
  const threadPlaces = threads?.places
  const discussions = useMemo(() => threadPlaces && threadsIn(rows, threadPlaces), [rows, threadPlaces])

  // Collapsing unchanged lines must leave selections, quoted lines and notes in sight.
  const effectiveOpened = useMemo(() => {
    const ranges = [marked, highlightedRows, noted.written, ...noted.at.values()].filter((range) => range !== null)
    if (ranges.length === 0 && !discussions?.unfolded.size) return opened
    const nextOpened = new Set(opened)
    discussions?.unfolded.forEach((id) => nextOpened.add(id))
    for (const { start, end } of ranges) for (const row of rows.slice(start, end + 1)) nextOpened.add(row.id)
    return nextOpened
  }, [opened, marked, highlightedRows, noted, rows, discussions])

  const pieces = useMemo(() => folded(rows, effectiveOpened), [rows, effectiveOpened])
  // What somebody opened or writes is shown however far down it is.
  const last = [openRows, noted.written].map((range) => range && rows[range.end]?.id).filter(Boolean)
  if (threads?.conversation && discussions) {
    for (const [index, group] of discussions.at) {
      if (group.some(({ id }) => id === threads.conversation)) last.push(rows[index]?.id)
    }
  }
  const least = last.length === 0 ? 0 : pieces.findLastIndex(({ id }) => last.includes(id)) + 1
  const shownPieces = Math.max(most, least)
  const rowIndexById = useMemo(() => new Map(rows.map((row, index) => [row.id, index])), [rows])
  const stays = useStays(pieces)

  // Scroll to highlighted lines only when a quote tag is explicitly opened (never on live disk refreshes).
  const scrolledHighlight = useRef('')
  useEffect(() => {
    if (!highlightKey || highlightKey === scrolledHighlight.current || !highlightedRows) return
    scrolledHighlight.current = highlightKey
    const target = stays.ref.current?.querySelector<HTMLElement>(`[data-row-index="${String(highlightedRows.start)}"]`)
    target?.scrollIntoView({ block: 'center' })
  }, [highlightKey, highlightedRows, stays.ref])

  // The same for a note that somebody opens. While lines come and go around it, nothing jumps.
  const openNote = notes?.open?.note
  const openStart = openRows?.start
  const scrolledNote = useRef<number>(undefined)
  useEffect(() => {
    if (openNote === scrolledNote.current) return
    if (openNote !== undefined && openStart === undefined) return
    scrolledNote.current = openNote
    if (openStart !== undefined) stays.ref.current?.querySelector(`[data-row-index="${String(openStart)}"]`)?.scrollIntoView({ block: 'center' })
  }, [openNote, openStart, stays.ref])

  useEffect(() => {
    const endDrag = () => { draggingAnchor.current = null }
    window.addEventListener('pointerup', endDrag)
    window.addEventListener('pointercancel', endDrag)
    return () => {
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
    }
  }, [])

  const clearMark = () => {
    setMarked(null)
    if (highlightKey) setDismissedHighlight(highlightKey)
  }

  const selectRange = (index: number, extend: boolean, side?: Marked['side']) => {
    if (!canMark) return
    setCursorRow(index)
    setMarked((prev) => {
      const isSameSide = prev?.side === side
      if (extend && prev && isSameSide) {
        return { start: Math.min(prev.anchor, index), end: Math.max(prev.anchor, index), anchor: prev.anchor, side }
      }
      if (!extend && prev && isSameSide && prev.start === index && prev.end === index) {
        if (highlightKey) setDismissedHighlight(highlightKey)
        return null
      }
      return { start: index, end: index, anchor: index, side }
    })
  }

  const onGutterPointerDown = (event: PointerEvent<HTMLSpanElement>, index: number, side?: Marked['side']) => {
    if (!canMark || event.button !== 0) return
    event.preventDefault()
    // So that the next key, such as N, is about these lines.
    if (notes) stays.ref.current?.focus({ preventScroll: true })
    const anchor = event.shiftKey && activeMark && activeMark.side === side ? activeMark.anchor : index
    draggingAnchor.current = { rows, at: anchor, side }
    setMarked({ start: Math.min(anchor, index), end: Math.max(anchor, index), anchor, side })
    setCursorRow(index)
  }

  const onRowPointerEnter = (index: number) => {
    if (draggingAnchor.current?.rows !== rows || !canMark) return
    const { at: anchor, side } = draggingAnchor.current
    setMarked({ start: Math.min(anchor, index), end: Math.max(anchor, index), anchor, side })
    setCursorRow(index)
  }

  const onCellClick = (event: MouseEvent<HTMLDivElement>, index: number, side?: Marked['side']) => {
    if (!canMark || (event.target as Element).closest('.code-gutter, button')) return
    // Do not hijack dragging across characters to copy text.
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed && !event.shiftKey) return
    if (event.shiftKey) sel?.removeAllRanges()
    selectRange(index, event.shiftKey, side)
  }

  const cursor = cursorRow !== null && rows[cursorRow] ? { start: cursorRow, end: cursorRow } : null
  const chosen = activeMark ?? cursor
  const forNote = notes && chosen ? markedIn(rows, chosen, texts) : null
  const isTooLong = forNote !== null && forNote.to - forNote.from >= MAX_NOTE_LINES
  const noteThem = () => {
    if (!notes || !forNote || isTooLong || notes.off !== undefined) return
    notes.onMark(forNote)
    clearMark()
  }

  const onReadingKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!canMark || !rows.length || event.target !== event.currentTarget) return
    if (event.key.toLowerCase() === 'n' && !event.metaKey && !event.ctrlKey && !event.altKey && forNote) {
      event.preventDefault()
      noteThem()
      return
    }
    if (event.key === ' ' && cursorRow !== null && rows[cursorRow]) {
      event.preventDefault()
      selectRange(cursorRow, false)
      return
    }
    if (event.key === 'Escape' && activeMark) {
      event.preventDefault()
      clearMark()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const delta = event.key === 'ArrowDown' ? 1 : -1
      const current = cursorRow ?? activeMark?.end ?? (delta > 0 ? -1 : rows.length)
      const nextIndex = Math.max(0, Math.min(rows.length - 1, current + delta))
      event.preventDefault()
      if (event.shiftKey) {
        const anchor = activeMark?.anchor ?? (rows[current] ? current : nextIndex)
        setMarked({ start: Math.min(anchor, nextIndex), end: Math.max(anchor, nextIndex), anchor, side: activeMark?.side })
      } else clearMark()
      setCursorRow(nextIndex)
      const row = rows[nextIndex]
      if (row && !stays.ref.current?.querySelector(`[data-row-index="${String(nextIndex)}"]`)) {
        open(new Set([...opened, row.id]))
        if (nextIndex >= most) more(nextIndex + ROWS)
      }
      requestAnimationFrame(() => {
        stays.ref.current?.querySelector('[data-cursor]')?.scrollIntoView({ block: 'nearest' })
      })
    }
  }

  const activeQuoted = activeMark ? quoteFromRows(rows, activeMark, texts) : null
  const handleQuote = () => {
    if (!onQuote) return
    const payload = activeQuoted ?? quoteWholeFile(rows, texts)
    if (!payload) return
    onQuote(payload)
    clearMark()
  }

  const markSummary = activeQuoted
    ? activeQuoted.from === activeQuoted.to
      ? `Line ${String(activeQuoted.from)}`
      : `Lines ${String(activeQuoted.from)} to ${String(activeQuoted.to)}`
    : null

  return (
    <>
      {head(
        <span className="code-head-right">
          <span className="code-counts">
            {forceUnified ? (
              <>
                <span aria-label={`${many(added)} added`}>+{many(added)}</span>{' '}
                <span aria-label={`${many(removed)} removed`}>−{many(removed)}</span>
              </>
            ) : (
              <>
                <span>{many(added)} added</span> <span>{many(removed)} removed</span>
              </>
            )}
          </span>
          {opened.size > 0 && (
            <Button size="snug" look="quiet" onPress={() => {
              stays.ref.current?.focus({ preventScroll: true })
              setCursorRow(null)
              open(new Set())
            }}>Collapse unchanged lines</Button>
          )}
          {onQuote && rows.length > 0 && (
            <Button size="snug" look="quiet" icon="comment" onPress={handleQuote}>
              Quote in chat
            </Button>
          )}
          {wide && (
            <Segments
              label="Comparison layout"
              choices={[{ id: 'one', name: 'Unified' }, { id: 'two', name: 'Side by side' }]}
              value={side}
              onChange={onSide}
            />
          )}
        </span>,
      )}
      {canMark && markSummary !== null && (
        <WhileHere className="scode-mark-bar" returnTo={readingIn}>
          <span>{markSummary}</span>
          {isTooLong && <small>Select up to {MAX_NOTE_LINES} lines.</small>}
          {notes && <Button size="snug" look={onQuote ? 'secondary' : 'primary'} icon="comment" keys="N" isDisabled={isTooLong} off={notes.off} onPress={noteThem}>{notes.act}</Button>}
          {onQuote && <Button size="snug" look="primary" icon="comment" onPress={handleQuote}>Quote in chat</Button>}
          <Button size="snug" look="quiet" onPress={clearMark}>Clear</Button>
        </WhileHere>
      )}
      {summary}
      {cut && <p className="code-message">Only the beginning is shown. Open the folder in another app to see the whole file.</p>}
      {isGuess && <p className="code-message">Too many lines changed to match them up. The old version appears first, followed by the new one.</p>}
      {!cut && rows.length > 0 && added + removed === 0 && <p className="code-message">The text didn’t change. The file may have a new name or new permissions.</p>}
      {beside && (
        <div className="code-columns">
          <div><strong>Before</strong> {comparedWith.replace(/^Compared with /, '')}</div>
          <div><strong>Now</strong> {many(added)} added, {many(removed)} removed</div>
        </div>
      )}
      <div
        className="code-reading"
        role="region"
        aria-label="Code"
        tabIndex={0}
        data-beside={beside || undefined}
        data-markable={canMark ? '' : undefined}
        {...stays}
        onKeyDown={onReadingKeyDown}
      >
        {rows.length === 0 && <p className="code-message">This file is empty.</p>}
        {notes?.lost}
        {discussions && discussions.apart.length > 0 && threads?.draw(discussions.apart)}
        {notes && !openRows && <OpenThread notes={notes} />}
        {notes?.writing && !noted.written && <NoteBox of="new" boxes={notes.boxes}>{notes.writing.form}</NoteBox>}
        {pieces.slice(0, shownPieces).map((piece) => {
          if ('folded' in piece) return (
            <div className="code-fold" key={piece.id} data-line>
              <span>{many(piece.folded.length)} unchanged lines</span>
              <Button size="snug" onPress={() => { stay(); open(new Set([...opened, ...piece.folded.map(({ id }) => id)])) }}>Show lines</Button>
            </div>
          )
          const rowIndex = rowIndexById.get(piece.id) ?? -1
          const here = discussions?.at.get(rowIndex)
          const ranges = [activeMark, openRows, noted.written].filter((range) => range !== null && rowIndex >= range.start && rowIndex <= range.end)
          const signsOf = (side?: Marked['side']) => {
            const its = notes ? [...noted.at].filter(([, range]) => range.start === rowIndex && (side === undefined || range.side === side)) : []
            return its.length > 0 && <span className="code-signs">{its.map(([note]) => <Fragment key={note}>{notes?.sign(note)}</Fragment>)}</span>
          }
          return (
            <Fragment key={piece.id}>
            <div
              className="code-line"
              data-line
              data-row-index={rowIndex}
              data-review={here ? '' : undefined}
              data-cursor={cursorRow === rowIndex || undefined}
              onPointerEnter={() => { if (rowIndex >= 0) onRowPointerEnter(rowIndex) }}
            >
              <Cell
                line={piece.left}
                color={color}
                writer={!beside && edited && piece.left?.after === edited ? writer : undefined}
                side={beside ? 'before' : 'both'}
                // A row that has only an old line is marked there, whichever side was meant.
                marked={ranges.some((range) => !beside || range?.side === 'before' || (range?.side === undefined && !piece.right))}
                signs={signsOf(beside ? 'before' : undefined)}
                onGutterDown={canMark && rowIndex >= 0 ? (event) => { onGutterPointerDown(event, rowIndex, beside ? 'before' : undefined) } : undefined}
                onClick={canMark && rowIndex >= 0 ? (event) => { onCellClick(event, rowIndex, beside ? 'before' : undefined) } : undefined}
              />
              {beside && (
                <Cell
                  line={piece.right}
                  color={color}
                  writer={edited && piece.right?.after === edited ? writer : undefined}
                  side="after"
                  marked={ranges.some((range) => range?.side !== 'before')}
                  signs={signsOf('now')}
                  onGutterDown={canMark && rowIndex >= 0 ? (event) => { onGutterPointerDown(event, rowIndex) } : undefined}
                  onClick={canMark && rowIndex >= 0 ? (event) => { onCellClick(event, rowIndex) } : undefined}
                />
              )}
            </div>
            {notes && openRows?.end === rowIndex && <OpenThread notes={notes} />}
            {here && threads?.draw(here)}
            {notes?.writing && noted.written?.end === rowIndex && <NoteBox of="new" boxes={notes.boxes}>{notes.writing.form}</NoteBox>}
            </Fragment>
          )
        })}
        {pieces.length > shownPieces && <div className="code-more"><Button again onPress={() => { if (shownPieces + ROWS >= pieces.length) stay(); more(shownPieces + ROWS) }}>Show more lines</Button></div>}
      </div>
    </>
  )
}

interface CellProps {
  line: Line | undefined
  /** `none`: without numbers. */
  side: 'before' | 'after' | 'both' | 'none'
  color: boolean
  writer: string | undefined
  marked?: boolean
  signs?: ReactNode
  onGutterDown?: ((event: PointerEvent<HTMLSpanElement>) => void) | undefined
  onClick?: ((event: MouseEvent<HTMLDivElement>) => void) | undefined
}

export function Cell({ line, side, color, writer, marked = false, signs, onGutterDown, onClick }: CellProps) {
  if (!line) return <div className="code-nothing" />
  const { before, after, text } = line
  const change = before === undefined ? 'added' : after === undefined ? 'removed' : undefined
  const body = text.replace(/\r?\n$/, '').replaceAll('\t', '    ').replace(/[\u200c\u200d]/g, '�')
  return (
    <div
      className="code-cell"
      data-change={change}
      data-marked={marked || undefined}
      data-before={before}
      data-after={after}
      onClick={onClick}
    >
      <span className="code-gutter" onPointerDown={onGutterDown}>
        {side !== 'after' && side !== 'none' && <span>{before}</span>}
        {side !== 'before' && side !== 'none' && <span>{after}</span>}
        <b>{change === 'added' ? '+' : change === 'removed' ? '−' : ''}</b>
      </span>
      <code>
        <CodeLine body={body} color={color} />
        {writer && <span className="code-cursor" aria-hidden="true" />}
        {!text.endsWith('\n') && <small> No line break at the end</small>}
      </code>
      {writer && <span className="code-writer"><Words>{writer}</Words> writes here</span>}
      {signs}
    </div>
  )
}

export function CodeLine({ body, color }: { body: string; color: boolean }) {
  return body.length > LETTERS ? <LongLine body={body} color={color} /> : <Source text={asOneLine(body)} color={color} />
}

/** Keep the control at the start so expanding a generated line doesn't move the focus far away. */
function LongLine({ body, color }: { body: string; color: boolean }) {
  const [expanded, expand] = useState(false)
  const first = beginningOf(body, LETTERS)
  return <>
    <Button size="small" look="text" aria-expanded={expanded} onPress={() => { expand(!expanded) }}>{expanded ? 'Collapse line' : 'Expand line'}</Button>{' '}
    <Source text={asOneLine(first)} color={color} />
    {expanded ? <Words>{asOneLine(body.slice(first.length))}</Words> : '…'}
  </>
}

// The drawing’s colors, one displayed line at a time. A long generated line can contain
// thousands of tiny tokens. Keep the rest as plain text, and let typing interrupt the work.
const tokens = /(\/\/.*|\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|\b(pub|fn|let|mut|if|else|match|return|enum|struct|impl|use|for|in|assert|const|export|function|import|from|async|await|as|class|type|interface|var|switch|case|break|while|try|catch|throw|new|func|def|self|true|false|null)\b|\b(?:[A-Z]\w*|\d[\d_]*)\b/g

export const Source = memo(function Source({ text, color }: { text: string; color: boolean }) {
  const ready = useDeferredValue(color ? text : '', '')
  if (!color || ready !== text) return <Words>{text}</Words>
  const pieces: ReactNode[] = []
  let at = 0
  for (const match of text.matchAll(tokens)) {
    if (pieces.length >= 48) break
    if (at < match.index) pieces.push(<Words key={at}>{text.slice(at, match.index)}</Words>)
    const kind = match[1] ? 'comment' : match[2] ? 'string' : match[3] ? 'keyword' : 'type'
    pieces.push(<span key={match.index} data-token={kind}><Words>{match[0]}</Words></span>)
    at = match.index + match[0].length
  }
  if (at < text.length) pieces.push(<Words key={at}>{text.slice(at)}</Words>)
  return pieces
})
