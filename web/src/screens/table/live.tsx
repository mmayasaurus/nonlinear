import { useStore } from '../../store/hooks.tsx'
import { asKept } from '../../store/ops.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useFieldEditor } from '../yours/live-fields.tsx'
import { useViewPref } from '../issues/kept-view.ts'
import { Issues, type IssuesProps } from '../issues/issues.tsx'
import type { TableChoice } from './order.ts'
import { NoIssuesYet } from './no-issues-yet.tsx'
import { useTable } from './use-table.tsx'

const noFields = [] as const
const none: string[] = []
const strings = (value: JsonValue): value is string[] => Array.isArray(value) && value.every((one) => typeof one === 'string')

function isTable(value: JsonValue): value is JsonValue & TableChoice {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const { columns, widths, sort, hidden } = value
  return (columns === undefined || (strings(columns) && new Set(columns).size === columns.length)) &&
    (hidden === undefined || strings(hidden)) &&
    (widths === undefined || (widths !== null && typeof widths === 'object' && !Array.isArray(widths) &&
      Object.values(widths).every((width) => typeof width === 'number' && width > 0))) &&
    (sort === undefined || (sort !== null && typeof sort === 'object' && !Array.isArray(sort) &&
      typeof sort['by'] === 'string' && typeof sort['isDown'] === 'boolean'))
}

export const tableFrom = (value: JsonValue): TableChoice => asKept(value, {}, isTable)

export function useTableChoice(place: string, snapshot?: JsonValue) {
  return useViewPref<TableChoice>(`table.${place}`, tableFrom, snapshot)
}

type LiveTableProps = IssuesProps & {
  place: string
  choice: ReturnType<typeof useTableChoice>
  /** The columns that the page begins with, if not those of every table. */
  usualTable?: TableChoice | undefined
}

export function TeamTable({ team, ...props }: LiveTableProps & { team: TeamView }) {
  const { dialog, onAdd } = useFieldEditor(team, props.known.fields ?? noFields)
  return <>
    <LiveTable {...props} onAddField={onAdd} />
    {dialog}
  </>
}

export function LiveTable({ place, choice, usualTable, onAddField, ...props }: LiveTableProps & { onAddField?: () => void }) {
  const store = useStore()
  const fields = props.known.fields ?? noFields
  const [table, keep] = choice
  const [folded, fold] = useViewPref(`table.folded.${place}`, (value) => asKept(value, none, strings))
  const another = useTable({
    view: props.view, onView: props.onView, fields, table, usualTable, onTable: keep, onAddField,
    folded, onFolded: (next) => { fold([...next]) },
    drafts: {
      of: (id, column) => store.drafts(id).drafts[column],
      write: store.write,
      putAway: store.putAway,
      subscribe: store.subscribe,
    },
  })
  const empty = props.onNew ? <NoIssuesYet onNew={props.onNew} off={props.off} /> : props.empty
  return <Issues {...props} another={another} empty={empty} />
}
