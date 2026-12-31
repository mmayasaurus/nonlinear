import { pickedColors } from '../../icons/marks.tsx'
import type { FieldKind, NewOwnField } from './own.ts'

/** A new field as somebody has written it so far. It is plain JSON, so it can be kept as a draft:
    "Cancel" and Esc keep all of it. `key` tells the choices apart while they have no number. */
export interface FieldDraft {
  name: string
  kind: FieldKind
  choices: readonly { key: string; name: string; color: string }[]
  allTeams?: boolean
  agents: boolean
}

/** The accent is another color in each theme, so nobody gets it by itself. */
const inTurn = ['done', 'rev', 'mut', 'prog', 'check', 'stuck'] as const satisfies readonly (typeof pickedColors)[number][]

export const emptyField: FieldDraft = { name: '', kind: 'text', choices: [], agents: true }

export function readField(text: string | undefined): FieldDraft {
  if (!text) return emptyField
  try {
    const field = JSON.parse(text) as FieldDraft
    if (typeof field.name === 'string' && Array.isArray(field.choices)) return field
  } catch { return emptyField }
  return emptyField
}

export const hasChoices = (kind: FieldKind) => kind === 'one_of' || kind === 'some_of'

/** One more choice, at the end, in a color that none has yet if there is one. */
export function withChoice(draft: FieldDraft): FieldDraft {
  const { choices } = draft
  const last = Math.max(0, ...choices.map(({ key }) => Number(key)))
  const color = inTurn.find((one) => !choices.some((choice) => choice.color === one)) ?? inTurn[choices.length % inTurn.length] ?? 'mut'
  return { ...draft, choices: [...choices, { key: String(last + 1), name: '', color }] }
}

/** Puts some choices before or after another one. */
export function withMovedChoices(draft: FieldDraft, keys: ReadonlySet<string>, to: string, place: 'before' | 'after'): FieldDraft {
  if (keys.has(to)) return draft
  const others = draft.choices.filter(({ key }) => !keys.has(key))
  const at = others.findIndex(({ key }) => key === to) + (place === 'after' ? 1 : 0)
  return { ...draft, choices: others.toSpliced(at, 0, ...draft.choices.filter(({ key }) => keys.has(key))) }
}

/** What is still missing, or the field as it is made. Lines without a name are left out. */
export function finished(draft: FieldDraft, taken: readonly string[]): { field: NewOwnField } | { missing: string | null; twice?: true } {
  const name = draft.name.trim()
  if (name === '') return { missing: null }
  if (taken.some((one) => one.toLowerCase() === name.toLowerCase())) return { missing: 'There is a field with this name already. Give it another one.', twice: true }
  const choices = hasChoices(draft.kind) ? draft.choices.map(({ name: one, color }) => ({ name: one.trim(), color })).filter((one) => one.name !== '') : []
  if (hasChoices(draft.kind) && choices.length === 0) return { missing: null }
  const names = choices.map((one) => one.name.toLowerCase())
  if (new Set(names).size < names.length) return { missing: 'Two choices have the same name. Change one of them.' }
  return { field: { name, kind: draft.kind, agents_may_set: draft.agents, choices } }
}
