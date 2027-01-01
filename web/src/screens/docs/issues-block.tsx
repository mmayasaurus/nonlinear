import { useCallback, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useClock } from '../../parts/ago.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Button } from '../../parts/button.tsx'
import { dayAt } from '../../parts/days.ts'
import { Leads } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import type { IssuesBlockProps } from '../../parts/page/blocks.ts'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import { Icon } from '../../icons/icon.tsx'
import { PriorityMark, StatusMark } from '../../icons/marks.tsx'
import { useAnswer, useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssuesBlock as Block } from '../../wire/IssuesBlock.ts'
import { FilterBar, FilterMenu } from '../issues/filter.tsx'
import { usualView, type Filter, type Known, type View } from '../issues/view.ts'
import { Face, statusOf, whoName } from '../issues/words.tsx'
import { addressOf } from '../shell/screen.ts'
import { useSavedViews } from '../yours/saved-views.tsx'
import '../issues/issues.css'

type Choice = Pick<Block, 'team' | 'view'> & { filter: Filter }

const withBegun = (written: Filter, begun: Filter): Filter => [
  ...written.filter(({ by, any }) => any.length > 0 || !begun.some((one) => one.by === by)),
  ...begun.filter(({ by }) => !written.some((one) => one.by === by && one.any.length > 0)),
]

/** So many lists of a window are read by themselves. Each can show fifty issues, and nothing that
    counts how much a page shows knows of them. */
const AT_ONCE = 20
/** The lists that are there, in the order in which they came. */
let here: readonly string[] = []
const listening = new Set<() => void>()
const nowHere = (all: readonly string[]) => {
  here = all
  for (const tell of listening) tell()
}

/** A live list of issues in a page. The core reads its lines, so an agent gets the same list. */
export function IssuesBlock(props: IssuesBlockProps) {
  const id = useId()
  const [isAsked, ask] = useState(false)
  const join = useCallback((tell: () => void) => {
    listening.add(tell)
    nowHere([...here, id])
    return () => {
      listening.delete(tell)
      nowHere(here.filter((one) => one !== id))
    }
  }, [id])
  const at = useSyncExternalStore(join, () => here.indexOf(id))
  if (at === -1) return <div className="page-issues"><p role="status" className="page-issues-says">Loading issues…</p></div>
  if (isAsked || at < AT_ONCE) return <Shown {...props} />
  return <div className="page-issues"><Button look="quiet" size="small" onPress={() => { ask(true) }}>Show issues</Button></div>
}

