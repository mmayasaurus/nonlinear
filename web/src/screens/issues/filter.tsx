import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, IconButton, Lead } from '../../parts/button.tsx'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { readNumber, TOO_MANY_DIGITS } from '../../parts/number.ts'
import { counted as amount } from '../said/said.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection, SubMenu } from '../../parts/menu.tsx'
import { Segments } from '../../parts/segments.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { kindOf, choicesFor, conditionBy, counted, filterKinds, filters, MANY, TickSections, withCondition, type Choice } from './choices.tsx'
import type { Condition, FilterBy, Known, View } from './view.ts'
import { issues, listed } from './words.tsx'
import { scalesOf } from '../estimates/scale.ts'

export interface FilterProps {
  view: View
  onView: (view: View) => void
  /** All that the place has, before any filter. */
  rows: readonly IssueRow[]
  known: Known
  today: string
  /** Where the issues of several projects are together. */
  showsProject?: boolean | undefined
  /** Whether issues can be put away here. Then what is snoozed is a filter too. */
  canSnooze?: boolean | undefined
  canFilterByCycle?: boolean
}

/** What the filter for snoozed issues can be. The first is the usual one. */
const snoozed = [
  { id: 'hide', name: 'Hide snoozed issues', says: '' },
  { id: 'show', name: 'Include snoozed issues', says: 'all issues, including snoozed' },
  { id: 'only', name: 'Snoozed only', says: 'only snoozed issues' },
] as const

/** Its lines. One is always chosen. */
function SnoozedLines({ view, onView }: Pick<FilterProps, 'view' | 'onView'>) {
  return (
    <MenuSection
      label="Snoozed"
      value={view.snoozed ?? 'hide'}
      onChange={(now) => {
        onView({ ...view, snoozed: now })
      }}
    >
      {snoozed.map(({ id, name }) => (
        <MenuItem key={id} id={id}>{name}</MenuItem>
      ))}
    </MenuSection>
  )
}

function useDays(view: View, onView: FilterProps['onView']) {
  const anchor = useRef<HTMLButtonElement>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const days = conditionBy(view.filter, 'in_status').any[0]
  const read = readNumber(typed ?? '')
  const count = 'value' in read && Number.isSafeInteger(read.value) && read.value >= 0 ? read.value : null
  const tooMany = 'wrong' in read ? read.wrong === TOO_MANY_DIGITS : read.value > Number.MAX_SAFE_INTEGER
  const error = tooMany ? TOO_MANY_DIGITS : 'Write a whole number from 0 on.'
  const apply = () => {
    if (count === null) return
    onView({ ...view, filter: withCondition(view.filter, { by: 'in_status', is: true, any: [count] }) })
    setTyped(null)
  }
  return {
    anchor,
    open: () => { setTyped(String(days ?? '')) },
    question: (
      <FieldAsk
        title="In this status for more than how many days?"
        anchor={anchor}
        returnTo={() => anchor.current}
        isOpen={typed !== null}
        onOpenChange={(open) => { if (!open) setTyped(null) }}
        width={300}
        answers={(close) => (
          <>
            <Button look="primary" isDisabled={count === null} onPress={apply}>Apply filter</Button>
            <Button look="quiet" onPress={close}>Cancel</Button>
          </>
        )}
      >
        <div onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          apply()
        }}>
          <Field label="Days" look="medium" autoFocus inputMode="numeric" value={typed ?? ''} onChange={setTyped}
            error={typed && count === null ? error : undefined} />
        </div>
      </FieldAsk>
    ),
  }
}

/** On a page that doesn't say the project of each issue, only the projects whose issues are there have milestones to
    choose from. */
const near = ({ rows, known, showsProject = false }: Pick<FilterProps, 'rows' | 'known' | 'showsProject'>): Known =>
  showsProject ? known : { ...known, projects: known.projects.filter(({ id }) => rows.some(({ project }) => project === id)) }

