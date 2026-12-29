import { useRef, useState } from 'react'
import type { Drafting } from '../../parts/drafts.ts'
import { useThrowAway } from '../../parts/thrown-away.ts'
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

/** Each cell that was changed, in words, with what was written there last. */
function allOf(changes: readonly CellChange[]): Drafting['drafts'] {
  const words = [...new Map(changes.map((one) => [one.onlyCopy ? `copy ${String(one.id)}` : `${one.row.cells.join('\u0000')} ${String(one.row.nth)}/${String(one.row.of)}:${String(one.column)}`, one])).values()]
    .map(({ row, column, to }) => `${row.cells[0] || 'A row'}, column ${String(column + 1)}: ${to}`)
  return words.length > 0 ? { cells: { from: '', text: words.join('\n') } } : {}
}

/** A file with a table in it. Only the rows that somebody changes are written anew. */
export function TableFile({ name, open: { table, changes, onChanges, onSave, isSaving, problem }, onOpenIn, off }: TableFileProps) {
  /** What was thrown away for the active Undo: every batch per key, not only the last one. */
  const thrown = useRef(new Map<string, (readonly CellChange[])[]>())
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
    const before = thrown.current.get(which) ?? []
    thrown.current.set(which, [...before, its])
    apply(current().filter((one) => !its.includes(one)))
  }
  const bringBack = (which: string) => {
    const batches = thrown.current.get(which) ?? []
    thrown.current.delete(which)
    let next = current()
    for (const its of [...batches].reverse()) next = bringBackChanges(next, its, table?.rows)
    apply(next)
  }
  /** What has no place in the table any more: each cell by itself, or all of them once the file is gone. */
  const lost = table ? placed(table.rows, changes).lost : []
  const written = {
    drafts: table ? Object.fromEntries(lost.map(({ id, to }) => [String(id), { from: '', text: to === '' ? 'You emptied this cell.' : to }])) : allOf(changes),
    write: bringBack,
    throwAway: (which: string) => { throwAway(which, table ? lost.filter((one) => String(one.id) === which) : changes) },
  }
  // Here, and not below: its Undo stays when the file goes, and when it is there again.
  const drop = useThrowAway({ ...written, onBegin: () => { thrown.current.clear() } })
  if (table === undefined) return <p className="docs-waits" aria-busy="true">Opening the file…</p>
  if (table === null) return <Gone what="file" writing={{ ...written, drop }} />
  const { heading, rows } = table
  const cells = unsaved(rows, changes)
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
      <div className="file-refused">
        <YouWereWriting
          {...written}
          drop={drop}
          gone={(id) => {
            const its = lost.find((one) => String(one.id) === id)
            if (!its) return undefined
            const where = `in “${heading[its.column] || `Column ${String(its.column + 1)}`}” of the row “${its.row.cells[0] ?? ''}”`
            return its.onlyCopy ? `${where}, where you wrote something newer since` : `${where}, which was changed or taken away since`
          }}
        />
      </div>
      <Grid name={name} heading={heading} rows={rows} changes={changes} onChanges={onChanges} off={off} />
    </FileFrame>
  )
}
