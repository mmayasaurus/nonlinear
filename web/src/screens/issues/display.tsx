import { Button } from '../../parts/button.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Chip } from '../../parts/tick.tsx'
import type { ColumnsShown } from './another.ts'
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
}

const sortNames: Record<SortBy, string> = {
  hand: 'By hand', priority: 'Priority', updated: 'Last changed', created: 'Newest', due: 'Due', title: 'Title',
}
const showNames: Record<Show, string> = {
  number: 'Number', priority: 'Priority', who: 'Who has it', labels: 'Labels', due: 'Due', done_means: 'Done means', files: 'Files', comments: 'Comments',
}
const finishedNames: Record<View['finished'], string> = { none: 'None', '2 weeks': 'Last 2 weeks', all: 'All' }

const pickable = <K extends string>(names: Record<K, string>) =>
  (Object.entries(names) as [K, string][]).map(([id, name]) => ({ id, name }))

/** The ways to group, by a word that a picker can keep. */
function groupings({ labels }: Known, showsProject: boolean): { id: string; name: string; by: GroupBy }[] {
  const plain = (by: Extract<GroupBy, string>, name: string) => ({ id: by, name, by })
  const groups = [...new Set(labels.flatMap(({ group }) => group ?? []))].sort()
  return [
    plain('status', 'Status'), plain('who', 'Who has it'), plain('priority', 'Priority'),
    ...(showsProject ? [plain('project', 'Project')] : []),
    { id: 'labels', name: 'Label', by: { labels: null } },
    ...groups.map((group) => ({ id: `labels ${group}`, name: `Label: ${group}`, by: { labels: group } })),
    plain('area', 'Area'), plain('parent', 'The issue it is a part of'), plain('nothing', 'Nothing'),
  ]
}

function idOf(by: GroupBy): string {
  return typeof by === 'string' ? by : by.labels === null ? 'labels' : `labels ${by.labels}`
}

/** The button "Display" with what it opens: how the issues are grouped and sorted, and what
    shows on each. Flags always show, so nothing here is about them. */
export function DisplayMenu({ view, onView, usual, kept, known, showsProject = false, columns }: DisplayProps) {
  const ways = groupings(known, showsProject)
  return (
    <Popup label="Display" width={312} button={<Button look="quiet" size="snug" icon="display">Display</Button>}>
      <div className="issue-display">
        <Line name="Group by">
          <Picker
            label="Group by" none="Another way" caret width={214} choices={ways}
            value={idOf(view.groupBy)}
            onChange={(id) => {
              onView({ ...view, groupBy: ways.find((way) => way.id === id)?.by ?? 'status' })
            }}
          />
        </Line>
        <Line name="Sort by">
          {/* Sorted by a heading that a list has no order for, it says which one that is. */}
          <Picker
            label="Sort by" none={columns?.sortedBy ?? ''} caret width={190} choices={pickable(sortNames)}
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
        {columns ? (
          <div className="issue-display-part" role="group" aria-label="Columns">
            <p>Columns</p>
            <div className="issue-display-chips">
              {columns.all.map(({ id, name, isOn }) => (
                <Chip
                  key={id}
                  isOn={isOn}
                  onChange={(now) => {
                    columns.onColumn(id, now)
                  }}
                >
                  {name}
                </Chip>
              ))}
            </div>
          </div>
        ) : (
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
          <p className="issue-display-note">Flags always show.</p>
        </div>
        )}
        <div className="issue-display-part issue-display-foot">
          <span>{kept}</span>
          <Button
            look="text"
            onPress={() => {
              onView({ ...usual, filter: view.filter, layout: view.layout })
              columns?.onUsual()
            }}
          >
            Back to the usual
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
