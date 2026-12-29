import { useRef } from 'react'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { InTriage, SuggestedField } from './made-of.ts'

/** What the owner has seen in the fields of the open issue, for a suggestion that is taken. */
export interface Seen {
  /** As a change writes its `from`. */
  fromOf: (field: SuggestedField) => JsonValue
  /** From now on what stands there counts: it was changed here, or a no has said it. */
  renew: (field: string) => void
}

const valueIn = (issue: InTriage, field: SuggestedField): JsonValue => {
  const value = issue[field]
  return Array.isArray(value) ? { add: value as JsonValue[], remove: [] } : value
}

/** Whoever reads an issue and then presses "Use it" goes by what stood there at first. The
    values can stand out of sight by then, and an agent can have changed one meanwhile. */
export function useSeen(issue: InTriage): Seen {
  const first = useRef<Partial<Record<string, JsonValue>>>({
    type: valueIn(issue, 'type'), project: valueIn(issue, 'project'), priority: valueIn(issue, 'priority'),
    labels: valueIn(issue, 'labels'), owners: valueIn(issue, 'owners'),
  })
  return {
    fromOf: (field) => (Object.hasOwn(first.current, field) ? (first.current[field] ?? null) : valueIn(issue, field)),
    renew: (field) => {
      first.current = Object.fromEntries(Object.entries(first.current).filter(([name]) => name !== field))
    },
  }
}
