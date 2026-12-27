import type { ReactElement, RefObject } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useAsked } from './claim-question.tsx'
import { choicesFor, labelChoices, lines, NONE, projectChoices, TickSections } from './choices.tsx'
import { toLabel, toOwner, toPriority, toProject, toStatus } from './edits.ts'
import type { Changing } from './rows.ts'
import type { Known } from './view.ts'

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
)

const names: Record<Changing, string> = { status: 'Status', priority: 'Priority', labels: 'Labels', project: 'Project', owners: 'Owner' }

/** So many lines and more get one to search with. */
const MANY = 8

/** What all of them have, or `null` if they differ. */
function common<T>(rows: readonly IssueRow[], of: (row: IssueRow) => T): T | null {
  const [first, ...others] = rows.map(of)
  return first !== undefined && others.every((one) => one === first) ? first : null
}

/** The menu that changes the status, the priority, the labels, the project or the owner of
    some issues at once. What all of them have is chosen in it. It stands in a
    `ClaimQuestion`, and that asks before a claim ends. */
export function ChangeMenu({ what, rows, known, off, ...hung }: ChangeMenuProps) {
  const teams = new Set(rows.map(({ team }) => team))
  const change = useAsked()
  const send = (edits: Edit[]) => {
    change(edits, 'button' in hung ? hung.asksOn : hung.anchor)
  }
  const label = rows.length === 1 ? `${names[what]} of ${rows[0]?.id ?? ''}` : `${names[what]} of ${String(rows.length)} issues`
  const menu = (choices: number, children: ReactElement) => (
    <Menu label={label} side="bottom start" width={240} {...(choices >= MANY && { search: names[what] })} {...hung}>
      {children}
    </Menu>
  )
  /** One of the lines, and nothing is chosen in them if the issues differ. */
  const oneOf = (choices: ReturnType<typeof choicesFor>, value: string | null, onChange: (id: string) => void) =>
    menu(choices.length, <MenuSection label={names[what]} value={value} onChange={onChange}>{lines(choices, undefined, off)}</MenuSection>)

  switch (what) {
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
      return oneOf(
        choicesFor('owner', rows, known).sort((one, other) => Number(other.id === NONE) - Number(one.id === NONE))
          .map((choice) => (choice.id === NONE ? { ...choice, name: 'Nobody', icon: 'nobody' as const } : choice)),
        common(rows, ({ owners }) => (owners.length === 0 ? NONE : owners.join(', '))),
        (id) => {
          send(toOwner(rows, id === NONE ? null : id))
        },
      )
    case 'project': {
      // A project belongs to one team.
      if (teams.size > 1) return menu(0, <MenuItem off="They are in different teams, and a project belongs to one.">No project for all of them</MenuItem>)
      const choices = [
        ...projectChoices({ ...known, projects: known.projects.filter(({ team }) => teams.has(team)) }),
        { id: NONE, values: [null], name: 'No project', icon: 'close' as const },
      ]
      return oneOf(choices, common(rows, ({ project }) => (project === null ? NONE : String(project))), (id) => {
        send(toProject(rows, id === NONE ? null : Number(id)))
      })
    }
    case 'labels': {
      const choices = labelChoices({ ...known, labels: known.labels.filter(({ team }) => team === null || (teams.size === 1 && teams.has(team))) })
      return menu(
        choices.length,
        <TickSections
          label={names[what]}
          choices={choices}
          off={off}
          value={choices.filter(({ id }) => rows.every(({ labels }) => labels.includes(Number(id)))).map(({ id }) => id)}
          onChange={(id, isOn) => {
            send(toLabel(rows, Number(id), isOn, known))
          }}
        />,
      )
    }
  }
}
