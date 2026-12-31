import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { CodeFile } from '../../wire/CodeFile.ts'
import { useMedia } from '../appearance/wear.ts'
import { asOneLine } from '../said/folders.ts'
import { compare, folded, named, type Line, type Row } from './compare.ts'
import { useStays } from './stays.ts'

/** Old and new below one another, or side by side. */
export type Side = 'one' | 'two'

export interface LineRange {
  from: number
  to: number
}

export interface QuotedLines {
  from: number
  to: number
  code: string
}

interface ChangesProps {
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
/** So many letters of one line are shown. */
const LETTERS = 4096
/** Maximum lines included when quoting a file without marking specific lines. */
const MAX_WHOLE_QUOTE_LINES = 120
const many = (count: number) => count.toLocaleString('en-US')

export function Changes({ file, head, stay, ...rest }: ChangesProps) {
  const [shown, show] = useState(false)
  if (file.kind === 'other') {
    return <>{head(null)}<Empty icon="file" title="No preview available">Open the folder in another app to see this file.</Empty></>
  }
  if (file.kind === 'picture') return <>{head(null)}{rest.summary}<Pictures file={file} /></>
  if (file.kind === 'generated' && !shown) {
    return (
      <>
        {head(null)}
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

function lineOfRow(row: Row, beside: boolean): Line | undefined {
  return beside ? (row.right ?? row.left) : row.left
}

function lineNumberOf(row: Row, beside: boolean): number | undefined {
  const line = lineOfRow(row, beside)
  return line?.after ?? line?.before
}

function quoteFromRows(rows: readonly Row[], start: number, end: number, beside: boolean): QuotedLines | null {
  const slice = rows.slice(Math.max(0, start), Math.min(rows.length, end + 1))
  const lines = slice.map((row) => lineOfRow(row, beside)).filter((line): line is Line => line !== undefined)
  if (lines.length === 0) return null
  const numbers = lines.map((line) => line.after ?? line.before).filter((n): n is number => n !== undefined)
  const from = numbers[0] ?? 1
  const to = numbers.at(-1) ?? from
  const code = lines.map((line) => line.text.replace(/\r?\n$/, '')).join('\n')
  return { from, to, code }
}

function quoteWholeFile(rows: readonly Row[], beside: boolean): QuotedLines | null {
  if (rows.length === 0) return null
  // Prefer the first changed region when the file is long.
  if (rows.length > MAX_WHOLE_QUOTE_LINES) {
    const firstChanged = rows.findIndex((row) => !row.isSame)
    const start = firstChanged >= 0 ? Math.max(0, firstChanged - 3) : 0
    return quoteFromRows(rows, start, Math.min(rows.length - 1, start + MAX_WHOLE_QUOTE_LINES - 1), beside)
  }
  return quoteFromRows(rows, 0, rows.length - 1, beside)
}

function Text({ file: { before, now, cut }, head, side, onSide, stay, path, summary, writer, comparedWith, onQuote, highlightLines, forceUnified }: ChangesProps) {
  const wide = useMedia('(min-width: 1201px)') && !forceUnified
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
  const highlightKey = highlightLines ? `${String(highlightLines.from)}-${String(highlightLines.to)}` : ''
  const [marked, setMarked] = useState<{ start: number; end: number; anchor: number } | null>(null)
  const [dismissedHighlight, setDismissedHighlight] = useState<string>('')
  const [cursorRow, setCursorRow] = useState<number | null>(null)
  const draggingAnchor = useRef<number | null>(null)

  const highlightedRows = useMemo(() => {
    if (!highlightLines || dismissedHighlight === highlightKey) return null
    let first = -1
    let last = -1
    rows.forEach((row, index) => {
      const n = lineNumberOf(row, beside)
      if (n !== undefined && n >= highlightLines.from && n <= highlightLines.to) {
        if (first === -1) first = index
        last = index
      }
    })
    return first >= 0 ? { start: first, end: last } : null
  }, [highlightLines, highlightKey, dismissedHighlight, rows, beside])

  const activeMark = marked ?? (highlightedRows ? { ...highlightedRows, anchor: highlightedRows.start } : null)

  // Unfold any folded lines that cover a highlighted quote range.
  const effectiveOpened = useMemo(() => {
    if (!highlightedRows) return opened
    const nextOpened = new Set(opened)
    for (let i = highlightedRows.start; i <= highlightedRows.end; i += 1) {
      const row = rows[i]
      if (row) nextOpened.add(row.id)
    }
    return nextOpened
  }, [opened, highlightedRows, rows])

  const pieces = useMemo(() => folded(rows, effectiveOpened), [rows, effectiveOpened])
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

  const selectRange = (index: number, extend: boolean) => {
    if (!onQuote) return
    setCursorRow(index)
    setMarked((prev) => {
      if (extend && prev) {
        return { start: Math.min(prev.anchor, index), end: Math.max(prev.anchor, index), anchor: prev.anchor }
      }
      if (!extend && prev && prev.start === index && prev.end === index) {
        if (highlightKey) setDismissedHighlight(highlightKey)
        return null
      }
      return { start: index, end: index, anchor: index }
    })
  }

  const onGutterPointerDown = (event: PointerEvent<HTMLSpanElement>, index: number) => {
    if (!onQuote || event.button !== 0) return
    event.preventDefault()
    if (event.shiftKey && activeMark) {
      draggingAnchor.current = activeMark.anchor
      setMarked({ start: Math.min(activeMark.anchor, index), end: Math.max(activeMark.anchor, index), anchor: activeMark.anchor })
    } else {
      draggingAnchor.current = index
      setMarked({ start: index, end: index, anchor: index })
    }
    setCursorRow(index)
  }

  const onRowPointerEnter = (index: number) => {
    const anchor = draggingAnchor.current
    if (anchor === null || !onQuote) return
    setMarked({ start: Math.min(anchor, index), end: Math.max(anchor, index), anchor })
    setCursorRow(index)
  }

  const onCellClick = (event: MouseEvent<HTMLDivElement>, index: number) => {
    if (!onQuote || (event.target as Element).closest('.code-gutter')) return
    // Do not hijack dragging across characters to copy text.
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed && !event.shiftKey) return
    if (event.shiftKey) sel?.removeAllRanges()
    selectRange(index, event.shiftKey)
  }

  const onReadingKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!onQuote || !rows.length || event.target !== event.currentTarget) return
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
        setMarked({ start: Math.min(anchor, nextIndex), end: Math.max(anchor, nextIndex), anchor })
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

  const activeQuoted = activeMark ? quoteFromRows(rows, activeMark.start, activeMark.end, beside) : null
  const handleQuote = () => {
    if (!onQuote) return
    const payload = activeQuoted ?? quoteWholeFile(rows, beside)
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
      {onQuote && markSummary !== null && (
        <div className="scode-mark-bar">
          <span>{markSummary}</span>
          <Button size="snug" look="primary" icon="comment" onPress={handleQuote}>Quote in chat</Button>
          <Button size="snug" look="quiet" onPress={clearMark}>Clear</Button>
        </div>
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
        data-markable={onQuote ? '' : undefined}
        {...stays}
        onKeyDown={onReadingKeyDown}
      >
        {rows.length === 0 && <p className="code-message">This file is empty.</p>}
        {pieces.slice(0, most).map((piece) => {
          if ('folded' in piece) return (
            <div className="code-fold" key={piece.id} data-line>
              <span>{many(piece.folded.length)} unchanged lines</span>
              <Button size="snug" onPress={() => { stay(); open(new Set([...opened, ...piece.folded.map(({ id }) => id)])) }}>Show lines</Button>
            </div>
          )
          const rowIndex = rowIndexById.get(piece.id) ?? -1
          const isMarked = activeMark !== null && rowIndex >= activeMark.start && rowIndex <= activeMark.end
          return (
            <div
              className="code-line"
              key={piece.id}
              data-line
              data-row-index={rowIndex}
              data-cursor={cursorRow === rowIndex || undefined}
              onPointerEnter={() => { if (rowIndex >= 0) onRowPointerEnter(rowIndex) }}
            >
              <Cell
                line={piece.left}
                color={color}
                writer={!beside && edited && piece.left?.after === edited ? writer : undefined}
                side={beside ? 'before' : 'both'}
                marked={!beside && isMarked}
                onGutterDown={onQuote && !beside && rowIndex >= 0 ? (event) => { onGutterPointerDown(event, rowIndex) } : undefined}
                onClick={onQuote && !beside && rowIndex >= 0 ? (event) => { onCellClick(event, rowIndex) } : undefined}
              />
              {beside && (
                <Cell
                  line={piece.right}
                  color={color}
                  writer={edited && piece.right?.after === edited ? writer : undefined}
                  side="after"
                  marked={isMarked}
                  onGutterDown={onQuote && rowIndex >= 0 ? (event) => { onGutterPointerDown(event, rowIndex) } : undefined}
                  onClick={onQuote && rowIndex >= 0 ? (event) => { onCellClick(event, rowIndex) } : undefined}
                />
              )}
            </div>
          )
        })}
        {pieces.length > most && <div className="code-more"><Button again onPress={() => { if (most + ROWS >= pieces.length) stay(); more(most + ROWS) }}>Show more lines</Button></div>}
      </div>
    </>
  )
}

interface CellProps {
  line: Line | undefined
  side: 'before' | 'after' | 'both'
  color: boolean
  writer: string | undefined
  marked?: boolean
  onGutterDown?: ((event: PointerEvent<HTMLSpanElement>) => void) | undefined
  onClick?: ((event: MouseEvent<HTMLDivElement>) => void) | undefined
}

function Cell({ line, side, color, writer, marked = false, onGutterDown, onClick }: CellProps) {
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
        {side !== 'after' && <span>{before}</span>}
        {side !== 'before' && <span>{after}</span>}
        <b>{change === 'added' ? '+' : change === 'removed' ? '−' : ''}</b>
      </span>
      <code>
        <Source text={asOneLine(body.slice(0, LETTERS))} color={color} />
        {body.length > LETTERS && '… [line shortened]'}
        {writer && <span className="code-cursor" aria-hidden="true" />}
        {!text.endsWith('\n') && <small> No line break at the end</small>}
      </code>
      {writer && <span className="code-writer"><Words>{writer}</Words> writes here</span>}
    </div>
  )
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