/** The button "Filter" with its menu: one line for each kind, and behind it what it can be. */
export function FilterMenu({ view, onView, rows, known, today, showsProject = false, canSnooze = false, canFilterByCycle = true }: FilterProps) {
  const [isOpen, setIsOpen] = useState(false)
  const { anchor, open, question } = useDays(view, onView)
  const kinds = [...filterKinds.filter((by) => (by !== 'project' || showsProject) && (by !== 'milestone' || near({ rows, known, showsProject }).projects.some(({ milestones = [] }) => milestones.length > 0)) && (by !== 'cycle' || canFilterByCycle && known.teams.some((team) => team.cycles)) && (by !== 'estimate' || scalesOf(known).length > 0)), ...(known.fields ?? []).map(({ id }) => `own ${String(id)}` as FilterBy)]
  return (
    <>
      <Menu
        label="Filter"
        width={208}
        search="Filter by"
        isOpen={isOpen}
        onOpenChange={setIsOpen}
        button={<Button ref={anchor} look="quiet" size="snug" icon="filter">Filter</Button>}
      >
        {isOpen && kinds.map((by) => <OneKind key={by} by={by} {...{ view, onView, rows, known, today, showsProject }} />)}
        {isOpen && <MenuItem icon="away" onAction={open}>{filters.in_status.name}</MenuItem>}
        {isOpen && canSnooze && (
          <SubMenu label="Snoozed" icon="moon"><SnoozedLines view={view} onView={onView} /></SubMenu>
        )}
      </Menu>
      {question}
    </>
  )
}

/** What a condition can be, as lines to tick, and "is" or "is not" above them. */
function useKind({ by, view, onView, rows, known, today, showsProject }: FilterProps & { by: FilterBy }) {
  const condition = conditionBy(view.filter, by)
  const choices = useMemo(() => choicesFor(by, rows, by === 'milestone' ? near({ rows, known, showsProject }) : known), [by, rows, known, showsProject])
  const counts = useMemo(() => counted(by, choices, rows, today, view.finished), [by, choices, rows, today, view.finished])
  const set = (now: Condition) => {
    onView({ ...view, filter: withCondition(view.filter, now) })
  }
  return {
    width: 246,
    // The flags are always the same few.
    ...(by !== 'flag' && choices.length >= MANY && { search: `Find: ${kindOf(by, known).name.toLowerCase()}` }),
    head: (
      <>
        {kindOf(by, known).name}
        <Segments
          label={`${kindOf(by, known).name}: is, or is not`}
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
        label={kindOf(by, known).name}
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
  const { name, icon } = kindOf(props.by, props.known)
  return <SubMenu label={name} icon={icon} {...useKind(props)} />
}

export function filtersOn(view: View, canSnooze = false) {
  const on = view.filter.filter(({ any }) => any.length > 0)
  const away = canSnooze ? snoozed.find(({ id }) => id === view.snoozed && id !== 'hide') : undefined
  return on.length > 0 || away ? { on, away } : null
}

/** The conditions that are on, below the bar of the view. Each can be changed there, or
    taken off. Nothing at all as long as there is none. */
export function FilterBar({ found, of, saveView, ...props }: FilterProps & {
  saveView?: ReactNode
  /** How many issues are left, and how many there are without a filter. */
  found: number
  of: number
}) {
  const { view, onView } = props
  const conditions = filtersOn(view, props.canSnooze)
  if (!conditions) return null
  const { on, away } = conditions
  return (
    <div className="issue-filters" role="group" aria-label="Filters">
      {away && (
        <span className="issue-condition">
          <Menu
            label="Snoozed"
            side="bottom start"
            button={
              <Button look="plain" size="small" icon={<Lead icon="moon" size={15} />}>
                <span className="issue-condition-words"><span className="issue-condition-kind">Show</span> {away.says}</span>
              </Button>
            }
          >
            <SnoozedLines view={view} onView={onView} />
          </Menu>
          <IconButton
            icon="close"
            label="Remove snooze filter"
            size={26}
            iconSize={13}
            onPress={() => {
              onView({ ...view, snoozed: 'hide' })
            }}
          />
        </span>
      )}
      {on.map(({ by, any }) => by === 'in_status' ? (
        <DaysCondition key={by} view={view} onView={onView} days={Number(any[0])} />
      ) : <OneCondition key={by} by={by} {...props} />)}
      {saveView}
      <Button
        look="text"
        onPress={() => {
          onView({ ...view, filter: [], ...(away && { snoozed: 'hide' as const }) })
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

function DaysCondition({ view, onView, days }: Pick<FilterProps, 'view' | 'onView'> & { days: number }) {
  const { anchor, open, question } = useDays(view, onView)
  return (
    <span className="issue-condition">
      <Button ref={anchor} look="plain" size="small" icon={<Lead icon="away" size={15} />} onPress={open}>
        <span className="issue-condition-words">In this status for more than {amount(days, 'day')}</span>
      </Button>
      {question}
      <IconButton icon="close" label="Take off the filter for time in this status" size={26} iconSize={13}
        onPress={() => { onView({ ...view, filter: view.filter.filter(({ by }) => by !== 'in_status') }) }} />
    </span>
  )
}

function OneCondition(props: FilterProps & { by: FilterBy }) {
  const { by, view, onView, rows, known } = props
  const { name, icon } = kindOf(by, known)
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
