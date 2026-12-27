import type { ReactElement, ReactNode } from 'react'
import { Header } from 'react-aria-components/Header'
import { ListBox, ListBoxItem, ListBoxSection } from 'react-aria-components/ListBox'
import { Icon } from '../../icons/icon.tsx'
import { Flag, PriorityMark, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { daysOver, Overdue, useClock, When } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import { flagsToShow } from '../panes/flags.ts'
import { Quiet, Screen } from '../panes/panes.tsx'
import './mine.css'

export interface MyIssuesProps {
  /** `groupMine` makes these. */
  own: readonly IssueRow[]
  flagged: readonly IssueRow[]
  filed: readonly IssueRow[]
  done: readonly IssueRow[]
  crew: readonly CrewView[]
  projects: readonly ProjectView[]
  hrefOf: (issue: string) => string
  onNew: () => void
  /** The bar with the ways to look at it, the filter and the display menu. */
  bar?: ReactNode
  off?: string | undefined
}

/** "My issues": what the owner owns, flagged or filed. */
export function MyIssues({ own, flagged, filed, done, crew, projects, hrefOf, onNew, bar, off }: MyIssuesProps) {
  const groups: { key: string; name: string; mark: ReactElement; rows: readonly IssueRow[] }[] = [
    { key: 'own', name: 'You own', mark: <Icon name="person" size={17} />, rows: own },
    { key: 'flagged', name: 'Flagged by you', mark: <Icon name="flag" size={17} />, rows: flagged },
    { key: 'filed', name: 'Filed by you', mark: <Icon name="write" size={17} />, rows: filed },
    { key: 'done', name: 'Done in the last 2 weeks', mark: <StatusMark kind="done" silent />, rows: done },
  ].filter(({ rows }) => rows.length > 0)
  const make = <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>
  if (groups.length === 0) {
    return (
      <Screen title="My issues" sub="What you own, flagged or filed" right={make}>
        <Quiet>
          <Empty icon="person" title="Nothing here is yours yet">
            Issues that you own, flagged or filed stand here, and what of them got done in the last 2 weeks.
          </Empty>
        </Quiet>
      </Screen>
    )
  }
  return (
    <Screen title="My issues" sub="What you own, flagged or filed" right={make}>
      {bar}
      <ListBox aria-label="My issues" className="mine" selectionMode="none">
        {groups.map(({ key, name, mark, rows }) => (
          <ListBoxSection key={key} id={key}>
            <Header className="mine-group">{mark}{name}<span>{rows.length}</span></Header>
            {rows.map((row) => (
              <ListBoxItem key={row.id} id={row.id} href={hrefOf(row.id)} className="mine-row" textValue={`${row.id}, ${row.title}`}>
                <Row row={row} crew={crew} project={projects.find(({ id }) => id === row.project)} />
              </ListBoxItem>
            ))}
          </ListBoxSection>
        ))}
      </ListBox>
    </Screen>
  )
}

function Row({ row, crew, project }: { row: IssueRow; crew: readonly CrewView[]; project: ProjectView | undefined }) {
  const who = row.claim?.crew
  return (
    <>
      <PriorityMark level={row.priority} />
      <span className="mine-id">{row.id}</span>
      <StatusMark kind={row.status_kind} />
      <span className="mine-title"><Words>{row.title}</Words></span>
      <Flags row={row} />
      <span className="mine-project">{project && <><ProjectMark color={project.color} size={15} /><span><Words>{project.name}</Words></span></>}</span>
      <span className="mine-who">
        {who !== undefined && <><Portrait name={who} face={crew.find(({ name }) => name === who)?.portrait} size={20} /><span aria-hidden="true"><Words>{who}</Words></span></>}
      </span>
      <span className="mine-when"><When at={row.finished_at ?? row.updated_at} form="day" /></span>
    </>
  )
}

/** Two of them, and in a small window one. The rest is a number. */
function Flags({ row }: { row: IssueRow }) {
  const isLate = useClock((now) => row.due_on !== null && row.finished_at === null && daysOver(row.due_on, now) > 0)
  const all = flagsToShow(row, isLate)
  if (all.length === 0) return null
  return (
    <span className="mine-flags">
      {all.slice(0, 2).map(({ kind, words }) => (
        <Flag key={kind} kind={kind}>{kind === 'overdue' && row.due_on !== null ? <Overdue on={row.due_on} /> : words}</Flag>
      ))}
      {all.length > 1 && <span className={all.length > 2 ? 'mine-more' : 'mine-more mine-more-small'}>
        <span className="mine-more-wide">+{all.length - 2}</span><span className="mine-more-narrow">+{all.length - 1}</span>
      </span>}
    </span>
  )
}
