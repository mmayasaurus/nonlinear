import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Button } from '../../parts/button.tsx'
import { Choices } from '../../parts/choices.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { RestOf } from '../../parts/long-list.tsx'
import { few, listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { MovedToTeam } from '../../wire/MovedToTeam.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import type { Known } from '../issues/view.ts'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import { whatStays } from './what-stays.ts'
import './team.css'

interface MoveTeamProps {
  /** The issues that are to go: all of them, or none. */
  rows: readonly IssueRow[]
  known: Known
  /** How many open issues a team has. */
  openIn: (prefix: string) => number
  onClose: () => void
  onMove: (team: TeamView) => void
  isSaving: boolean
  /** Why the server said no. */
  refused?: string | undefined
  off?: string | undefined
}

/** Which team issues go to, and what stays behind. */
export function MoveTeam({ rows, known, openIn, onClose, onMove, isSaving, refused, off }: MoveTeamProps) {
  const from = new Set(rows.map(({ team }) => team))
  const others = known.teams.filter(({ prefix }) => from.size > 1 || !from.has(prefix))
  const [long, setLong] = useState(others.length > 12)
  if (!long && others.length > 12) setLong(true)
  const nothing = others.length === 0 ? 'There is no other team yet.' : undefined
  const [chosen, setChosen] = useState<string | null>(others.length === 1 ? (others[0]?.prefix ?? null) : null)
  const team = others.find(({ prefix }) => prefix === chosen)
  const [first] = rows
  const isOne = rows.length === 1
  const ids = rows.map(({ id }) => id)
  const what = isOne ? (first?.id ?? '') : counted(rows.length, 'issue')
  return (
    <Dialog
      title={`Move ${what} to another team`}
      sub={isOne ? <Words>{first?.title ?? ''}</Words> : few(ids)}
      width={500}
      isOpen={rows.length > 0}
      onClose={onClose}
      actions={
        <>
          <Button onPress={onClose}>Cancel</Button>
          <Button
            look="primary"
            isDisabled={!team}
            isPending={isSaving}
            off={off}
            onPress={() => {
              if (team) onMove(team)
            }}
          >
            {team ? <Words>{`Move ${isOne ? 'it' : 'them'} to ${team.name}`}</Words> : 'Move'}
          </Button>
        </>
      }
    >
      <RestOf names={ids} />
      {!long && nothing ? (
        <p>{nothing}</p>
      ) : long ? (
        <Picker label="Team" nothing={nothing} none="Choose a team" look="field" value={chosen} onChange={setChosen}
          choices={others.map(({ prefix, name }) => ({ id: prefix, name, note: `${prefix} · ${String(openIn(prefix))} open` }))} />
      ) : (
        <Choices
          label="Team"
          hideLabel
          look="lines"
          value={chosen}
          onChange={setChosen}
          choices={others.map(({ prefix, name }) => ({ id: prefix, name, note: `${String(openIn(prefix))} open`, icon: <span className="team-prefix">{prefix}</span> }))}
        />
      )}
      {team && <What rows={rows} team={team} known={known} />}
      {refused !== undefined && <Refused what="Nothing was moved.">{refused}</Refused>}
    </Dialog>
  )
}

function What({ rows, team, known }: { rows: readonly IssueRow[]; team: TeamView; known: Known }) {
  const { projects, labels, ends } = whatStays(rows, team.prefix, known)
  const [first] = rows
  const isOne = rows.length === 1
  const line = (icon: IconName, text: ReactNode) => (
    <li key={icon}>
      <Icon name={icon} size={17} color="mut" />
      <span>{text}</span>
    </li>
  )
  return (
    <ul className="move-what">
      {line('link', isOne ? `The issue gets a new ID. ${first?.id ?? ''} still works, including in branches and pull requests.` : 'The issues get new IDs. Their old IDs still work, including in branches and pull requests.')}
      {projects.length > 0 && line('folder', <Words>{`${isOne ? 'It leaves' : 'They leave'} the ${projects.length === 1 ? 'project' : 'projects'} ${listed(projects)}, which ${projects.length === 1 ? 'stays' : 'stay'} in ${whereFrom(rows, known)}.`}</Words>)}
      {labels.length > 0 && line('tag', <Words>{`${team.name} has no ${labels.length === 1 ? 'label' : 'labels'} ${listed(labels.map((name) => `“${name}”`))}, so ${labels.length === 1 ? 'it comes' : 'they come'} off.`}</Words>)}
      {ends.length > 0 && line('person', <Words>{`${listed(ends)} can’t work in ${team.name}, so ${ends.length === 1 ? 'its claim ends' : 'their claims end'}.`}</Words>)}
    </ul>
  )
}

function whereFrom(rows: readonly IssueRow[], { teams }: Known): string {
  return listed([...new Set(rows.map(({ team }) => teams.find(({ prefix }) => prefix === team)?.name ?? team))])
}

/** What to say once they are there: "TST-23 is WEB-31 now, in Website." and what stayed behind. */
export function movedInWords({ issues }: MovedToTeam, team: string): { text: string; note?: string } {
  const [first] = issues
  if (!first) return { text: `Nothing had to be moved to ${team}.` }
  const labels = [...new Set(issues.flatMap(({ left_labels }) => left_labels))]
  const hasProject = issues.some(({ left_project }) => left_project !== null)
  const isOne = issues.length === 1
  const its = isOne ? 'Its' : 'Their'
  const left = [
    labels.length > 0 && `${labels.length === 1 ? 'label' : 'labels'} ${listed(labels.map((name) => `“${name}”`))}`,
    hasProject && 'project',
  ].filter((one) => one !== false)
  const behind = left.length > 0 && `${its} ${listed(left).replace(' and project', ` and ${its.toLowerCase()} project`)} stayed behind.`
  const hidden = issues.find(({ hidden_status }) => hidden_status !== null)?.hidden_status
  const note = [behind, hidden != null && `${team} hides the status ${hidden}, so no board shows ${isOne ? 'it' : 'all of them'}.`].filter((one) => typeof one === 'string').join(' ')
  return {
    text: isOne ? `${first.from} is ${first.to} now, in ${team}.` : `${String(issues.length)} issues are in ${team} now, with new numbers.`,
    ...(note !== '' && { note }),
  }
}
