import { useMemo, useState, type ReactNode } from 'react'
import { FromOutside, StatusMark } from '../../../icons/marks.tsx'
import { useClock } from '../../../parts/ago.tsx'
import { dayAt } from '../../../parts/days.ts'
import { Icon } from '../../../icons/icon.tsx'
import { Empty } from '../../../parts/empty.tsx'
import { useNextLine } from '../../../parts/lines.ts'
import { Leads } from '../../../parts/link.tsx'
import { Words } from '../../../parts/long-words.tsx'
import { Title } from '../../../parts/title.tsx'
import { arrange } from '../../../screens/issues/arrange.ts'
import { groupHead } from '../../../screens/issues/words.tsx'
import type { Known, View } from '../../../screens/issues/view.ts'
import type { CrewMember } from '../../../wire/CrewMember.ts'
import type { IssueRow } from '../../../wire/IssueRow.ts'
import type { Around, Waits } from '../../around.ts'
import { Face } from '../../parts/crew-face.tsx'
import { Goes } from '../../parts/goes.tsx'
import { Round, Say } from '../../parts/press.tsx'
import { Place } from '../../parts/screen.tsx'
import { OnItsWay } from '../waiting/waiting.tsx'
import { FilterSheet } from './filter.tsx'
import { saysOf } from './says.tsx'
import './issues.css'

export interface IssuesProps {
  around: Around
  /** Every issue that the phone holds. */
  rows: readonly IssueRow[]
  known: Known
  /** Who is on shift: whoever isn't has an issue, and doesn't work on it. */
  members: readonly Pick<CrewMember, 'crew' | 'on_shift'>[]
  /** What shows. It is this phone's own, and not that of a page on the Mac. */
  view: View
  onView: (view: View) => void
}

/** Issues, in the groups of the list on the Mac: what is stuck first, then by status. Search and
    New issue are at the bottom, because that is what one does here the most. */
export function Issues({ around, rows, known, members, view, onView }: IssuesProps) {
  const today = useClock(dayAt)
  const [isFiltering, setFiltering] = useState(false)
  const groups = useMemo(() => arrange(rows, view, today, known), [rows, view, today, known])
  const found = groups.reduce((sum, group) => sum + group.rows.length, 0)
  const isOn = view.filter.some(({ any }) => any.length > 0)
  const { to } = around
  const isAway = ({ claim }: IssueRow) => members.some(({ crew, on_shift }) => crew.name === claim?.crew && !on_shift)
  return (
    <>
      <Place
        name="Issues"
        tab="issues"
        around={around}
        isWide
        extra={<Round icon="filter" label={isOn ? 'Filter, some issues don’t show' : 'Filter'} onPress={() => { setFiltering(true) }} />}
        low={
          <div className="find-or-new">
            <Leads href={to.search} className="find">
              <Icon name="search" size={22} />Search
            </Leads>
            <Leads href={to.newIssue} label="New issue" className="new">
              <Icon name="plus" size={26} />
            </Leads>
          </div>
        }
      >
        {isOn && (
          <Goes>
            <div className="filtered">
              <p className="small" role="status">{found} of {rows.length} issues show</p>
              <Say onPress={() => { onView({ ...view, filter: [] }) }}>Show all</Say>
            </div>
          </Goes>
        )}
        {groups.map(({ id, of, rows: its }) => (
          <section key={id} className="phone-issues">
            <h2><Words>{groupHead(of, known).title}</Words> <span>{its.length}</span></h2>
            <Lines>
              {its.map((row) => (
                <li key={row.id} data-key={row.id}>
                  <IssueLine row={row} isAway={isAway(row)} href={to.issue(row.id)} known={known} today={today} around={around} waits={around.waits.find(({ issue }) => issue === row.id)} />
                </li>
              ))}
            </Lines>
          </section>
        ))}
        {found === 0 && (
          <div className="nothing-here">
            <Empty icon="mine" title={isOn ? 'No issue is like that' : 'There is no issue yet'}>
              {isOn ? 'Take something off the filter, or show all.' : 'Make the first one with the plus below.'}
            </Empty>
          </div>
        )}
      </Place>
      <FilterSheet isOpen={isFiltering} onClose={() => { setFiltering(false) }} {...{ view, onView, rows, known, today, found }} />
    </>
  )
}

/** An agent can take one of them to another group. Then the next one has the focus. */
function Lines({ children }: { children: ReactNode }) {
  return <ul ref={useNextLine()}>{children}</ul>
}

function IssueLine({ row, isAway, href, known, today, around, waits }: { row: IssueRow; isAway: boolean; href: string; known: Known; today: string; around: Around; waits: Waits | undefined }) {
  const { color, says } = saysOf(row, today, isAway)
  return (
    <Leads href={href} className="row phone-issue">
      <StatusMark kind={row.flags.includes('stuck') ? 'stuck' : row.status_kind} size={23} silent />
      <span className="row-words">
        <span className="row-what"><Title>{row.title}</Title></span>
        <span className="issue-says" data-loud={color !== 'mut' || undefined} style={{ color: `var(--${color})` }}>{row.id}{says !== null && <>, {says}</>}</span>
        {row.claim && <span className="unseen">{row.claim.crew} has it</span>}
        {row.outside && <FromOutside />}
        {waits && <OnItsWay waits={waits} around={around} />}
      </span>
      {row.claim && <Face name={row.claim.crew} crew={known.crew} size={32} />}
    </Leads>
  )
}
