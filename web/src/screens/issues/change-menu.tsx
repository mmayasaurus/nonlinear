import type { ReactElement, RefObject } from 'react'
import type { IconName } from '../../icons/icons.ts'
import { PriorityMark, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { capsFor } from '../../keys.ts'
import { Keys } from '../../parts/keys.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Menu, MenuItem, MenuSection, SubMenu } from '../../parts/menu.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { scaleOf } from '../estimates/scale.ts'
import { SizePopup } from '../estimates/size-popup.tsx'
import { useAsSeen } from '../issue/as-seen.ts'
import { useAsked } from './claim-question.tsx'
import { choicesFor, cycleChoices, labelChoices, lines, MANY, NONE, projectChoices, TickSections } from './choices.tsx'
import { fromSeen, toCycle, toEstimate, toLabel, toMilestone, toOwner, toPriority, toProject, toStatus, withLabel } from './edits.ts'
import type { Changing } from './rows.ts'
import type { Known } from './view.ts'
import { isOfTeam } from './of-team.ts'

type Property = Exclude<Changing, 'starts_on' | 'due_on' | 'estimate'>
type ChoiceLine = { name: string; icon: IconName | ReactElement; caps?: string[] }

const bar: Property[] = ['status', 'priority', 'labels', 'cycle', 'project', 'owners']
const menu: Property[] = ['status', 'priority', 'owners', 'labels', 'project', 'milestone', 'cycle']

/** The same changes as the bar, with the current marks for a single issue. */
export function rowChanges(rows: readonly IssueRow[], known: Known, where: 'bar' | 'menu' = 'bar') {
  const [first] = rows
  const one = where === 'menu' && rows.length === 1 ? first : undefined
  const choices: Record<Property, ChoiceLine> = {
    status: { name: 'Status', icon: <StatusMark kind={one?.status_kind ?? 'progress'} size={16} silent />, caps: capsFor('status') },
    priority: { name: 'Priority', icon: <PriorityMark level={one?.priority ?? 2} size={15} silent />, caps: capsFor('priority') },
    labels: { name: where === 'bar' ? 'Label' : 'Labels', icon: 'tag', caps: capsFor('label') },
    cycle: { name: 'Cycle', icon: 'cycle', caps: capsFor('cycle') },
    project: { name: 'Project', icon: <ProjectMark color={null} /> },
    owners: { name: 'Owner', icon: 'person', caps: capsFor('owner') },
    milestone: { name: 'Milestone', icon: 'goal' },
  }
  return (where === 'bar' ? bar : menu).filter((what) => {
    if (what === 'cycle') return known.teams.some((team) => team.cycles && rows.every((row) => row.team === team.prefix))
    if (what === 'milestone') return known.projects.some((project) => project.id === first?.project && project.milestones?.length && rows.every((row) => row.project === project.id))
    return true
  }).map((what) => ({ what, ...choices[what] }))
}

type ChangeMenuProps = {
  what: Changing
  /** The issues that change, one or many. */
  rows: readonly IssueRow[]
  known: Known
  off?: string | undefined
  onOpenChange?: (isOpen: boolean) => void
  returnTo?: ReturnTo
} & (
  | {
      button: ReactElement
      isOpen?: boolean
      /** What the question hangs on, if a claim would end. */
      asksOn: RefObject<Element | null>
    }
  /** It hangs on a row or a card. */
  | { anchor: RefObject<Element | null>; isOpen: boolean }
  | { anchor: RefObject<Element | null>; submenu: ChoiceLine }
)

const names: Record<Changing, string> = { cycle: 'Cycle', estimate: 'Estimate', status: 'Status', priority: 'Priority', labels: 'Labels', project: 'Project', milestone: 'Milestone', owners: 'Owners', starts_on: 'Start date', due_on: 'Due date' }

/** What all of them have, or `null` if they differ. */
function common<T>(rows: readonly IssueRow[], of: (row: IssueRow) => T): T | null {
  const [first, ...others] = rows.map(of)
  return first !== undefined && others.every((one) => one === first) ? first : null
}

/** The menu that changes the status, the priority, the labels, the project or the owner of
    some issues at once. What all of them have is chosen in it. It stands in a
    `ClaimQuestion`, and that asks before a claim ends. */
export function ChangeMenu({ what, rows, known, off, ...hung }: ChangeMenuProps) {
  const seen = useAsSeen(rows, 'submenu' in hung ? undefined : hung.isOpen)
  const teams = new Set(rows.map(({ team }) => team))
  const change = useAsked()
  const send = (edits: Edit[]) => {
    change(fromSeen(edits, seen.from), 'button' in hung ? hung.asksOn : hung.anchor)
  }
  const label = rows.length === 1 ? `${names[what]} of ${rows[0]?.id ?? ''}` : `${names[what]} of ${String(rows.length)} issues`
  const menu = (choices: number, children: ReactElement) => {
    const search = choices >= MANY ? names[what] : undefined
    if ('submenu' in hung) {
      const { name, icon, caps } = hung.submenu
      return (
        <SubMenu label={name} icon={icon} off={off} right={caps && <Keys press={caps} silent />} width={240} search={search} onOpenChange={seen.onOpenChange}>
          {children}
        </SubMenu>
      )
    }
    return <Menu label={label} side="bottom start" width={240} search={search} {...hung}>{children}</Menu>
  }
  /** One of the lines, and nothing is chosen in them if the issues differ. */
  const oneOf = (choices: ReturnType<typeof choicesFor>, value: string | null, onChange: (id: string) => void) =>
    menu(choices.length, <MenuSection label={names[what]} value={value} onChange={onChange}>{lines(choices, undefined, off)}</MenuSection>)

  /** Lines to tick. One that only some of the issues have is ticked by half. */
  const some = (choices: ReturnType<typeof choicesFor>, of: (row: IssueRow) => readonly string[], onChange: (id: string, isOn: boolean) => void) => {
    const count = (id: string) => rows.filter((row) => of(row).includes(id)).length
    return menu(
      choices.length,
      <TickSections
        label={names[what]}
        choices={choices}
        off={off}
        value={choices.filter(({ id }) => count(id) === rows.length).map(({ id }) => id)}
        some={choices.filter(({ id }) => count(id) > 0 && count(id) < rows.length).map(({ id }) => id)}
        onChange={onChange}
      />,
    )
  }

  switch (what) {
    case 'estimate': {
      if ('submenu' in hung) return null
      const scale = teams.size === 1 ? scaleOf(known, rows[0]?.team) : undefined
      if (off !== undefined || !scale) return menu(0, <MenuItem off={off ?? 'Select issues from one team that uses estimates.'}>Choose an estimate</MenuItem>)
      return <SizePopup {...hung} label={label} issues={rows} estimates={scale} value={common(rows, ({ estimate }) => estimate ?? null)} onPick={(to) => { send(toEstimate(rows, to)) }} />
    }
    case 'starts_on':
    case 'due_on': {
      if ('submenu' in hung) return null
      if (off !== undefined) return menu(0, <MenuItem off={off}>{names[what]}</MenuItem>)
      const [first] = seen.from
      const value = seen.from.every((row) => row[what] === first?.[what]) ? first?.[what] : undefined
      return (
        <DayPick
          {...hung}
          label={label}
          value={value}
          onChange={(to) => {
            send(rows.map((row) => ({
              what: { issue: row.id }, changes: [{ field: what, from: row[what], to }],
            })))
          }}
        />
      )
    }
    case 'status': {
      const their = known.teams.filter(({ prefix }) => teams.has(prefix))
      // Only what each of their teams has.
      const choices = choicesFor('status', rows, { ...known, teams: their })
        .filter(({ values }) => their.every(({ statuses }) => statuses.some(({ id, hidden }) => !hidden && values.includes(id))))
      return oneOf(choices, common(rows, ({ status }) => choices.find(({ values }) => values.includes(status))?.id ?? null), (id) => {
        const values = choices.find((choice) => choice.id === id)?.values ?? []
        send(toStatus(rows, values.filter((value) => typeof value === 'number'), known))
      })
    }
    case 'priority':
      return oneOf(choicesFor('priority', rows, known), common(rows, ({ priority }) => String(priority)), (id) => {
        send(toPriority(rows, Number(id)))
      })
    case 'owners':
      return some(choicesFor('owner', rows, known).filter(({ id }) => id !== NONE), ({ owners }) => owners, (id, isOn) => {
        send(toOwner(rows, id, isOn))
      })
    case 'cycle': {
      if (teams.size > 1) return menu(0, <MenuItem off="Select issues from one team.">Choose a cycle</MenuItem>)
      const choices = cycleChoices(known.teams.find(({ prefix }) => teams.has(prefix)))
        .map(({ id, name }) => ({ id: String(id), name, values: [id], icon: 'cycle' as const }))
      return oneOf([...choices, { id: NONE, name: 'No cycle', values: [null], icon: 'close' }],
        common(rows, ({ cycle }) => cycle == null ? NONE : String(cycle)), (id) => { send(toCycle(rows, id === NONE ? null : Number(id))) })
    }
    case 'project': {
      // A project belongs to one team.
      if (teams.size > 1) return menu(0, <MenuItem off="They are in different teams, and a project belongs to one.">No project for all of them</MenuItem>)
      const choices = [
        ...projectChoices({ ...known, projects: known.projects.filter((one) => rows.every((row) => isOfTeam(one, row.team))) }),
        { id: NONE, values: [null], name: 'No project', icon: 'close' as const },
      ]
      return oneOf(choices, common(rows, ({ project }) => (project === null ? NONE : String(project))), (id) => {
        send(toProject(rows, id === NONE ? null : Number(id)))
      })
    }
    case 'milestone': {
      const [first] = rows
      const milestones = known.projects.find(({ id }) => id === first?.project)?.milestones ?? []
      // A milestone is a part of one project.
      if (first === undefined || rows.some(({ project }) => project !== first.project) || milestones.length === 0) {
        return menu(0, <MenuItem off={first?.project == null || milestones.length > 0 ? 'Choose issues of one project first. A milestone belongs to one.' : 'Add one on the project’s Plan page first.'}>No milestone to choose</MenuItem>)
      }
      const choices = [
        ...milestones.map(({ id, name }) => ({ id: String(id), values: [id], name, icon: 'goal' as const })),
        { id: NONE, values: [null], name: 'No milestone', icon: 'close' as const },
      ]
      return oneOf(choices, common(rows, ({ milestone }) => (milestone === undefined ? NONE : String(milestone))), (id) => {
        send(toMilestone(rows, id === NONE ? null : Number(id)))
      })
    }
    case 'labels': {
      const choices = labelChoices({ ...known, labels: known.labels.filter(({ team }) => team === null || (teams.size === 1 && teams.has(team))) })
      return some(choices, ({ labels }) => labels.map(String), (id, isOn) => {
        send(toLabel(rows, Number(id), isOn, known, seen.from))
        // It stays open, and what was ticked here is no surprise to the next tick.
        seen.chose(withLabel(seen.from, Number(id), isOn, known))
      })
    }
  }
}
