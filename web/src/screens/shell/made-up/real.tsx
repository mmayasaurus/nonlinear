// Screens as they will be, in the window that is made up, so that what the two do to each other can
// be tried before anybody puts them into ../../all.ts. The rows come from the server of the test,
// and the issue and the crew are the gallery's.
import { useMemo, useState } from 'react'
import { accounts, members } from '../../../gallery/crew-samples.ts'
import { OneIssue } from '../../../gallery/issue.tsx'
import { dayAt } from '../../../parts/days.ts'
import { Empty } from '../../../parts/empty.tsx'
import { PageHead } from '../../../parts/page-head.tsx'
import { toast } from '../../../parts/toast.tsx'
import { useBasics, useRows } from '../../../store/hooks.tsx'
import type { TrashItem } from '../../../wire/TrashItem.ts'
import { SampleCrewContext } from '../../../gallery/crew-context.tsx'
import { WhoIsThere } from '../../crew/who-is-there.tsx'
import { Issues } from '../../issues/issues.tsx'
import { usualView, type View } from '../../issues/view.ts'
import { Opened, PaneList, Panes, Screen } from '../../panes/panes.tsx'
import { Trash } from '../../trash/trash.tsx'
import { useGo } from '../router.tsx'
import type { Line } from '../screen.ts'

const ISSUE = '/real/issue'
const nothing = () => undefined
const says = (text: string) => () => {
  toast({ text })
}

function RealList() {
  const rows = useRows()
  const { teams, projects, labels, crew } = useBasics()
  const known = useMemo(() => ({ teams, projects, labels, crew }), [teams, projects, labels, crew])
  const [view, setView] = useState<View>(usualView)
  const [today] = useState(() => dayAt(Date.now()))
  const go = useGo()
  return (
    <>
      <PageHead title="The real list" />
      <Issues
        label="Real issues"
        kept="Kept for this team"
        rows={rows}
        known={known}
        today={today}
        view={view}
        onView={setView}
        usual={usualView}
        showsProject
        empty={<Empty title="There is nothing here yet" icon="list" />}
        onSearchEverything={nothing}
        whoIsOpen={null}
        onWho={nothing}
        onOpen={() => {
          go.to(ISSUE)
        }}
        onEdit={says('Something would change')}
        onTrash={nothing}
        onMove={nothing}
        onCopy={nothing}
      />
    </>
  )
}

function RealIssue() {
  return <OneIssue around={(page) => page} />
}

function RealPanes() {
  const rows = useRows()
  const [open, setOpen] = useState<string | null>(null)
  // Every second one begins with a letter that is a shortcut.
  const who = (at: number) => (at % 2 === 0 ? 'agent-a' : 'crew-b')
  return (
    <Screen title="Real panes">
      <Panes>
        <PaneList
          label="Lines"
          open={open}
          onOpen={setOpen}
          groups={[{ key: 'all', title: 'All of them', items: rows.map(({ id, title }, at) => ({ key: id, said: `${who(at)}, ${title}`, content: <>{who(at)}, {id}</> })) }]}
        />
        <Opened>{open ?? 'Nothing is open'}</Opened>
      </Panes>
    </Screen>
  )
}

const CREW = '/real/crew'
function RealCrew() {
  return (
    <WhoIsThere
      contextSettings={<SampleCrewContext />}
      members={members}
      retired={[]}
      accounts={accounts}
      links={{ issue: () => ISSUE, pull: () => ISSUE, agent: () => CREW, questions: () => CREW, accounts: CREW }}
      writing={{ drafts: {}, write: nothing, putAway: nothing, throwAway: nothing }}
      onAdd={nothing}
      onChange={nothing}
      onShowSignOn={nothing}
      onRetire={nothing}
      onBringBack={nothing}
    />
  )
}

const thrown = ['An older layout', 'A second try', 'Written twice'].map((title, at): TrashItem => ({
  kind: 'issue',
  id: `TST-${String(at + 1)}`,
  title,
  by: 'owner',
  at: Date.now() - (at + 1) * 3_600_000,
  event: 900 + at,
  holds: { open_issues: 0, finished_issues: 0, projects: 0, pages: 0, milestones: 0, updates: 0, project_leads: [], labels: 0, files: 0, versions: 0, comments: 0, canvases: 0, notes: 0, facts: 0, messages: 0 },
  on: null,
  author: null,
  fact: null,
  project: null,
  outside: false,
  copy_with: [], shared_projects: [],
}))

function RealTrash() {
  return (
    <Trash
      trash={{ items: thrown, in_backups_until: null, backup_folder_unreadable: false, other_copies: 0, unfinished: false, files_that_stay: { sent_again: 0, maybe_of_a_newer_copy: 0 }, files_may_stay_longer: [] }}
      puttingBack={[]}
      onPutBack={nothing}
      onEmpty={nothing}
    />
  )
}

export const real: readonly Line[] = [
  { address: '/real/list', name: 'The real list', screen: RealList },
  { address: ISSUE, name: 'The real page of an issue', screen: RealIssue },
  { address: '/real/panes', name: 'Real panes', screen: RealPanes },
  { address: CREW, name: 'The real crew', screen: RealCrew },
  { address: '/real/trash', name: 'The real trash', screen: RealTrash },
]
