import type { Edit } from '../../wire/Edit.ts'
import type { Field } from '../../wire/Field.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

// Fields of the owner's own. The core doesn't have them yet. These are the forms that it will
// give, so once `web/src/wire/` has them, this file only hands them on.

export type FieldKind = 'text' | 'number' | 'date' | 'yes_no' | 'one_of' | 'some_of' | 'link'

export interface OwnChoice {
  id: number
  name: string
  /** One of `pickedColors`. */
  color: string | null
  position: number
}

export interface OwnField {
  id: number
  /** The prefix of its team. `null` is for every team. */
  team: string | null
  name: string
  kind: FieldKind
  choices: readonly OwnChoice[]
  agents_may_set: boolean
  position: number
}

/** What somebody has said about a new field. */
export type NewOwnField = Pick<OwnField, 'name' | 'kind' | 'agents_may_set'> & {
  /** The best one first. */
  choices: readonly Pick<OwnChoice, 'name' | 'color'>[]
}

/** A text, a day or a link, a number, yes or no, the number of a choice, or several of them. */
export type OwnValue = string | number | boolean | readonly number[]

/** The values of an issue, by the numbers of their fields. Empty ones are left out. */
export type OwnValues = Readonly<Partial<Record<string, OwnValue>>>

/** `null`: it has none. That is never the same as 0 or "no". */
export function ownValue(row: IssueRow, field: Pick<OwnField, 'id'>): OwnValue | null {
  return (row as IssueRow & { fields?: OwnValues }).fields?.[String(field.id)] ?? null
}

/** The one place that names the field of an edit for these: `{"7": value}`, and only what
    changes. So two who change different ones don't undo each other. */
export function ownEdit(row: IssueRow, field: Pick<OwnField, 'id'>, from: JsonValue, to: JsonValue): Edit {
  const id = String(field.id)
  return { what: { issue: row.id }, changes: [{ field: 'own' as Field, from: { [id]: from }, to: { [id]: to } }] }
}

/** The values with what these edits of one issue change. An empty one isn't there at all. */
export function ownWith(values: OwnValues, edits: readonly Edit[]): OwnValues {
  const now = new Map(Object.entries(values))
  for (const { field, to } of edits.flatMap(({ changes }) => changes)) {
    if ((field as string) !== 'own') continue
    for (const [id, value] of Object.entries(to as Record<string, OwnValue | { add: number[]; remove: number[] } | null>)) {
      const next = value !== null && typeof value === 'object' && 'add' in value
        ? [...((now.get(id) ?? []) as number[]).filter((one) => !value.remove.includes(one)), ...value.add]
        : value
      if (next === null || (Array.isArray(next) && next.length === 0)) now.delete(id)
      else now.set(id, next as OwnValue)
    }
  }
  return Object.fromEntries(now)
}
