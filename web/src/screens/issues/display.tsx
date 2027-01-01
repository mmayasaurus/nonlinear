import { Button } from '../../parts/button.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Chip } from '../../parts/tick.tsx'
import type { ColumnsShown } from './another.ts'
import { scalesOf } from '../estimates/scale.ts'
import { words } from './arrange.ts'
import { shows, type GroupBy, type Known, type Show, type SortBy, type View } from './view.ts'

interface DisplayProps {
  view: View
  onView: (view: View) => void
  /** What this place shows as long as nobody changed it. Filters aren't a part of that. */
  usual: View
  /** What the choice is kept for: "Kept for this project". */
  kept: string
  known: Known
  showsProject?: boolean | undefined
  /** Of a table: its columns, instead of what a row shows. */
  columns?: ColumnsShown | undefined
  /** Another way to look at the issues that has no groups, or shows the same on each: what
      would change nothing there isn't offered. */
  without?: readonly ('groups' | 'show')[]
  /** Extra controls placed above Sort/Finished (e.g. Calendar week start). */
  before?: React.ReactNode
  /** Extra controls placed below Finished (e.g. Calendar project bars, Timeline undated count). */
  after?: React.ReactNode
  /** Custom label for the Sort row (defaults to "Sort by"). */
  sortLabel?: string | undefined
  /** Runs when "Reset display" is pressed, for view-specific controls in `before`/`after`. */
  onReset?: (() => void) | undefined
}

const sortNames: Record<SortBy, string> = {
  cycle: 'Cycle',
  estimate: 'Largest estimate',
  hand: 'By hand', priority: 'Priority', updated: 'Last changed', created: 'Newest', oldest: 'Oldest', due: 'Due', title: 'Title', in_status: 'Longest in status',
}
const showNames: Record<Show, string> = {
  number: 'Number', priority: 'Priority', who: 'Claimed by', labels: 'Labels', due: 'Due', done_means: 'Done means', files: 'Files', comments: 'Comments',
  owner: 'Owner', in_status: 'Time in status',
}
const finishedNames: Record<View['finished'], string> = { none: 'None', '2 weeks': 'Last 2 weeks', all: 'All' }

const pickable = <K extends string>(names: Record<K, string>) =>
  (Object.entries(names) as [K, string][]).map(([id, name]) => ({ id, name }))

/** The ways to group, by a word that a picker can keep. */
function groupings({ labels, fields, teams }: Known, showsProject: boolean): { id: string; name: string; by: GroupBy }[] {
  const plain = (by: Extract<GroupBy, string>, name: string) => ({ id: by, name, by })
  const groups = [...new Set(labels.flatMap(({ group }) => group ?? []))].sort((one, other) => words.compare(one, other))
  return [
    plain('status', 'Status'), plain('who', 'Claimed by'), plain('priority', 'Priority'),
    ...(teams.some((team) => team.cycles) ? [plain('cycle', 'Cycle')] : []),
    ...(scalesOf({ teams }).length > 0 ? [plain('estimate', 'Estimate')] : []),
    ...(showsProject ? [plain('project', 'Project')] : []),
    { id: 'labels', name: 'Label', by: { labels: null } },
    ...groups.map((group) => ({ id: `labels ${group}`, name: `Label: ${group}`, by: { labels: group } })),
    ...(fields ?? []).map((f) => plain(`own ${String(f.id)}` as `own ${number}`, f.name)),
    plain('area', 'Area'), plain('parent', 'Parent issue'), plain('nothing', 'Nothing'),
  ]
}

function idOf(by: GroupBy): string {
  return typeof by === 'string' ? by : by.labels === null ? 'labels' : `labels ${by.labels}`
}

/** The button "Display" with what it opens: how the issues are grouped and sorted, and what
    shows on each. Flags always show, so nothing here is about them. */
export function DisplayMenu({ view, onView, usual, kept, known, showsProject = false, columns, without = [], before, after, sortLabel = 'Sort by', onReset }: DisplayProps) {
  const ways = groupings(known, showsProject)
  return (
    <Popup label="Display" width={columns || before ? 330 : 312} button={<Button look="quiet" size="snug" icon="display">Display</Button>}>
      <div className="issue-display">
        {before}
        {!without.includes('groups') && <Line name="Group by">
          <Picker
            label="Group by" none="Another way" caret width={214} choices={ways}
            value={idOf(view.groupBy)}
            onChange={(id) => {
              onView({ ...view, groupBy: ways.find((way) => way.id === id)?.by ?? 'status' })
            }}
          />
        </Line>}
        <Line name={sortLabel}>
          {/* Sorted by a heading that a list has no order for, it says which one that is. */}
          <Picker
            label={sortLabel} none={columns?.sortedBy ?? ''} caret width={190} choices={[...pickable(sortNames).filter(({ id }) => id !== 'cycle' || (!columns && known.teams.some((team) => team.cycles))).filter(({ id }) => id !== 'estimate' || scalesOf(known).length > 0), ...(known.fields ?? []).map((f) => ({ id: `own ${String(f.id)}` as `own ${number}`, name: f.name }))]}
            value={columns?.sortedBy == null ? view.sortBy : null}
            onChange={(sortBy) => {
              if (columns) columns.onSortBy(sortBy)
              else onView({ ...view, sortBy })
            }}
          />
        </Line>
        <Line name="Finished issues">
          <Picker
            label="Finished issues" none="" caret width={190} choices={pickable(finishedNames)} value={view.finished}
            onChange={(finished) => {
              onView({ ...view, finished })
            }}
          />
        </Line>
        {after}
        {columns ? columns.list : !without.includes('show') && (
        <div className="issue-display-part" role="group" aria-label={`Show on each ${view.layout === 'board' ? 'card' : 'row'}`}>
          <p>Show on each {view.layout === 'board' ? 'card' : 'row'}</p>
          <div className="issue-display-chips">
            {shows.map((show) => (
              <Chip
                key={show}
                isOn={view.show.includes(show)}
                onChange={(isOn) => {
                  onView({ ...view, show: shows.filter((one) => (one === show ? isOn : view.show.includes(one))) })
                }}
              >
                {showNames[show]}
              </Chip>
            ))}
          </div>
          <p className="issue-display-note">Flags always appear. Time in status starts when an issue enters its current status.</p>
        </div>
        )}
        <div className="issue-display-part issue-display-foot">
          <span>{kept}</span>
          <Button
            look="text"
            onPress={() => {
              onView({ ...usual, filter: view.filter, layout: view.layout })
              columns?.onUsual()
              onReset?.()
            }}
          >
            Reset display
          </Button>
        </div>
      </div>
    </Popup>
  )
}

function Line({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div className="issue-display-line">
      {/* The picker has the same name for VoiceOver. */}
      <span aria-hidden="true">{name}</span>
      {children}
    </div>
  )
}
