// Screens as they will be, in the window that is made up, so that what the two do to each other can
// be tried before anybody puts them into ../../all.ts. The rows come from the server of the test,
// and the issue is one of the gallery's.
import { useMemo, useState } from 'react'
import { OneIssue } from '../../../gallery/issue.tsx'
import { dayAt } from '../../../parts/days.ts'
import { Empty } from '../../../parts/empty.tsx'
import { toast } from '../../../parts/toast.tsx'
import { useBasics, useRows } from '../../../store/hooks.tsx'
import { Issues } from '../../issues/issues.tsx'
import { usualView, type View } from '../../issues/view.ts'
import { Opened, PaneList, Panes, Screen } from '../../panes/panes.tsx'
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
      <h1 className="unseen">The real list</h1>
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

export const real: readonly Line[] = [
  { address: '/real/list', name: 'The real list', screen: RealList },
  { address: ISSUE, name: 'The real page of an issue', screen: RealIssue },
  { address: '/real/panes', name: 'Real panes', screen: RealPanes },
]
