import { useRef, useState } from 'react'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { Refused } from '../said/refused.tsx'
import { FileFrame } from './file-frame.tsx'
import { Gone } from './gone.tsx'
import { Grid } from './grid.tsx'
import type { CellChange, OpenTable } from './made-of.ts'
import { bringBackChanges, placed, unsaved } from './rows.ts'

interface TableFileProps {
  name: string
  open: OpenTable
  onOpenIn: () => void
  off?: string | undefined
}

/** A file with a table in it. Only the rows that somebody changes are written anew. */
export function TableFile({ name, open: { table, changes, onChanges, onSave, isSaving, problem }, onOpenIn, off }: TableFileProps) {
  /** What was thrown away, for its Undo: the changes themselves, and not only the words for them. */
  const thrown = useRef(new Map<string, readonly CellChange[]>())
  /** Keeps several calls to `bringBack` from one Undo from writing over each other. */
  const batch = useRef<{ from: readonly CellChange[]; now: readonly CellChange[] } | null>(null)
  /** The changes that are on their way to the file: they can't be undone while the save runs. */
  const [inFlight, setInFlight] = useState<ReadonlySet<number> | null>(null)
  const [wasSaving, setWasSaving] = useState(isSaving)
  if (wasSaving !== isSaving) {
    setWasSaving(isSaving)
    if (!isSaving) setInFlight(null)
  }
  const current = () => (batch.current?.from === changes ? batch.current.now : changes)
  const apply = (next: readonly CellChange[]) => {
    batch.current = { from: changes, now: next }
    onChanges(next)
  }
  const throwAway = (which: string, its: readonly CellChange[]) => {
    thrown.current.set(which, its)
    apply(current().filter((one) => !its.includes(one)))
  }
  const bringBack = (which: string) => {
    apply(bringBackChanges(current(), thrown.current.get(which) ?? [], table?.rows))
  }
  if (table === undefined) return <p className="docs-waits" aria-busy="true">Opening the file…</p>
  if (table === null) {
    const words = [...new Map(changes.map((one) => [`${one.row.cells.join('\u0000')} ${String(one.row.nth)}:${String(one.column)}`, one])).values()]
      .map(({ row, column, to }) => `${row.cells[0] || 'A row'}, column ${String(column + 1)}: ${to}`)
    return (
      <Gone
        what="file"
        writing={{
          drafts: words.length > 0 ? { cells: { from: '', text: words.join('\n') } } : {},
          write: bringBack,
          throwAway: (which) => { throwAway(which, changes) },
        }}
      />
    )
  }
  const { heading, rows } = table
  const cells = unsaved(rows, changes)
  const { lost } = placed(rows, changes)
  const lastOne = changes.findLast((one) => !lost.includes(one))
  const isInFlight = isSaving && lastOne !== undefined && (inFlight === null || inFlight.has(lastOne.id))
  return (
    <FileFrame
      name={name}
      isUnsaved={cells.length > 0}
      isSaving={isSaving}
      canUndo={lastOne !== undefined && !isInFlight}
      onUndo={() => {
        if (!lastOne || isInFlight) return
        onChanges(changes.filter((one) => one !== lastOne))
      }}
      onOpenIn={onOpenIn}
      onSave={() => {
        const sent = changes.filter((one) => !lost.includes(one))
        setInFlight(new Set(sent.map(({ id }) => id)))
        onSave(cells, sent)
      }}
      // It gives the focus to the cell that had it last.
      toField={() => document.querySelector<HTMLElement>('.folder-open .grid')}
      off={off}
      foot="A row that you don’t touch stays as it was, letter by letter."
      footRight="It holds text, and never works anything out."
    >
      {problem !== undefined && !isSaving && <div className="file-refused"><Refused what="It isn’t saved.">{problem}</Refused></div>}
      {/* Always there: with it the way back for what was thrown away would go. */}
      <div className="file-refused">
        <YouWereWriting
          drafts={Object.fromEntries(lost.map(({ id, to }) => [String(id), { from: '', text: to === '' ? 'You emptied this cell.' : to }]))}
          gone={(id) => {
            const its = lost.find((one) => String(one.id) === id)
            if (!its) return undefined
            const where = `in “${heading[its.column] || `Column ${String(its.column + 1)}`}” of the row “${its.row.cells[0] ?? ''}”`
            return its.onlyCopy ? `${where}, where you wrote something newer since` : `${where}, which was changed or taken away since`
          }}
          write={bringBack}
          throwAway={(id) => { throwAway(id, lost.filter((one) => String(one.id) === id)) }}
        />
      </div>
      <Grid name={name} heading={heading} rows={rows} changes={changes} onChanges={onChanges} off={off} />
    </FileFrame>
  )
}
