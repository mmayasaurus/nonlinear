import { useMemo, useState } from 'react'
import { Button, IconButton, Lead } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, SubMenu } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { choicesFor, conditionBy, counted, filterKinds, filters, TickSections, withCondition, type Choice } from './choices.tsx'
import type { Condition, FilterBy, Known, View } from './view.ts'
import { issues, listed } from './words.tsx'

export interface FilterProps {
  view: View
  onView: (view: View) => void
  /** All that the place has, before any filter. */
  rows: readonly IssueRow[]
  known: Known
  today: string
  /** Where the issues of several projects are together. */
  showsProject?: boolean | undefined
}

/** So many lines and more get one to search with. */
const MANY = 9

/** The button "Filter" with its menu: one line for each kind, and behind it what it can be. */
export function FilterMenu({ view, onView, rows, known, today, showsProject = false }: FilterProps) {
  const [isOpen, setIsOpen] = useState(false)
  const kinds = filterKinds.filter((by) => by !== 'project' || showsProject)
  return (
    <Menu
      label="Filter"
      width={208}
      search="Filter by"
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      button={<Button look="quiet" size="snug" icon="filter">Filter</Button>}
    >
      {isOpen && kinds.map((by) => <OneKind key={by} by={by} {...{ view, onView, rows, known, today }} />)}
    </Menu>
  )
}

/** What a condition can be, as lines to tick, and "is" or "is not" above them. */
function useKind({ by, view, onView, rows, known, today }: FilterProps & { by: FilterBy }) {
  const condition = conditionBy(view.filter, by)
  const choices = useMemo(() => choicesFor(by, rows, known), [by, rows, known])
  const counts = useMemo(() => counted(by, choices, rows, today, view.finished), [by, choices, rows, today, view.finished])
  const set = (now: Condition) => {
    onView({ ...view, filter: withCondition(view.filter, now) })
  }
  return {
    width: 246,
    ...(choices.length > MANY + 1 && { search: `Find: ${filters[by].name.toLowerCase()}` }),
    head: (
      <>
        {filters[by].name}
        <Segments
          label={`${filters[by].name}: is, or is not`}
          value={condition.is ? 'is' : 'not'}
          onChange={(now) => {
            set({ ...condition, is: now === 'is' })
          }}
          choices={[{ id: 'is', name: 'is' }, { id: 'not', name: 'is not' }]}
        />
      </>
    ),
    children: (
      <TickSections
        label={filters[by].name}
        choices={choices}
        right={counts}
        value={tickedOf(condition, choices)}
        onChange={(id, isOn) => {
          const values = choices.find((choice) => choice.id === id)?.values ?? []
          const others = condition.any.filter((value) => !values.includes(value))
          set({ ...condition, any: isOn ? [...others, ...values] : others })
        }}
      />
    ),
  }
}

function tickedOf({ any }: Condition, choices: readonly Choice[]): string[] {
  return choices.filter(({ values }) => values.some((value) => any.includes(value))).map(({ id }) => id)
}

function OneKind(props: FilterProps & { by: FilterBy }) {
  const { name, icon } = filters[props.by]
  return <SubMenu label={name} icon={icon} {...useKind(props)} />
}

/** The conditions that are on, below the bar of the view. Each can be changed there, or
    taken off. Nothing at all as long as there is none. */
export function FilterBar({ found, of, ...props }: FilterProps & {
  /** How many issues are left, and how many there are without a filter. */
  found: number
  of: number
}) {
  const { view, onView } = props
  const on = view.filter.filter(({ any }) => any.length > 0)
  if (on.length === 0) return null
  return (
    <div className="issue-filters" role="group" aria-label="Filters">
      {on.map(({ by }) => (
        <OneCondition key={by} by={by} {...props} />
      ))}
      <Button
        look="text"
        onPress={() => {
          onView({ ...view, filter: [] })
        }}
      >
        Show all
      </Button>
      <span className="issue-filters-count" role="status">
        {found} of {issues(of)}
      </span>
    </div>
  )
}

function OneCondition(props: FilterProps & { by: FilterBy }) {
  const { by, view, onView, rows, known } = props
  const { name, icon } = filters[by]
  const condition = conditionBy(view.filter, by)
  const its = choicesFor(by, rows, known).filter(({ values }) => values.some((value) => condition.any.includes(value))).map((choice) => choice.name)
  const is = condition.is ? 'is' : 'is not'
  // What is chosen may be gone meanwhile: a label in the trash, for example.
  const all = its.length === 0 ? 'something that is gone' : listed(its, 'or')
  const short = its.length > 1 ? `one of ${String(its.length)}` : all
  return (
    <span className="issue-condition">
      <Menu
        {...useKind(props)}
        label={name}
        side="bottom start"
        button={
          <Button look="plain" size="small" icon={<Lead icon={icon} size={15} />}>
            <span className="issue-condition-words">
              <span className="issue-condition-kind">{name} {is}</span>{' '}
              {its.length > 3 ? short : <><span className="where-wide"><Words>{all}</Words></span><span className="where-narrow"><Words>{short}</Words></span></>}
            </span>
          </Button>
        }
      />
      <IconButton
        icon="close"
        label={`Take off the filter for ${name.toLowerCase()}`}
        size={26}
        iconSize={13}
        onPress={() => {
          onView({ ...view, filter: view.filter.filter((one) => one.by !== by) })
        }}
      />
    </span>
  )
}
