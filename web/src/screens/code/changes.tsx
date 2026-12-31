import { memo, useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { CodeFile } from '../../wire/CodeFile.ts'
import { useMedia } from '../appearance/wear.ts'
import { asOneLine } from '../said/folders.ts'
import { compare, folded, named, type Line } from './compare.ts'
import { useStays } from './stays.ts'

/** Old and new below one another, or side by side. */
export type Side = 'one' | 'two'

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
}

/** So many rows are drawn at first, and with each "Show more lines". */
const ROWS = 400
/** So many letters of one line are shown. */
const LETTERS = 4096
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

function Text({ file: { before, now, cut }, head, side, onSide, stay, path, summary, writer, comparedWith }: ChangesProps) {
  const wide = useMedia('(min-width: 1201px)')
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
  const pieces = useMemo(() => folded(rows, opened), [rows, opened])
  const stays = useStays(pieces)
  return (
    <>
      {head(
        <>
          <span className="code-counts"><span>{many(added)} added</span> <span>{many(removed)} removed</span></span>
          {wide && <Segments label="How to compare" choices={[{ id: 'one', name: 'Unified' }, { id: 'two', name: 'Side by side' }]} value={side} onChange={onSide} />}
        </>,
      )}
      {summary}
      {cut && <p className="code-message">Only the beginning is shown. Open the folder in another app to see the whole file.</p>}
      {isGuess && <p className="code-message">Too much changed to match the lines, so the old and new versions are shown one after the other.</p>}
      {!cut && rows.length > 0 && added + removed === 0 && <p className="code-message">The text didn’t change. The file may have a new name or new permissions.</p>}
      {beside && (
        <div className="code-columns">
          <div><strong>Before</strong> {comparedWith.replace(/^Compared with /, '')}</div>
          <div><strong>Now</strong> {many(added)} added, {many(removed)} removed</div>
        </div>
      )}
      <div className="code-reading" role="region" aria-label="Code" tabIndex={0} data-beside={beside || undefined} {...stays}>
        {rows.length === 0 && <p className="code-message">This file is empty.</p>}
        {pieces.slice(0, most).map((piece) => 'folded' in piece ? (
          <div className="code-fold" key={piece.id} data-line>
            <span>{many(piece.folded.length)} unchanged lines</span>
            <Button size="snug" onPress={() => { stay(); open(new Set([...opened, ...piece.folded.map(({ id }) => id)])) }}>Show them</Button>
          </div>
        ) : (
          <div className="code-line" key={piece.id} data-line>
            <Cell line={piece.left} color={color} side={beside ? 'before' : 'both'} writer={!beside && edited && piece.left?.after === edited ? writer : undefined} />
            {beside && <Cell line={piece.right} color={color} side="after" writer={edited && piece.right?.after === edited ? writer : undefined} />}
          </div>
        ))}
        {pieces.length > most && <div className="code-more"><Button again onPress={() => { if (most + ROWS >= pieces.length) stay(); more(most + ROWS) }}>Show more lines</Button></div>}
      </div>
    </>
  )
}

function Cell({ line, side, color, writer }: { line: Line | undefined; side: 'before' | 'after' | 'both'; color: boolean; writer: string | undefined }) {
  if (!line) return <div className="code-nothing" />
  const { before, after, text } = line
  const change = before === undefined ? 'added' : after === undefined ? 'removed' : undefined
  const body = text.replace(/\r?\n$/, '').replaceAll('\t', '    ').replace(/[\u200c\u200d]/g, '�')
  return (
    <div className="code-cell" data-change={change} data-before={before} data-after={after}>
      <span className="code-gutter">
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

const Source = memo(function Source({ text, color }: { text: string; color: boolean }) {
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
