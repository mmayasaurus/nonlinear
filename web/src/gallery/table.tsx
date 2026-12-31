import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import { Segments } from '../parts/segments.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Issues } from '../screens/issues/issues.tsx'
import { usualView, type Known, type View } from '../screens/issues/view.ts'
import { allColumns, ID, TITLE } from '../screens/table/columns.ts'
import { emptyField } from '../screens/table/field-draft.ts'
import { FieldNew } from '../screens/table/field-new.tsx'
import type { TableChoice } from '../screens/table/order.ts'
import { ownWith, type OwnField } from '../screens/table/own.ts'
import { NoIssuesYet } from '../screens/table/no-issues-yet.tsx'
import { useTable, type CellDrafts } from '../screens/table/use-table.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import type { Edit } from '../wire/Edit.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { howMany } from './asked.ts'
import { changed, useEditsOfOthers } from './issues.tsx'
import { known as usuallyKnown, today } from './made-up.ts'
import { fields as usualFields, manyOwn, moreFields, ownRows, type OwnRow } from './table-samples.ts'
import './issues.css'

/** As the server would do it with the owner's own fields. */
export function withOwn(row: OwnRow, edits: readonly Edit[]): OwnRow {
  const mine = edits.filter(({ what }) => 'issue' in what && what.issue === row.id)
  if (mine.length === 0) return row
  const others = mine.map((edit) => ({ ...edit, changes: edit.changes.filter(({ field }) => (field as string) !== 'own') }))
  return { ...changed(row, others), fields: ownWith(row.fields, mine) }
}

function undoList<T>(now: readonly T[], before: readonly T[], { add, remove }: { add: readonly T[]; remove: readonly T[] }): T[] {
  const kept = now.filter((one) => !add.includes(one))
  return [...before.filter((one) => remove.includes(one) || kept.includes(one)), ...kept.filter((one) => !before.includes(one))]
}

/** Puts back only the fields in `edits` from `before`, keeping anything an agent changed meanwhile. */
export function undoRows(now: readonly OwnRow[], before: readonly OwnRow[], edits: readonly Edit[]): OwnRow[] {
  const oldById = new Map(before.map((row) => [row.id, row]))
  return now.map((row) => {
    const old = oldById.get(row.id)
    const mine = old ? edits.filter(({ what }) => 'issue' in what && what.issue === row.id).flatMap(({ changes }) => changes) : []
    if (!old || mine.length === 0) return row
    let next: OwnRow = row
    for (const { field, to } of [...mine].reverse()) {
      if ((field as string) === 'own') {
        const fields = new Map(Object.entries(next.fields))
        for (const [id, value] of Object.entries(to as Record<string, JsonValue>)) {
          const was = old.fields[id]
          if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
            const restored = undoList((fields.get(id) ?? []) as number[], (was ?? []) as number[], value as { add: number[]; remove: number[] })
            if (restored.length === 0) fields.delete(id)
            else fields.set(id, restored)
          } else if (was === undefined) {
            fields.delete(id)
          } else {
            fields.set(id, was)
          }
        }
        next = { ...next, fields: Object.fromEntries(fields) }
      } else if (field === 'status') {
        next = { ...next, status: old.status, status_kind: old.status_kind, status_since: old.status_since, finished_at: old.finished_at }
      } else if (field === 'flagged') {
        const was = old.flags.includes('flagged')
        const rest: IssueRow['flags'] = next.flags.filter((flag) => flag !== 'flagged')
        const at = old.flags.indexOf('flagged')
        next = { ...next, flags: was ? rest.toSpliced(Math.min(at, rest.length), 0, 'flagged') : rest }
      } else if (field === 'owners' || field === 'labels') {
        next = { ...next, [field]: undoList(next[field] as (string | number)[], old[field] as (string | number)[], to as { add: (string | number)[]; remove: (string | number)[] }) }
      } else {
        next = { ...next, [field]: old[field as keyof IssueRow] }
      }
    }
    return next
  })
}

interface Given {
  rows: readonly IssueRow[]
  known: Partial<Known>
  view: Partial<View>
  table: TableChoice
  fields: readonly OwnField[]
  off: string | null
  /** `false`: the list, as after a press on “List”. */
  isTable: boolean
}

/** What the tests read here and give to the screen, as `window.table`. */
interface ForTests {
  sent: Edit[][]
  opened: string[]
  /** What was typed and isn't saved, as "TST-14 title: words". */
  drafts: readonly string[]
  rows: readonly OwnRow[]
  table: TableChoice
  view: View
  give: (given: Partial<Given>) => void
}

/** The table, as big as the window: `gallery.html?only=table`. With `rows=5000` there are so many
    issues, with `empty` there is none, and with `all` every column shows. Changes happen here only. With `slow` nothing
    answers, so what is changed is only sent. The event `gallery-edit` is an agent. */