function Shown({ text, onText }: IssuesBlockProps) {
  const store = useStore()
  const off = useNotNow()
  const latest = useRef(0)
  useLayoutEffect(() => () => { latest.current++ }, [text])
  const { teams, projects, labels, crew } = useBasics()
  const { answer, problem } = useBlock(text, 0)
  const { answer: views = [] } = useSavedViews()
  const all = useRows()
  const today = useClock(dayAt)
  /** “Is not” was chosen, and nothing yet that it is about. The text has no line for that. */
  const [begun, begin] = useState<Filter>([])
  // A second choice can come before the first one's lines have come back.
  const [pending, setPending] = useState<{ text: string; choice: Choice }>()
  if (pending && pending.text !== text) setPending(undefined)
  if (!answer) return <div className="page-issues"><p role="status" className="page-issues-says">{problem ?? 'Loading issues…'}</p></div>
  const { unknown, total: count } = answer
  const now: Choice = pending?.text === text ? pending.choice : { team: answer.team, view: answer.view, filter: withBegun(answer.filter as unknown as Filter, begun) }
  const known: Known = { teams, projects, labels, crew }
  const change = (to: Partial<Choice>) => {
    if (off !== undefined) return
    const request = ++latest.current
    const { team, view, filter } = { ...now, ...to }
    setPending({ text, choice: { team, view, filter } })
    store.call({ window: { issues_lines: { text, team, view, filter: filter.map((one) => ({ ...one, any: [...one.any] })) } } }).then((lines) => {
      if (request !== latest.current) return
      setPending(undefined)
      begin(filter.filter(({ any }) => any.length === 0))
      onText?.(lines)
    }, (why: unknown) => {
      if (request !== latest.current) return
      setPending(undefined)
      toast({ text: 'The list wasn’t changed.', note: why instanceof Error ? why.message : String(why), wrong: true })
    })
  }
  const view: View = { ...usualView, filter: now.filter }
  const open = all.filter(({ status_kind: kind, team }) => !['done', 'canceled', 'duplicate'].includes(kind) && (now.team === null || team === now.team))
  const filtering = { view, onView: ({ filter }: View) => { change({ filter }) }, rows: open, known, today, showsProject: true }
  const saved = views.find(({ id }) => id === now.view)
  return (
    <section className="page-issues" aria-label="Issues">
      <AllOff value={off}>
        <div className="page-issues-head">
          <Icon name="list" size={16} color="mut" />
          <strong>{saved ? <Words>{saved.name}</Words> : 'Open issues'}</strong>
          <span role="status">{count}</span>
          {onText && (
            <span className="page-issues-does">
              {teams.length > 1 && (
                <Menu label="Team" search={teams.length >= 12 ? 'Find a team' : undefined} button={<Button look="quiet" size="small">{teams.find(({ prefix }) => prefix === now.team)?.name ?? 'All teams'}</Button>}>
                  <MenuSection label="Team" value={now.team ?? ''} onChange={(to: string) => { change({ team: to === '' ? null : to }) }}>
                    <MenuItem id="">All teams</MenuItem>
                    {teams.map(({ prefix, name }) => <MenuItem key={prefix} id={prefix}>{name}</MenuItem>)}
                  </MenuSection>
                </Menu>
              )}
              {views.length > 0 && (
                <Menu label="Saved view" search={views.length >= 12 ? 'Find a saved view' : undefined} button={<Button look="quiet" size="small">{saved ? 'Saved view' : 'Use a saved view'}</Button>}>
                  <MenuSection label="Saved view" value={String(now.view ?? '')} onChange={(to: string) => { change({ view: to === '' ? null : Number(to) }) }}>
                    <MenuItem id="">No saved view</MenuItem>
                    {views.map(({ id, name }) => <MenuItem key={id} id={String(id)}>{name}</MenuItem>)}
                  </MenuSection>
                </Menu>
              )}
              <FilterMenu {...filtering} canFilterByCycle={false} />
            </span>
          )}
        </div>
        {onText && <FilterBar {...filtering} found={count} of={open.length} />}
      </AllOff>
      {unknown.map((line, i) => (
        <p key={`${String(i)} ${line}`} className="page-issues-says"><Icon name="flag" size={14} /> This line wasn’t recognized. It’s unchanged: <code><Words>{line}</Words></code></p>
      ))}
      {count === 0 ? <p className="page-issues-says">No matching open issues.</p> : <Matches key={text} text={text} first={answer} known={known} />}
    </section>
  )
}

function useBlock(text: string, offset: number) {
  return useAnswer({ issues_block: { text, offset } }, { anyIssue: true, parts: ['teams', 'projects', 'labels', 'crew', 'views'] })
}

function Matches({ text, first, known }: { text: string; first: Block; known: Known }) {
  const [extra, show] = useState(0)
  const limit = Math.max(1, Math.ceil(first.waiting / 50)) * 50 + extra
  const more = Math.min(50, first.total - limit)
  return <>
    <div className="page-issues-rows">
      {first.rows.map((row) => <Row key={row.id} row={row} known={known} />)}
      {Array.from({ length: Math.ceil((Math.min(first.total, limit) - 50) / 50) }, (_, i) =>
        <Next key={i} text={text} offset={(i + 1) * 50} known={known} />)}
    </div>
    {more > 0 && <Button again look="quiet" size="small" onPress={() => { show(extra + 50) }}>Show {more} more</Button>}
    {extra > 0 && <Button look="quiet" size="small" onPress={() => { show(0) }}>Show fewer</Button>}
  </>
}

function Next({ text, offset, known }: { text: string; offset: number; known: Known }) {
  const { answer, problem } = useBlock(text, offset)
  if (!answer) return <p role="status">{problem ?? 'Loading issues…'}</p>
  return answer.rows.map((row) => <Row key={row.id} row={row} known={known} />)
}

function Row({ row, known }: { row: IssueRow; known: Known }) {
  return (
    <Leads href={addressOf('/issue/:issue', { issue: row.id })} className="issue-row">
      <PriorityMark level={row.priority} />
      <span className="issue-number">{row.id}</span>
      <StatusMark kind={row.status_kind} name={statusOf(row, known)} />
      <span className="issue-row-title"><Title lines={2}>{row.title}</Title></span>
      {row.claim && <span className="page-issues-who"><Face name={row.claim.crew} known={known} size={20} />{whoName(row.claim.crew)}</span>}
    </Leads>
  )
}
