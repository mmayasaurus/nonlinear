import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { mineViews } from '../../keys.ts'
import { useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Empty } from '../../parts/empty.tsx'
import { Segments } from '../../parts/segments.tsx'
import { hadOf } from '../../store/ops.ts'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import { LiveCalendar } from '../calendar/live.tsx'
import { copyLater } from '../copying.ts'
import { useWorkBeside } from '../crew/live-crew.tsx'
import { searchFor } from '../find/leads.ts'
import { DisplayMenu } from '../issues/display.tsx'
import { FilterBar, FilterMenu } from '../issues/filter.tsx'
import { useWithFinished } from '../issues/finished.ts'
import { Issues, type IssuesProps } from '../issues/issues.tsx'
import { useKeptView } from '../issues/kept-view.ts'
import { LiveFlagWhy } from '../issues/live-why.tsx'
import { LiveLook } from '../issues/look-inside.tsx'
import { usualView, type View } from '../issues/view.ts'
import { useViewSearch, ViewSearch } from '../issues/view-search.tsx'
import { OWNER } from '../issues/words.tsx'
import { Screen } from '../panes/panes.tsx'
import { counted } from '../said/said.ts'
import { useIsBuilt, useKept, useScreenKeys } from '../shell/around.ts'
import { useSaidEdit } from '../shell/noted.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useSnoozing } from '../yours/live-snooze.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { useFields } from '../yours/live-fields.tsx'
import { LiveTable, useTableChoice } from '../table/live.tsx'
import { MovingTeam } from '../team/moving.tsx'
import { groupMine } from './group.ts'
import { MyIssues } from './mine.tsx'

const HOUR = 60 * 60_000
const everyTeam = () => true
const usualMine: View = { ...usualView, layout: 'list', show: ['priority', 'number', 'who'] }

