import { useMemo, useState } from 'react'
import { choicesFor, conditionBy, counted, filterKinds, kindOf, withCondition } from '../../../screens/issues/choices.tsx'
import type { FilterBy, Known, View } from '../../../screens/issues/view.ts'
import type { IssueRow } from '../../../wire/IssueRow.ts'
import { useFocusBack } from '../../../parts/hanging.ts'
import { Goes } from '../../parts/goes.tsx'
import { Pick as PickList } from '../../parts/pick.tsx'
import { Big, Line } from '../../parts/press.tsx'
import { Sheet } from '../../parts/sheet.tsx'

interface FilterProps {
  isOpen: boolean
  onClose: () => void
  view: View
  onView: (view: View) => void
  rows: readonly IssueRow[]
  known: Known
  today: string
  /** How many issues are left with it. */
  found: number
}

/** What shows in the list: first by what, then which of them. It counts at once, and the list
    behind it changes along. */
export function FilterSheet({ isOpen, onClose, view, onView, rows, known, today, found }: FilterProps) {
  const [by, setBy] = useState<FilterBy | null>(null)
  const close = () => { setBy(null); onClose() }
  // Each page is a sheet of its own. Whichever is closed, the focus goes to what opened the first.
  const had = useFocusBack(isOpen, undefined)
  const isOn = view.filter.some(({ any }) => any.length > 0)
  return (
    <Sheet
      key={by ?? 'all'}
      title={by === null ? 'Filter' : kindOf(by, known).name}
      isOpen={isOpen}
      onClose={close}
      close="Done"
      returnTo={() => had({ defaultTarget: null })}
      back={by === null ? undefined : { name: 'Filter', onPress: () => { setBy(null) } }}
      foot={isOn && by === null ? <Goes returnTo={() => document.querySelector<HTMLElement>('.sheet')}><Big onPress={() => { onView({ ...view, filter: [] }) }}>Show all</Big></Goes> : undefined}
    >
      <p className="small" role="status">{found} of {rows.length} {rows.length === 1 ? 'issue' : 'issues'}</p>
      {by === null ? (
        <ul className="lines">
          {filterKinds.map((kind) => (
            <li key={kind}>
              <Line icon={kindOf(kind, known).icon} leads now={chosenNames(kind, { view, rows, known })} onPress={() => { setBy(kind) }}>{kindOf(kind, known).name}</Line>
            </li>
          ))}
        </ul>
      ) : <Values by={by} {...{ view, onView, rows, known, today }} />}
    </Sheet>
  )
}

function chosenNames(by: FilterBy, { view, rows, known }: Pick<FilterProps, 'view' | 'rows' | 'known'>): string {
  const { any } = conditionBy(view.filter, by)
  if (any.length === 0) return ''
  return choicesFor(by, rows, known).filter(({ values }) => values.some((value) => any.includes(value))).map(({ name }) => name).join(', ')
}

function Values({ by, view, onView, rows, known, today }: Pick<FilterProps, 'view' | 'onView' | 'rows' | 'known' | 'today'> & { by: FilterBy }) {
  const choices = useMemo(() => choicesFor(by, rows, known), [by, rows, known])
  const counts = useMemo(() => counted(by, choices, rows, today, view.finished), [by, choices, rows, today, view.finished])
  const condition = conditionBy(view.filter, by)
  return (
    <PickList
      label={kindOf(by, known).name}
      several
      choices={choices.map(({ id, name, icon, group }) => ({ id, name, icon, group, right: counts.get(id) ?? 0 }))}
      value={choices.filter(({ values }) => values.some((value) => condition.any.includes(value))).map(({ id }) => id)}
      onPick={(id, isOn) => {
        const values = choices.find((one) => one.id === id)?.values ?? []
        const others = condition.any.filter((value) => !values.includes(value))
        onView({ ...view, filter: withCondition(view.filter, { ...condition, any: isOn ? [...others, ...values] : others }) })
      }}
    />
  )
}