export function TablePage() {
  const from = new URLSearchParams(window.location.search)
  useLook({ theme: from.get('theme') ?? usualLook.theme, mode: from.get('mode') === 'dark' ? 'dark' : 'light', font: from.get('font') ?? usualLook.font })
  const count = howMany(from.get('rows'))
  const [rows, setRows] = useState<readonly OwnRow[]>(() => (from.has('empty') ? [] : count > 0 ? manyOwn(count) : ownRows))
  const [known, setKnown] = useState<Known>(usuallyKnown)
  const [view, setView] = useState<View>({ ...usualView, sortBy: 'due' })
  const [fields, setFields] = useState<readonly OwnField[]>(from.has('all') ? [...usualFields, ...moreFields] : usualFields)
  const [table, setTable] = useState<TableChoice>(() => (from.has('all') ? { columns: allColumns([...usualFields, ...moreFields]).map(({ id }) => id).filter((id) => id !== ID && id !== TITLE) } : {}))
  const [folded, setFolded] = useState<readonly string[]>([])
  const [off, setOff] = useState<string | null>(from.has('off') ? 'Unavailable while Nonlinear isn’t responding' : null)
  const [isAdding, setIsAdding] = useState(from.has('field'))
  const [field, setField] = useState(emptyField)
  const [isTable, setIsTable] = useState(true)
  const drafts = useMadeUpDrafts()

  const edit = (edits: Edit[], then?: () => void) => {
    tests.sent.push(edits)
    if (from.has('slow')) return
    then?.()
    const before = rows
    setRows((now) => now.map((row) => withOwn(row, edits)))
    toast({
      text: `${String(edits.length)} changed in one step`,
      action: { name: 'Undo it', icon: 'undo', onPress: () => { setRows((now) => undoRows(now, before, edits)) } },
    })
  }
  useEditsOfOthers((edits) => {
    setRows((now) => now.map((row) => withOwn(row, edits)))
  })
  const tests = useForTests({ rows, table, view, drafts: drafts.all }, (given) => {
    if (given.rows) setRows(given.rows as readonly OwnRow[])
    if (given.known) setKnown((now) => ({ ...now, ...given.known }))
    if (given.view) setView((now) => ({ ...now, ...given.view }))
    if (given.table) setTable(given.table)
    if (given.fields) setFields(given.fields)
    if (given.off !== undefined) setOff(given.off)
    if (given.isTable !== undefined) setIsTable(given.isTable)
  })
  const another = useTable({
    view, onView: setView, table, onTable: setTable, folded, onFolded: setFolded, fields, drafts,
    onAddField: () => { setIsAdding(true) },
    onAddChoice: ({ name }) => {
      toast({ text: `This would lead to the choices of “${name}”` })
    },
    switcher: (
      <Segments
        label="How to look at the issues" size="medium" value="table" onChange={(layout) => { setIsTable(layout === 'table') }}
        choices={[{ id: 'board', name: 'Board', icon: 'board' }, { id: 'list', name: 'List', icon: 'list' }, { id: 'table', name: 'Table', icon: 'table' }]}
      />
    ),
  })
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      <main className="gallery-issues" tabIndex={-1}>
        <h1 className="unseen">Gallery: table</h1>
        <Issues
          label="Issues of Claims and status"
          kept="Kept for this view"
          rows={rows}
          known={known}
          today={today}
          view={view}
          onView={setView}
          usual={usualView}
          another={isTable ? another : undefined}
          {...(off !== null && { off })}
          empty={<NoIssuesYet off={off ?? undefined} onNew={() => { toast({ text: 'This would open “New issue”' }) }} />}
          onSearchEverything={(typed) => {
            toast({ text: `This would search everything for ${typed}` })
          }}
          onOpen={(id) => {
            tests.opened.push(id)
            toast({ text: `This would open ${id}` })
          }}
          onEdit={edit}
          onTrash={(ids) => {
            setRows((now) => now.filter(({ id }) => !ids.includes(id)))
          }}
        />
        <FieldNew
          team="Test team" isOpen={isAdding} draft={field} onDraft={setField} taken={fields.map(({ name }) => name)}
          onClose={() => { setIsAdding(false) }}
          onAdd={(made) => {
            const id = Math.max(0, ...fields.map((one) => one.id)) + 1
            setFields([...fields, { ...made, id, team: 'TST', position: id, choices: made.choices.map((one, i) => ({ ...one, id: id * 10 + i, position: i })) }])
            setIsAdding(false)
            setField(emptyField)
          }}
        />
      </main>
      <Toasts />
    </LinksProvider>
  )
}

/** As the store keeps them: by the issue and the name of the field. */
function useMadeUpDrafts(): CellDrafts & { all: readonly string[] } {
  const [all, setAll] = useState<Partial<Record<string, { text: string; from: string }>>>({})
  return useMemo(() => {
    const name = (issue: string, column: string) => `${issue} ${column}`
    return {
      all: Object.entries(all).flatMap(([about, draft]) => (draft ? [`${about}: ${draft.text}`] : [])),
      of: (issue, column) => all[name(issue, column)],
      write: (issue, column, text, from) => {
        setAll((now) => ({ ...now, [name(issue, column)]: { text, from } }))
      },
      putAway: (issue, column, text) => {
        setAll((now) => (now[name(issue, column)]?.text === text ? { ...now, [name(issue, column)]: undefined } : now))
      },
    }
  }, [all])
}

function useForTests(now: Pick<ForTests, 'rows' | 'table' | 'view' | 'drafts'>, onGiven: (given: Partial<Given>) => void): ForTests {
  const give = useEffectEvent(onGiven)
  const { rows, table, view, drafts } = now
  const [tests] = useState<ForTests>(() => ({ sent: [], opened: [], rows, table, view, drafts, give: () => undefined }))
  const kept = useRef(tests)
  useEffect(() => {
    Object.assign(window, { table: Object.assign(kept.current, { rows, table, view, drafts, give: (given: Partial<Given>) => { give(given) } }) })
  }, [rows, table, view, drafts])
  return tests
}
