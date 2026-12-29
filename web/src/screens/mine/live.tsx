import { useMemo } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { nameOfChange } from '../../store/named.ts'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import type { Edit } from '../../wire/Edit.ts'
import { arrange } from '../issues/arrange.ts'
import { FilterBar, FilterMenu } from '../issues/filter.tsx'
import { useKeptView } from '../issues/kept-view.ts'
import { OWNER } from '../issues/words.tsx'
import { useIsBuilt, useScreenKeys } from '../shell/around.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { groupMine } from './group.ts'
import { MyIssues } from './mine.tsx'

const HOUR = 60 * 60_000

/** "My issues", of all teams, with what the store has. */
export function Mine() {
  const store = useStore()
  const known = useBasics()
  const rows = useRows()
  const off = useNotNow()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const undoing = useUndoing()
  const today = useClock(dayAt)
  // For what got done in the last 2 weeks: to the hour is enough.
  const now = useClock((at) => Math.floor(at / HOUR) * HOUR)
  const [view, onView] = useKeptView('mine')

  const all = useMemo(() => {
    const filed = new Set(rows.filter(({ created_by }) => created_by === OWNER).map(({ id }) => id))
    const { own, flagged, filed: others, done } = groupMine(rows, { you: OWNER, isFiled: (id) => filed.has(id), now })
    return [...own, ...flagged, ...others, ...done]
  }, [rows, now])
  // The groups are always the same here. Only what the filter lets through is asked for.
  const shown = useMemo(
    () => arrange(all, { ...view, groupBy: 'nothing', layout: 'list' }, today, known).flatMap((group) => group.rows),
    [all, view, today, known],
  )
  const groups = useMemo(() => {
    const through = new Set(shown)
    return groupMine(all.filter((row) => through.has(row)), { you: OWNER, isFiled: () => true, now })
  }, [all, shown, now])

  useScreenKeys(
    () => (document.activeElement?.matches('[data-issue]') === true ? 'list' : 'page'),
    (does) => {
      if (does !== 'up' && does !== 'down') return false
      // J and K go where the arrows go. The arrows themselves are the list's own.
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: does === 'up' ? 'ArrowUp' : 'ArrowDown', bubbles: true, cancelable: true }))
      return true
    },
  )
  const onEdit = (edits: Edit[]) => {
    const answer = store.edit(edits)
    undoing.sent(answer)
    answer.then(
      (events) => {
        undoing.changed(`${nameOfChange({ edit: edits }, known)} was changed.`, events, edits.flatMap(({ what }) => ('issue' in what ? [what.issue] : [])))
      },
      () => {
        // The window says what was refused, and why.
      },
    )
  }
  const filtering = { view, onView, rows: all, known, today, showsProject: true }
  const hasPage = isBuilt('/issue/:issue')
  return (
    <MyIssues
      {...groups}
      {...{ known, today, onEdit, off }}
      hrefOf={(id) => (hasPage ? addressOf('/issue/:issue', { issue: id }) : undefined)}
      onNew={isBuilt('/new') ? () => { go.to('/new') } : undefined}
      bar={all.length > 0 && (
        <>
          <div className="issues-bar">
            <span className="issues-bar-end"><FilterMenu {...filtering} /></span>
          </div>
          <FilterBar {...filtering} found={shown.length} of={all.length} />
        </>
      )}
      {...(all.length > 0 && shown.length === 0 && {
        filtered: (
          <Empty title="No issue fits these filters" icon="filter" actions={<Button onPress={() => { onView({ ...view, filter: [] }) }}>Show all</Button>} />
        ),
      })}
    />
  )
}
