import { Refused } from '../said/refused.tsx'
import { FileFrame } from './file-frame.tsx'
import { Gone } from './gone.tsx'
import { changedCells, Grid, rowsWritten } from './grid.tsx'
import type { OpenTable } from './made-of.ts'

interface TableFileProps {
  name: string
  open: OpenTable
  onOpenIn: () => void
  off?: string | undefined
}

/** A file with a table in it. Only the rows that somebody changes are written anew. */
export function TableFile({ name, open: { table, changes, onChanges, onSave, isSaving, problem }, onOpenIn, off }: TableFileProps) {
  if (table === undefined) return <p className="docs-waits" aria-busy="true">Opening the file…</p>
  if (table === null) {
    const written = [...changedCells(changes)].map(([cell, to]) => {
      const [row = 0, column = 0] = cell.split(':').map(Number)
      return `Row ${String(row + 1)}, column ${String(column + 1)}: ${to}`
    })
    return (
      <Gone
        what="file"
        writing={{
          drafts: written.length > 0 ? { cells: { from: '', text: written.join('\n') } } : {},
          // Its Undo: the changes themselves, and not the words for them.
          write: () => { onChanges(changes) },
          throwAway: () => { onChanges([]) },
        }}
      />
    )
  }
  const { heading, rows } = table
  return (
    <FileFrame
      name={name}
      isUnsaved={rowsWritten(changes, rows).size > 0}
      isSaving={isSaving}
      canUndo={changes.length > 0}
      onUndo={() => {
        onChanges(changes.slice(0, -1))
      }}
      onOpenIn={onOpenIn}
      onSave={onSave}
      // It gives the focus to the cell that had it last.
      toField={() => document.querySelector<HTMLElement>('.folder-open .grid')}
      off={off}
      foot="A row that you don’t touch stays as it was, letter by letter."
      footRight="It holds text, and never works anything out."
    >
      {problem !== undefined && !isSaving && <div className="file-refused"><Refused what="It isn’t saved.">{problem}</Refused></div>}
      <Grid
        name={name}
        heading={heading}
        rows={rows}
        changes={changes}
        onChanges={onChanges}
        off={off}
      />
    </FileFrame>
  )
}
