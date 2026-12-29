import type { Edit } from '../../wire/Edit.ts'
import type { LabelView } from '../../wire/LabelView.ts'

export interface LabelGroup {
  /** Nothing for the labels in no group. */
  name: string | null
  labels: readonly LabelView[]
  /** An issue can have one of them only. */
  pickOne: boolean
}

const byName = new Intl.Collator('en', { sensitivity: 'base', numeric: true })

/** The labels in their groups, by name, and at the end those in none. */
export function groupsOf(labels: readonly LabelView[]): LabelGroup[] {
  const names = [...new Set(labels.map(({ group }) => group))].sort((a, b) => (a === null ? 1 : b === null ? -1 : byName.compare(a, b)))
  return names.map((name) => {
    const its = labels.filter(({ group }) => group === name)
    return { name, labels: its.toSorted((a, b) => byName.compare(a.name, b.name)), pickOne: name !== null && its.some(({ pick_one }) => pick_one) }
  })
}

/** Another name for a whole group: each of its labels goes to a group of that name. The first one
    says with it how many labels the new one allows, or that would be as for any new group. */
export function renamedGroup({ name, labels, pickOne }: LabelGroup, to: string): Edit[] {
  return labels.map(({ id }, i) => ({
    what: { label: id },
    changes: [{ field: 'group', from: name, to }, ...(i === 0 ? [{ field: 'pick_one', from: pickOne, to: pickOne } as const] : [])],
  }))
}

/** With which labels one can be joined: every issue that has it has to be able to have the other.
    `kept`: those that the server goes by. */
export function canJoin(label: LabelView, all: readonly LabelView[], kept: readonly number[]): LabelView[] {
  return all.filter((one) => one.id !== label.id && !kept.includes(one.id) && (one.team === null || one.team === label.team))
}
