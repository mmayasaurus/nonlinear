import { useMemo, useState, type ReactNode } from 'react'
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

export function Changes({ file, head, side, onSide, stay }: ChangesProps) {
  const [shown, show] = useState(false)
  if (file.kind === 'other') {
    return <>{head(null)}<Empty icon="file" title="No preview available">Open the folder in another app to see this file.</Empty></>
  }
  if (file.kind === 'picture') return <>{head(null)}<Pictures file={file} /></>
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
  return <Text {...{ file, head, side, onSide, stay }} />
}

function Pictures({ file: { before, now } }: { file: CodeFile }) {
  return (
    <div className="code-pictures" role="region" aria-label="Pictures" tabIndex={0}>
      {before !== null && <figure><figcaption>Before</figcaption><img src={before} alt="Before the change" /></figure>}
      {now !== null && <figure><figcaption>{before === null ? 'New picture' : 'After'}</figcaption><img src={now} alt="After the change" /></figure>}
    </div>
  )
}

function Text({ file: { before, now, cut }, head, side, onSide, stay }: ChangesProps) {
  const wide = useMedia('(min-width: 1201px)')
  const beside = wide && side === 'two'
  const [lines, setLines] = useState(() => named(now ?? ''))
  const [opened, open] = useState<ReadonlySet<string>>(new Set())
  const [most, more] = useState(ROWS)
  const next = lines.text === (now ?? '') ? lines : named(now ?? '', lines)
  if (next !== lines) setLines(next)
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
      {cut && <p className="code-message">Only the beginning is shown. Open the folder in another app to see the whole file.</p>}
      {isGuess && <p className="code-message">Too much changed to match the lines, so the old and new versions are shown one after the other.</p>}
      {rows.length > 0 && added + removed === 0 && <p className="code-message">The text didn’t change. The file may have a new name or new permissions.</p>}
      <div className="code-reading" role="region" aria-label="Code" tabIndex={0} data-beside={beside || undefined} {...stays}>
        {rows.length === 0 && <p className="code-message">This file is empty.</p>}
        {pieces.slice(0, most).map((piece) => 'folded' in piece ? (
          <div className="code-fold" key={piece.id} data-line>
            <span>{many(piece.folded.length)} unchanged lines</span>
            <Button size="snug" onPress={() => { stay(); open(new Set([...opened, ...piece.folded.map(({ id }) => id)])) }}>Show them</Button>
          </div>
        ) : (
          <div className="code-line" key={piece.id} data-line>
            <Cell line={piece.left} side={beside ? 'before' : 'both'} />
            {beside && <Cell line={piece.right} side="after" />}
          </div>
        ))}
        {pieces.length > most && <div className="code-more"><Button again onPress={() => { more(most + ROWS) }}>Show more lines</Button></div>}
      </div>
    </>
  )
}

function Cell({ line, side }: { line: Line | undefined; side: 'before' | 'after' | 'both' }) {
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
      <code><Words>{asOneLine(body.slice(0, LETTERS))}</Words>{body.length > LETTERS && '… [line shortened]'}{!text.endsWith('\n') && <small> No line break at the end</small>}</code>
    </div>
  )
}
