import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

import type { OwnField as StoredField } from '../../wire/OwnField.ts'
import type { OwnChoice } from '../../wire/OwnChoice.ts'
export type { FieldKind } from '../../wire/FieldKind.ts'
export type { OwnChoice }

export type OwnField = Omit<StoredField, 'choices' | 'revision'> & {
  choices: readonly (OwnChoice & { retired?: boolean })[]
}

/** What somebody has said about a new field. */
export type NewOwnField = Pick<OwnField, 'name' | 'kind' | 'agents_may_set'> & {
  /** The best one first. */
  choices: readonly Pick<OwnChoice, 'name' | 'color'>[]
}

/** A text, a day or a link, a number, yes or no, the number of a choice, or several of them. */
export type OwnValue = string | number | boolean | readonly number[]

/** The values of an issue, by the numbers of their fields. Empty ones are left out. */
export type OwnValues = NonNullable<IssueRow['fields']>

/** `null`: it has none. That is never the same as 0 or "no". */
export function ownValue(row: IssueRow, field: Pick<OwnField, 'id'>): OwnValue | null {
  return row.fields?.[String(field.id)] ?? null
}

/** The one place that names the field of an edit for these: `{"7": value}`, and only what
    changes. So two who change different ones don't undo each other. */
export function ownEdit(row: IssueRow, field: Pick<OwnField, 'id'>, from: JsonValue, to: JsonValue): Edit {
  const id = String(field.id)
  return { what: { issue: row.id }, changes: [{ field: 'own', from: { [id]: from }, to: { [id]: to } }] }
}

/** The values with what these edits of one issue change. An empty one isn't there at all. */
export function ownWith(values: OwnValues, edits: readonly Edit[]): OwnValues {
  const now = new Map(Object.entries(values))
  for (const { field, to } of edits.flatMap(({ changes }) => changes)) {
    if (field !== 'own') continue
    for (const [id, value] of Object.entries(to as Record<string, OwnValue | { add: number[]; remove: number[] } | null>)) {
      const next = value !== null && typeof value === 'object' && 'add' in value
        ? [...((now.get(id) ?? []) as number[]).filter((one) => !value.remove.includes(one)), ...value.add]
        : value
      if (next === null || (Array.isArray(next) && next.length === 0)) now.delete(id)
      else now.set(id, typeof next === 'object' ? [...next] : next)
    }
  }
  return Object.fromEntries(now)
}