/** "My issues", of all teams, with what the store has. */
export function Mine() {
  const store = useStore()
  const basics = useBasics()
  const { fields } = useFields()
  const known = useMemo(() => ({ ...basics, fields }), [basics, fields])
  const choice = useTableChoice('mine')
  const snoozing = useSnoozing()
  const off = useNotNow()
  const go = useGo()
  const isBuilt = useIsBuilt()
  const undoing = useUndoing()
  const today = useClock(dayAt)
  // For what got done in the last 2 weeks: to the hour is enough.
  const now = useClock((at) => Math.floor(at / HOUR) * HOUR)
  const [view, onView] = useKeptView('mine')
  const allDone = view.finished === 'all'
  const rows = useWithFinished(useRows(), allDone, everyTeam)
  const layout = mineViews.some(({ id }) => id === view.layout) ? view.layout : 'list'
  const effectiveView = useMemo(() => ({ ...view, layout }), [view, layout])
  const [open, onOpenColumns] = useKept<Readonly<Record<string, boolean>>>('mine-columns', {})
  const work = useWorkBeside()
  const [moving, setMoving] = useState<readonly string[]>([])
  const searchHere = useState<string | null>(null)
  const focusFirst = useRef<() => void>(null)

  const all = useMemo(() => {
    const filed = new Set(rows.filter(({ created_by }) => created_by === OWNER).map(({ id }) => id))
    const { own, flagged, filed: others, done } = groupMine(rows, { you: OWNER, isFiled: (id) => filed.has(id), now, allDone })
    return [...own, ...flagged, ...others, ...done]
  }, [rows, now, allDone])

  const onSearchEverything = isBuilt('/search') ? (typed: string) => { go.to(searchFor(typed)) } : undefined
  const hasPage = isBuilt('/issue/:issue')
  const openIssue = (id: string) => { if (hasPage) go.to(addressOf('/issue/:issue', { issue: id })) }
  const listView = useMemo(() => ({ ...effectiveView, groupBy: 'nothing' as const, layout: 'list' as const }), [effectiveView])
  const searched = useViewSearch({ rows: all, snoozing, view: listView, known, today, searchHere, onSearchEverything })
  const groups = useMemo(() => {
    const byId = new Map(all.map((row) => [row.id, row]))
    const ordered = searched.matches.flatMap((row) => (byId.has(row.id) ? [row] : []))
    return groupMine(ordered, { you: OWNER, isFiled: () => true, now, allDone })
  }, [all, searched.matches, now, allDone])

  const focusAfterSwitch = useRef<'segment' | 'main' | null>(null)
  const switcher = '.issues-bar > .segments-medium'
  const changeView = (nextLayout: View['layout']) => {
    if (nextLayout === layout) return
    focusAfterSwitch.current = document.activeElement?.closest(switcher) ? 'segment' : 'main'
    onView({ ...effectiveView, layout: nextLayout })
  }
  useLayoutEffect(() => {
    if (!focusAfterSwitch.current) return
    const main = document.querySelector('main')
    const selected = focusAfterSwitch.current === 'segment' && main?.querySelector<HTMLElement>(`${switcher} .segment[data-selected]`)
    focusAfterSwitch.current = null
    ;(selected || main)?.focus({ preventScroll: true })
  }, [layout])

  useScreenKeys(
    () => (document.activeElement?.closest('[data-issue]') ? 'list' : 'views'),
    (does) => {
      const next = mineViews.find(({ key }) => key === does)
      if (!next) return false
      changeView(next.id)
      return true
    },
  )

  const said = (text: string, ids: readonly string[]) => (events: readonly number[] = []) => { undoing.changed(text, events, ids) }
  const onEdit = useSaidEdit()
  const onTrash = (ids: string[]) => {
    const has = new Map(all.map(({ id, claim }) => [id, hadOf(claim)]))
    const then = said(ids.length === 1 ? `Moved ${ids[0] ?? ''} to Trash.` : `Moved ${counted(ids.length, 'issue')} to Trash.`, ids)
    undoing.sent(store.send({ owner: { trash: ids.map((id) => ({ kind: 'issue', id, held_by: has.get(id) ?? null })) } }, then).answer)
  }
  const onCopy = (ids: string[]) => {
    const text = Promise.all(ids.map((id) => store.call({ window: { as_text: { id } } }))).then((each) => each.join('\n\n---\n\n'))
    copyLater(ids.length === 1 ? (ids[0] ?? '') : counted(ids.length, 'issue'), text)
  }
  const ways = <Segments label="How to look at your issues" size="medium" choices={mineViews} value={layout} onChange={changeView} />
  const filtering = { view: effectiveView, onView, rows: all, known, today, showsProject: true, canSnooze: true }
  const onNew = isBuilt('/new') ? () => { go.to('/new') } : undefined
  const toMove = all.filter(({ id }) => moving.includes(id))
  const why: IssuesProps['why'] = (row, kind) => <LiveFlagWhy row={row} kind={kind} today={today} />

  const allSnoozed = all.length > 0 && all.every(({ id }) => snoozing.of.has(id))
  const shared: IssuesProps = {
    ...work,
    label: 'My issues',
    kept: 'Kept for My issues',
    rows: all,
    snoozing,
    known,
    today,
    view: effectiveView,
    onView,
    usual: usualMine,
    open,
    onOpenColumns,
    onEdit,
    onTrash,
    off,
    ways,
    searchHere,
    showsProject: true,
    looks: LiveLook,
    why,
    onOpen: openIssue,
    onPlace: (to) => {
      const answer = store.place(to, said(to.from === to.status ? `${to.id} has another place in its column.` : `The status of ${to.id} was changed.`, [to.id]))
      undoing.sent(answer)
      return answer
    },
    onMove: known.teams.length > 1 ? setMoving : undefined,
    onCopy,
    onSearchEverything,
    empty: (
      <Empty icon="person" title="No issues yet">
        Issues you own, flag, or create appear here.
      </Empty>
    ),
  }
  const make = onNew && <Button look="primary" icon="plus" off={off} onPress={onNew}>New issue</Button>

  return (
    <>
      {layout === 'list' ? (
        <MyIssues
          {...work}
          {...groups}
          allDone={allDone}
          {...{ known, today, off, onEdit, onTrash, onCopy, why, snoozing }}
          show={effectiveView.show}
          words={searched.word}
          looks={LiveLook}
          onOpen={hasPage ? openIssue : undefined}
          onMove={known.teams.length > 1 ? setMoving : undefined}
          onNew={onNew}
          focusFirst={focusFirst}
          bar={(
            <>
              <div className="issues-bar">
                {ways}
                <span className="issues-bar-end">
                  {searched.control && <ViewSearch {...searched.control} onFirst={() => focusFirst.current?.()} />}
                  <FilterMenu {...filtering} />
                  <DisplayMenu view={effectiveView} onView={onView} usual={usualMine} kept="Kept for My issues" known={known} showsProject without={['groups']} />
                </span>
              </div>
              <FilterBar {...filtering} found={searched.count} of={searched.inPlace} />
              {searched.note}
            </>
          )}
          {...(all.length > 0 && searched.matches.length === 0 && {
            filtered: searched.noHits ?? (allSnoozed ? (
              <Empty title="Everything here is snoozed" icon="moon" actions={<Button onPress={() => { onView({ ...effectiveView, filter: [], snoozed: 'only' }) }}>Show snoozed issues</Button>} />
            ) : (
              <Empty title="No issues match these filters" icon="filter" actions={<Button onPress={() => { onView({ ...effectiveView, filter: [], snoozed: 'hide' }) }}>Clear filters</Button>} />
            )),
          })}
        />
      ) : (
        <Screen title="My issues" sub="Issues you own, flag, or create" right={make}>
          {layout === 'table'
            ? <LiveTable {...shared} place="mine" choice={choice} />
            : layout === 'calendar'
              ? <LiveCalendar {...shared} place="mine" projects={known.projects} />
              : <Issues {...shared} />}
        </Screen>
      )}
      {toMove.length > 0 && <MovingTeam rows={toMove} onClose={() => { setMoving([]) }} />}
    </>
  )
}
