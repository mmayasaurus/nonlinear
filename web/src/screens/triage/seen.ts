import { useLayoutEffect, useRef } from 'react'
import type { Change } from '../../wire/Change.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { InTriage, SuggestedField } from './made-of.ts'

/** The one place that knows what the owner has seen in the fields of the open issue. Nothing else
    is ever said as the `from` of a suggestion: never just what happens to stand there. */
export interface Seen {
  /** As a change writes its `from`. */
  fromOf: (field: SuggestedField) => JsonValue
  /** Whether something else stands there now than what was seen. Then the owner is asked first. */
  isOther: (field: SuggestedField) => boolean
  /** The owner was told what stands there now. */
  told: (field: SuggestedField) => void
  /** The owner changes it: that is what they see from then on. `to` is as a change writes it.
      What it gives back is for a no: then it is what was seen before. */
  chose: (field: SuggestedField, to: JsonValue) => () => void
}

type Value = string | number | null | readonly (string | number)[]

/** `was`: what the page still shows until the news of the owner's own change is there. */
interface Entry {
  value: Value
  was?: Value
}

const fields = ['type', 'project', 'priority', 'labels', 'owners'] as const satisfies readonly SuggestedField[]
export const isSuggested = (field: Change['field']): field is SuggestedField => (fields as readonly string[]).includes(field)
const isEqual = (a: Value | undefined, b: Value) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b))
const sorted = (value: Value | undefined) => (typeof value === 'object' && value !== null ? [...value].sort() : value)

/** What a field is after a change of it. Labels and owners say what is put on and taken off. */
export function after(before: Value, to: JsonValue): Value {
  if (typeof before !== 'object' || before === null) return to as Value
  const { add = [], remove = [] } = to as { add?: (string | number)[]; remove?: (string | number)[] }
  return [...before.filter((one) => !remove.includes(one)), ...add.filter((one) => !before.includes(one))]
}

/** Whoever reads an issue and then presses "Take it" goes by what stood there at first. The values
    can stand out of sight by then, and an agent can have changed one meanwhile. */
export function useSeen(issue: InTriage): Seen {
  const seen = useRef<Record<SuggestedField, Entry>>({
    type: { value: issue.type }, project: { value: issue.project }, priority: { value: issue.priority },
    labels: { value: issue.labels }, owners: { value: issue.owners },
  })
  useLayoutEffect(() => {
    // The news of the owner's own change is there.
    for (const field of fields) {
      const { value, was } = seen.current[field]
      if (was !== undefined && isEqual(value, issue[field])) seen.current[field] = { value }
    }
  })
  return {
    fromOf: (field) => {
      const { value } = seen.current[field]
      return typeof value === 'object' && value !== null ? { add: [...value], remove: [] } : value
    },
    isOther: (field) => {
      const { value, was } = seen.current[field]
      return !isEqual(value, issue[field]) && !(was !== undefined && isEqual(was, issue[field]))
    },
    told: (field) => {
      seen.current[field] = { value: issue[field] }
    },
    chose: (field, to) => {
      const { [field]: before } = seen.current
      // Another change of theirs can still be on its way.
      const shown = before.was !== undefined && isEqual(before.was, issue[field]) ? before.value : issue[field]
      const now: Entry = { value: after(shown, to), was: issue[field] }
      seen.current[field] = now
      return () => {
        if (seen.current[field] === now) seen.current[field] = before
      }
    },
  }
}
