import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ReactFlow, type FinalConnectionState, type ReactFlowInstance } from '@xyflow/react'
import '@xyflow/react/dist/base.css'
import { WhileHere } from '../../parts/while-here.tsx'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useLines } from '../../parts/lines.ts'
import { useOpenLink } from '../../parts/link.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { Op } from '../../wire/Op.ts'
import { NoMatches, useViewSearch, ViewSearch, type SearchHere } from '../issues/view-search.tsx'
import { leavingHere, useRowMenu, type RowActions } from '../issues/row-menu.tsx'
import { ChangeMenu } from '../issues/change-menu.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { FilterBar, FilterMenu } from '../issues/filter.tsx'
import { finishes } from '../issues/flags.ts'
import { IssueList } from '../issues/list.tsx'
import { useOwnChanges } from '../issues/own-changes.ts'
import { useRows, type Changing } from '../issues/rows.ts'
import type { Known, View } from '../issues/view.ts'
import { issues as counted } from '../issues/words.tsx'
import '../issues/issues.css'
import { Around, handlesOf, IssueBox, type BoxNode } from './box.tsx'
import type { Measure } from './chain.ts'
import { DrawingSaid } from './drawing.tsx'
import { Line, LineDrawn, type LineEdge } from './lines.tsx'
import { inOrder, type LinkedRow, type Tie } from './links.ts'
import { Note } from './note.tsx'
import { HIGH, wayOf, type Places } from './places.ts'
import { aloneSaid, boxSaid, tieGoneSaid, tieSaid } from './said.ts'
import { sightOf, startOf, steady } from './sight.ts'
import { LineMenu, LinesMenu, PickIssue, whyNot, type How } from './tie-menus.tsx'
import { useMap } from './use-map.ts'
import { stepFrom } from './ways.ts'
import './map.css'

/** What the map sends, in the server's own words. Each is one step, so one undo takes it back. */
export type MapOp = Extract<Op, { edit: unknown } | { relate: unknown } | { unrelate: unknown }>

export interface IssueMapProps extends RowActions, SearchHere {
  /** All that the place has. The view decides which of them show. */
  rows: readonly LinkedRow[]
  /** All issues that the window knows, those of the place too. A chain goes through any of them. */
  all: readonly LinkedRow[]
  known: Known
  /** A dependency can cross teams even when the filters belong to just one team. */
  acrossTeams?: Known
  /** Like "2026-12-26". */
  today: string
  view: View
  onView: (view: View) => void
  /** "Kept for this project" */
  kept: string
  showsProject?: boolean | undefined
  /** What makes a chain long. */
  longestBy: Measure
  onLongestBy: (measure: Measure) => void
  /** The other ways to look at the same issues, at the left of the bar. */
  ways?: ReactNode
  saveView?: ReactNode
  onOpen: (id: string) => void
  /** Every change goes out here. The map sends nothing by itself: whoever shows it does, and tells
      ⌘Z of it (`undoing.sent`). */
  onSend: (op: MapOp) => void
  /** Why nothing can be changed now. */
  off?: string | undefined
  /** Instead of the map, if the place has no issue at all: an `Empty`. */
  empty: ReactNode
}

const nodeTypes = { issue: IssueBox }
const edgeTypes = { line: Line }
const measures = [{ id: 'steps', name: 'Steps' }, { id: 'days', name: 'Planned days' }] as const
const [NEAREST, FURTHEST, CLOSER] = [2, 0.1, 1.25]
/** For so long, in milliseconds, what was sent from here counts as one's own when it comes. */
const OWN = 1_000
const nobody: ReadonlySet<string> = new Set()

/** What hangs on the map: one at a time. */
type Open =
  | { what: 'lines'; id: string }
  /** The other issue of a new line. `id` is the one that it begins or ends at. */
  | { what: 'pick'; id: string; how: How; isFirst?: boolean }
  /** On a map with nothing on it: which issue has to wait. */
  | { what: 'waits' }
  | { what: 'line'; tie: Tie }
  | { what: Changing; id: string }

/** Which issue waits for which: every one that does, or that holds another one up, as a box, with
    lines between them, and the longest chain drawn thicker. */
export function IssueMap(props: IssueMapProps) {
  const { rows, all, acrossTeams: known = props.known, today, view, onView, kept, showsProject, longestBy, onLongestBy, ways, onOpen, onSend, off, empty } = props
  const around = useRef<HTMLDivElement>(null)
  const flow = useRef<ReactFlowInstance<BoxNode, LineEdge> | null>(null)

  // ---------- What shows ----------

  const unfinished = useMemo(() => ({ ...view, finished: 'none' } as const), [view])
  const { matches, word, inPlace, count, control, note, noHits } = useViewSearch({ ...props, view: unfinished })
  const inView = useMemo(() => [...matches].sort((one, other) => inOrder(one.id, other.id)), [matches])
  const [opened, setOpened] = useState<readonly string[]>([])
  const [isAll, setIsAll] = useState(false)
  const wanted = useMemo(() => ({ measure: longestBy, opened, isAll }), [longestBy, opened, isAll])
  /** The issue at which the line begins that somebody draws now. */
  const [from, setFrom] = useState<string | null>(null)
  const { now, isWorking, isAwaited, failed, again } = useMap(all, inView, JSON.stringify([view, word]), wanted, from !== null)
  const byId = useMemo(() => new Map(all.map((row) => [row.id, row])), [all])
  const map = now?.map
  const wide = now?.places.size.wide ?? 0
  // What went altogether since the last answer isn't drawn any more. The next answer says the rest.
  const places = useMemo(() => now?.places.boxes.filter(({ id }) => byId.has(id)) ?? [], [now, byId])
  const order = useMemo(() => places.map(({ id }) => id), [places])

  /** The one box that Tab comes to. It is always drawn, also out of sight, or the focus would fall
      out of the page when somebody moves the map. */
  const [stop, setStop] = useState<{ id: string | null; order: readonly string[] }>({ id: null, order: [] })
  /** The box that gets the focus once it is on the map: a new line brought it, or the button that
      had the focus goes. */
  const [landing, setLanding] = useState<{ id: string; over?: string | null } | null>(null)
  /** React Flow says a moment after its first picture that it can be moved. Until then the map would
      stand in the corner, and jump. */
  const [isReady, setIsReady] = useState(false)
  if (isReady && order.length === 0) setIsReady(false)
  /** What VoiceOver hears. */
  const [said, setSaid] = useState({ text: '', at: 0 })
  const say = (text: string) => {
    setSaid(({ at }) => ({ text, at: at + 1 }))
  }
  if (stop.order !== order) {
    const i = stop.id === null ? -1 : stop.order.indexOf(stop.id)
    const there = new Set(order)
    // The same that `useLines` gives the focus to: the next one, else the one before.
    const next = i < 0 ? undefined : [stop.id, ...stop.order.slice(i + 1), ...stop.order.slice(0, i).reverse()].find((id) => id !== null && there.has(id))
    const lands = stop.order.length === 0 && landing && there.has(landing.id) ? landing.id : undefined
    // Whoever was on the map is on the page now, and there is nothing left that has a name.
    if (stop.order.length > 0 && order.length === 0 && rows.length > 0) say(`Nothing ${view.filter.length > 0 ? 'that fits these filters ' : ''}waits for anything any more.`)
    setStop({ id: lands ?? next ?? map?.chain.ids.find((id) => there.has(id)) ?? order[0] ?? null, order })
  }
  const goTo = (id: string) => {
    setStop((was) => (was.id === id ? was : { ...was, id }))
  }

  // ---------- Whose doing it was ----------

  const own = useOwnChanges(all)
  const tied = useRef(new Map<string, Tie & { isOn: boolean; at: number }>())
  const ownEnds = useRef(new Set<string>())
  const isGone = (id: string) => finishes(byId.get(id)?.status_kind ?? 'done')
  const placed = useMemo(() => new Set(order), [order])
  const [expanded, expand] = useState({ word, extra: 0 })
  if (expanded.word !== word) expand({ word, extra: 0 })
  const { beside, total, more, extra } = useMemo(() => {
    const waiting = [], working = [], others = []
    if (word && !isAwaited && !failed) {
      for (const row of inView) {
        if (placed.has(row.id)) continue
        if (row.flags.some((flag) => flag === 'waiting_on_you' || flag === 'needs_your_check' || flag === 'needs_owner')) waiting.push(row)
        else if (row.claim || row.status_kind === 'progress') working.push(row)
        else others.push(row)
      }
    }
    const found = [...waiting, ...working, ...others]
    const first = Math.max(15, waiting.length)
    const beside = found.slice(0, first + expanded.extra)
    const extra = Math.max(0, beside.length - first)
    return { beside, extra, total: found.length, more: Math.min(100, found.length - beside.length) }
  }, [word, isAwaited, failed, inView, placed, expanded.extra])
  const backToList = (parent: HTMLElement) => parent.querySelector<HTMLElement>('.map-list-step button') ?? parent
  const lists = useMemo(() => [{ id: 'map', keys: order }, { id: 'beside', keys: beside.map(({ id }) => id) }], [order, beside])
  /** Whether all that changed since the last map was asked for here: another filter, days instead
      of steps, or more of it. An agent's change always brings new rows, and an issue in the trash
      goes before the next map is there. And the first map is no change at all. */
  const wasHere = useRef(false)
  const was = useRef({ all, order, now, view, word, wanted })
  useLayoutEffect(() => {
    const before = was.current
    if (before.now === now && before.order === order) return
    wasHere.current = before.now === null || (all === before.all && (view !== before.view || word !== before.word || wanted !== before.wanted))
    // Only the map on which the line came or went was our doing. Either end can go
    // into the trash even before the worker answers.
    ownEnds.current.clear()
    for (const [key, { from, to, isOn, at }] of tied.current) {
      if (Date.now() - at > OWN || isGone(from) || isGone(to)) {
        tied.current.delete(key)
        continue
      }
      const same = (tie: Tie) => tie.from === from && tie.to === to
      if (before.now === now || before.now?.map.ties.some(same) === isOn || map?.ties.some(same) !== isOn) continue
      tied.current.delete(key)
      if ((byId.get(to)?.blocked_by.includes(from) ?? false) !== isOn) continue
      ownEnds.current.add(from)
      ownEnds.current.add(to)
    }
    was.current = { all, order, now, view, word, wanted }
  })
  const isOwn = (id: string) => {
    if (wasHere.current) return true
    return own.isOwnChange(id) || ownEnds.current.has(id)
  }
  const { line, returnTo, focusOn } = useLines({ around, shown: lists, isOwn })
  const find = (id: string) => around.current?.querySelector<HTMLElement>(`.map-box[data-issue="${CSS.escape(id)}"]`)

  // ---------- Where one is on the map ----------

  const reveal = (id: string) => {
    const box = places.find((one) => one.id === id)
    const pane = around.current?.querySelector('.react-flow')?.getBoundingClientRect()
    if (!box || !pane || !flow.current) return
    const note = around.current?.querySelector('.map-note')?.getBoundingClientRect()
    const seen = flow.current.getViewport()
    const next = sightOf(seen, { ...box, width: wide, height: HIGH }, {
      width: pane.width, height: pane.height,
      note: note ? { right: note.right - pane.left, bottom: note.bottom - pane.top } : { right: 0, bottom: 0 },
    })
    if (next.x !== seen.x || next.y !== seen.y) flow.current.setViewport(next).catch(() => undefined)
  }
  /** The beginning of the longest chain. */
  const toStart = () => {
    const first = map?.chain.ids[0] ?? order[0]
    const pane = around.current?.querySelector('.react-flow')?.getBoundingClientRect()
    const note = around.current?.querySelector('.map-note')?.getBoundingClientRect()
    const words = note && pane ? { left: note.left - pane.left, right: note.right - pane.left, bottom: note.bottom - pane.top } : { left: 28, right: 0, bottom: 0 }
    flow.current?.setViewport(startOf(places, words, { width: pane?.width ?? 0, height: pane?.height ?? 0 })).catch(() => undefined)
    if (first !== undefined) reveal(first)
  }
  /** To a step of the longest chain that is out of sight. It comes to where the map begins, so that
      as many as fit stand behind it. */
  const goOn = (step: number) => {
    const box = places.find(({ id }) => id === map?.chain.ids[step - 1])
    const seen = flow.current?.getViewport()
    if (!box || !seen) return
    flow.current?.setViewport({ ...seen, x: 28 - box.x * seen.zoom }).catch(() => undefined)
    reveal(box.id)
    // The button that was pressed goes.
    goFocus(box.id)
  }
  /** It may be far out of sight. So it is drawn first, and then it gets the focus. */
  const goFocus = (id: string) => {
    flushSync(() => { goTo(id) })
    const box = find(id)
    if (box) box.focus({ preventScroll: true })
    else focusOn(id)
  }
  const focusFirst = () => {
    const first = inView.find(({ id }) => placed.has(id))
    if (first) goFocus(first.id)
    else if (beside[0]) focusOn(beside[0].id)
  }
  // The worker may still be drawing the previous search when the key arrives.
  const [waitingFor, setWaitingFor] = useState<string | null>(null)
  const focusWhenDrawn = useEffectEvent(() => {
    setWaitingFor(null)
    if (waitingFor === word && around.current?.querySelector('.issue-search input:focus')) focusFirst()
  })
  useEffect(() => {
    if (waitingFor === null || isAwaited || (order.length > 0 && !isReady)) return
    const frame = requestAnimationFrame(focusWhenDrawn)
    return () => { cancelAnimationFrame(frame) }
  }, [waitingFor, isAwaited, order, isReady])
  const drawn = useRef<{ places: Places | null; measure: Measure }>({ places: null, measure: longestBy })
  const settle = useEffectEvent(() => {
    const before = drawn.current
    if (!now || before.places === now.places) return
    drawn.current = { places: now.places, measure: now.map.measure }
    if (!before.places || before.measure !== now.map.measure) {
      toStart()
      return
    }
    // Whoever looks at a box still has it there, wherever it stands on the new map.
    const seen = flow.current?.getViewport()
    if (!seen || !flow.current) return
    const pane = around.current?.querySelector('.react-flow')?.getBoundingClientRect()
    const middle = { x: ((pane?.width ?? 0) / 2 - seen.x) / seen.zoom - wide / 2, y: ((pane?.height ?? 0) / 2 - seen.y) / seen.zoom - HIGH / 2 }
    const far = ({ x, y }: { x: number; y: number }) => (x - middle.x) ** 2 + (y - middle.y) ** 2
    const olds = new Map(before.places.boxes.map((box) => [box.id, box]))
    const both = now.places.boxes.flatMap((box) => {
      const old = olds.get(box.id)
      return old ? [{ id: box.id, old, box }] : []
    })
    const at = both.find(({ id }) => id === document.activeElement?.getAttribute('data-issue')) ??
      both.reduce<(typeof both)[number] | undefined>((best, one) => (best && far(best.old) <= far(one.old) ? best : one), undefined)
    if (at) flow.current.setViewport(steady(seen, at.old, at.box)).catch(() => undefined)
  })
  useLayoutEffect(() => {
    settle()
  }, [now])

  const landed = useRef<{ id: string } | null>(null)
  const land = useEffectEvent(() => {
    if (!landing || landing === landed.current || !order.includes(landing.id) || isAwaited) return
    landed.current = landing
    // Whoever went somewhere else meanwhile stays there.
    const has = document.activeElement
    const isPutThere = landing.over != null && has?.getAttribute('data-issue') === landing.over
    if (has && has !== document.body && has.tagName !== 'MAIN' && !isPutThere && !has.closest('.map-note, .issues-empty, .pop')) return
    focusOn(landing.id)
  })
  useEffect(() => {
    land()
  }, [order, landing, isAwaited])

  // ---------- Lines ----------

  const handOn = (op: MapOp) => {
    if ('edit' in op) own.noteSent(op.edit)
    onSend(op)
  }
  const sendTie = (tie: Tie, isOn: boolean) => {
    tied.current.set(wayOf(tie), { ...tie, isOn, at: Date.now() })
    const its = { from: tie.from, kind: 'blocks', to: tie.to }
    handOn(isOn ? { relate: its } : { unrelate: its })
    say(isOn ? `${tieSaid(tie)} now.` : tieGoneSaid(tie))
  }
  const goneSaid = (id: string) => `${id} ${byId.has(id) ? 'was finished' : 'went into the trash'} meanwhile, so no line was drawn.`
  /** Draws a line, if it can be now. An agent may have finished one of the two meanwhile. */
  const draw = (tie: Tie): boolean => {
    const gone = [tie.from, tie.to].find(isGone)
    const why = off ?? (gone === undefined ? whyNot(all, tie) : goneSaid(gone))
    if (why !== undefined) toast({ text: why, wrong: true })
    else sendTie(tie, true)
    return why === undefined
  }
  const onEnd = (_: unknown, { toNode }: FinalConnectionState) => {
    setFrom(null)
    if (from === null || !toNode || toNode.id === from) return
    draw({ from, to: toNode.id })
  }
  /** Since the last press began, a line was drawn: what is let go then is no press on a box. */
  const hasDrawn = useRef(false)
  const untie = (tie: Tie) => {
    if (byId.get(tie.to)?.blocked_by.includes(tie.from)) sendTie(tie, false)
    else toast({ text: `${tie.to} doesn’t wait for ${tie.from} any more. Somebody else took the line away.` })
  }

  // ---------- What hangs on it ----------

  const [open, setOpen] = useState<Open | null>(null)
  const close = () => {
    // Choosing something may have opened the next one already.
    setOpen((is) => (is === open ? null : is))
  }
  const opener = useRef<HTMLSpanElement>(null)
  const ground = useRef<HTMLDivElement>(null)
  /** Where a menu hangs that belongs to a place and not to a box: a box can go while it is open. */
  const [spotAt, setSpotAt] = useState({ left: 0, top: 0 })
  const hangAt = (x: number, y: number) => {
    const its = ground.current?.getBoundingClientRect()
    if (its) setSpotAt({ left: Math.max(0, Math.min(x - its.left, its.width - 1)), top: Math.max(0, Math.min(y - its.top, its.height - 1)) })
  }
  const hangBelow = (one: Element | null | undefined) => {
    const its = one?.getBoundingClientRect()
    if (its) hangAt(its.left, its.bottom)
  }
  const spot = useRef<HTMLSpanElement>(null)
  // What it is about is gone. It doesn't come back with it.
  const about = open === null || open.what === 'pick' ? [] : 'id' in open ? [open.id] : 'tie' in open ? [open.tie.from, open.tie.to] : []
  if (open && about.some((id) => !byId.has(id))) setOpen(null)
  else if (open && 'id' in open && open.what !== 'pick' && !order.includes(open.id)) setOpen(null)
  else if (open?.what === 'line' && map && !map.ties.some(({ from: one, to }) => one === open.tie.from && to === open.tie.to)) setOpen(null)
  const pick = open?.what === 'pick' ? open : null
  /** An agent took away the issue that somebody draws a line from, or looks for another one to. */
  const [missed, setMissed] = useState<{ text: string } | null>(null)
  if (from !== null && !byId.has(from)) {
    setFrom(null)
    setMissed({ text: goneSaid(from) })
  }
  if (pick && isGone(pick.id)) {
    setOpen(null)
    setMissed({ text: goneSaid(pick.id) })
  }
  useEffect(() => {
    if (missed) toast({ text: missed.text, wrong: true })
  }, [missed])
  const tieOf = (other: string): Tie => (pick?.how === 'blocks' ? { from: pick.id, to: other } : { from: other, to: pick?.id ?? '' })

  // ---------- The keys ----------

  const boxRows = useMemo(() => order.flatMap((id) => byId.get(id) ?? []), [order, byId])
  const shown = useMemo(() => [...boxRows, ...beside], [boxRows, beside])
  const menu = useRowMenu({ ...props, ...leavingHere(props, own.noteTrashed), known, shown, line, returnTo, isDragging: from !== null })
  const { around: keys } = useRows({
    known, today, show: view.show, onEdit: (edits: Edit[]) => { handOn({ edit: edits }) }, onOpen,
    groups: useMemo(() => [{ id: 'map', of: { by: 'nothing' as const }, rows: boxRows }], [boxRows]),
    chosen: nobody,
    onChange: (what, { id }) => {
      if (what === 'snooze') return
      reveal(id)
      setOpen({ what, id })
    },
  })
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { target, key, metaKey, ctrlKey, altKey, shiftKey } = event
    if (!(target instanceof HTMLElement) || event.defaultPrevented) return
    // The buttons stand beside the issue link. Only arrows go on from them.
    const id = target instanceof HTMLButtonElement && key.startsWith('Arrow')
      ? target.closest<HTMLElement>('.react-flow__node')?.dataset['id']
      : target.dataset['issue']
    if (id === undefined || !map) return
    if (!metaKey && !ctrlKey && !altKey && !shiftKey) {
      if (key === 'Enter') {
        event.preventDefault()
        onOpen(id)
        return
      }
      const next = stepFrom(places, map.ties, id, key)
      if (next !== null) {
        event.preventDefault()
        // With the focus the map moves to it.
        goFocus(next)
        return
      }
      if (key.startsWith('Arrow')) event.preventDefault()
    }
    // X chooses one of several, and there is no bar for several here.
    if (key.toLowerCase() !== 'x') keys.onKeyDown(event)
  }
  const giveUp = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== 'Escape' || from === null) return
    event.stopPropagation()
    setFrom(null)
  })
  /** Nobody holds the button any more, and nothing said so: it was let go outside of the window, or
      something else took the end of the press. */
  const letGo = useEffectEvent((event: PointerEvent) => {
    if (from !== null && (event.type === 'pointercancel' || (event.pointerType === 'mouse' && event.buttons === 0))) setFrom(null)
  })
  useEffect(() => {
    window.addEventListener('keydown', giveUp, true)
    window.addEventListener('pointermove', letGo, true)
    window.addEventListener('pointercancel', letGo, true)
    return () => {
      window.removeEventListener('keydown', giveUp, true)
      window.removeEventListener('pointermove', letGo, true)
      window.removeEventListener('pointercancel', letGo, true)
    }
  }, [])

  // ---------- Boxes and lines, as React Flow wants them ----------

  const mainTeam = useMemo(() => {
    const count = new Map<string, number>()
    for (const { team } of rows) count.set(team, (count.get(team) ?? 0) + 1)
    return [...count].sort((one, other) => other[1] - one[1])[0]?.[0]
  }, [rows])
  /** The boxes of the last picture. One of which nothing changed stays the same object, and React
      Flow doesn't draw it anew. */
  const [made] = useState(() => new Map<string, BoxNode>())
  if (made.size > 2 * order.length + 100) made.clear()
  const nodes = useMemo(() => {
    if (!map) return []
    const boxes = new Map(map.boxes.map((box) => [box.id, box]))
    const inCircles = new Set(map.circles.flat())
    const handles = handlesOf(wide)
    return places.flatMap(({ id, x, y }): BoxNode[] => {
      const [row, box] = [byId.get(id), boxes.get(id)]
      if (!row || !box) return []
      const isStop = stop.id === id
      const isBeforeStop = box.step !== null && stop.id !== null && map.chain.ids[box.step] === stop.id
      const isInCircle = inCircles.has(id)
      const team = row.team === mainTeam ? null : (known.teams.find(({ prefix }) => prefix === row.team)?.name ?? row.team)
      const text = boxSaid(row, { box, steps: map.chain.ids.length, isInCircle, team }, known, today)
      const old = made.get(id)
      if (
        old && old.data.row === row && old.data.said === text && old.data.isStop === isStop && old.data.isBeforeStop === isBeforeStop && old.width === wide && old.position.x === x && old.position.y === y &&
        old.data.box.more === box.more && old.data.box.step === box.step && old.data.box.canBegin === box.canBegin && old.data.box.blockedByCircle === box.blockedByCircle && old.data.team === team
      ) return [old]
      const node: BoxNode = {
        id, type: 'issue', position: { x, y }, width: wide, height: HIGH, handles,
        // The only thing that keeps a box out of sight in the page. See docs/notes/map-trial.md.
        dragging: isStop,
        data: { row, box, said: text, team, isInCircle, isStop, isBeforeStop },
        // The box itself is what has a role and a name.
        domAttributes: { 'aria-roledescription': undefined },
      }
      made.set(id, node)
      return [node]
    })
  }, [map, places, byId, stop.id, mainTeam, known, today, made, wide])
  const picked = open?.what === 'line' ? wayOf(open.tie) : null
  const edges = useMemo(() => {
    if (!map) return []
    const hidden = new Set(map.boxes.filter(({ isHidden }) => isHidden).map(({ id }) => id))
    // The chain comes last, so that it lies over the others.
    return [...map.ties].filter((tie) => tie.from !== tie.to && byId.has(tie.from) && byId.has(tie.to)).sort((one, other) => Number(one.isChain) - Number(other.isChain)).map((tie): LineEdge => ({
      id: wayOf(tie), type: 'line', source: tie.from, target: tie.to,
      data: { isChain: tie.isChain, isHidden: hidden.has(tie.from) || hidden.has(tie.to), isPicked: picked === wayOf(tie), by: now.places.ways[wayOf(tie)] ?? [], end: now.places.ends[wayOf(tie)] ?? 0, wide: now.places.size.wide },
      // Each box says its lines in words.
      domAttributes: { 'aria-hidden': true, 'aria-roledescription': undefined },
    }))
  }, [map, now, byId, picked])

  const onLines = useCallback((id: string) => {
    // The menu hangs on the box, and the focus comes back to it.
    around.current?.querySelector<HTMLElement>(`.map-box[data-issue="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
    setOpen({ what: 'lines', id })
  }, [])
  const onMore = useCallback((id: string) => {
    // The button goes with what it draws.
    around.current?.querySelector<HTMLElement>(`.map-box[data-issue="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
    setOpened((is) => [...is, id])
  }, [])
  const latest = useRef({ onOpen, goOn })
  useEffect(() => {
    latest.current = { onOpen, goOn }
  })
  const opens = useCallback((id: string) => { latest.current.onOpen(id) }, [])
  const onStep = useCallback((step: number) => { latest.current.goOn(step) }, [])
  const chain = useMemo(() => {
    const at = new Map(now?.places.boxes.map((box) => [box.id, box]))
    return now?.map.chain.ids.flatMap((id) => at.get(id) ?? []) ?? []
  }, [now])
  const boxes = useMemo(() => ({ known, onOpen: opens, onMore, onLines, onStep, chain, wide }), [known, opens, onMore, onLines, onStep, chain, wide])

  // ---------- The credit ----------

  const openLink = useOpenLink()
  const hasFlow = order.length > 0
  useEffect(() => {
    // WebKit's Tab passes by a plain link, and this one is React Flow's own.
    around.current?.querySelector<HTMLElement>('.react-flow__attribution a')?.setAttribute('tabindex', '0')
  }, [hasFlow])

  // ---------- The page ----------

  const filtering = {
    view: unfinished, rows, known: props.known, today, showsProject, canSnooze: props.snoozing !== undefined,
    onView: (next: View) => { onView({ ...next, finished: view.finished }) },
  }
  const showAll = () => { onView({ ...view, filter: [], snoozed: 'hide' }) }
  const alone = aloneSaid(map?.alone ?? 0)
  let instead: ReactNode = null
  if (rows.length === 0) instead = empty
  else if (noHits) instead = noHits
  else if (failed) instead = <Empty title="The map couldn’t be drawn" icon="map" actions={<Button onPress={again}>Try again</Button>}>Your issues are all there. Only this way to look at them doesn’t work now.</Empty>
  else if (word && map && !hasFlow) instead = <Empty title="No matching issues have dependencies" icon="search" />
  else if (inView.length === 0 && (view.filter.length > 0 || view.snoozed === 'only')) instead = <NoMatches onShowAll={showAll} />
  else if (map && !hasFlow && view.filter.length > 0) {
    instead = (
      <Empty
        title="Nothing that fits these filters waits for anything"
        icon="filter"
        actions={
          <>
            <Button onPress={showAll}>Show all</Button>
            <span ref={opener}>
              <Button look="quiet" off={off} onPress={() => {
                hangBelow(opener.current)
                setOpen({ what: 'waits' })
              }}>
                Tie two issues together…
              </Button>
            </span>
          </>
        }
      >
        {`${counted(inView.length)} ${inView.length === 1 ? 'matches' : 'match'} your filter, and none of them is tied to another.`}
      </Empty>
    )
  }
  else if (map && !hasFlow) {
    instead = (
      <Empty
        title="Nothing waits for anything"
        icon="map"
        actions={<span ref={opener}><Button off={off} onPress={() => {
          hangBelow(opener.current)
          setOpen({ what: 'waits' })
        }}>Tie two issues together…</Button></span>}
      >
        Sometimes one issue can only begin after another. Tie the two together, and a line shows it here.
      </Empty>
    )
  }
  const longest = (
    <Segments label="Longest by" value={longestBy} onChange={onLongestBy} choices={measures} />
  )
  const hung = { returnTo, off, onClose: close }
  const button = () => opener.current?.querySelector('button') ?? returnTo()
  const single = open !== null && 'id' in open && open.what !== 'lines' && open.what !== 'pick' ? { what: open.what, row: byId.get(open.id) } : null
  return (
    <ClaimQuestion {...{ rows: all, shown, known, returnTo, off }} onEdit={(edits) => { handOn({ edit: edits }) }}>
      <div className="issues map" ref={around}>
        <div className="issues-bar">
          {ways}
          <span className="map-longest"><span aria-hidden="true">Longest by</span>{longest}</span>
          <span className="issues-bar-end">
            {control && <ViewSearch {...control} onFirst={() => {
              if (!inView.length || failed) return
              if (isAwaited || (hasFlow && !isReady)) setWaitingFor(word)
              else focusFirst()
            }} />}
            <FilterMenu {...filtering} />
            <Popup label="Display" width={312} button={<Button look="quiet" size="snug" icon="display">Display</Button>}>
              <div className="issue-display">
                <div className="issue-display-line"><span aria-hidden="true">Longest by</span>{longest}</div>
                <div className="issue-display-part issue-display-foot"><span>{kept}</span></div>
              </div>
            </Popup>
          </span>
        </div>
        <FilterBar {...filtering} saveView={props.saveView} found={count} of={inPlace} />
        {note}
        <div className="issues-place" ref={ground} {...menu.events}>
          {instead ? <div className="issues-empty">{instead}</div> : (
            <div
              className="map-ground"
              aria-busy={isWorking || (hasFlow && !isReady)}
              data-ready={isReady || undefined}
              onKeyDown={onKeyDown}
              onFocus={({ target }) => {
                const id = target.dataset['issue']
                if (id === undefined) return
                goTo(id)
                if (target.matches(':focus-visible')) reveal(id)
              }}
              onPointerDownCapture={() => { hasDrawn.current = false }}
              onClickCapture={(event) => {
                // A click without a pointer, of VoiceOver, has no count.
                if (hasDrawn.current && event.detail > 0) {
                  event.stopPropagation()
                  return
                }
                const link = (event.target as Element).closest<HTMLAnchorElement>('.react-flow__attribution a')
                if (!link) return
                // Nothing can make the window itself go there.
                event.preventDefault()
                openLink?.(link.href)
              }}
            >
              <p id="map-how" className="unseen">The arrow to the right goes to what waits, and the one to the left to what holds it up. Down and up go through all of them.</p>
              {map && (map.measure !== longestBy ? (
                <section className="map-note" role="status"><h2>Finding the longest chain…</h2></section>
              ) : (
                <Note
                  map={map}
                  first={byId.get(map.begins?.id ?? '')}
                  isWorking={isAwaited}
                  isAll={isAll}
                  opened={opened}
                  onAll={() => {
                    setIsAll(true)
                    if (stop.id !== null) setLanding({ id: stop.id })
                  }}
                  onBack={() => {
                    setIsAll(false)
                    setOpened([])
                    const target = map.chain.ids[0] ?? stop.id
                    if (target !== null) setLanding({ id: target })
                  }}
                  onFold={() => {
                    setOpened([])
                    const target = map.chain.ids[0] ?? stop.id
                    if (target !== null) setLanding({ id: target })
                  }}
                />
              ))}
              {!map && <p className="map-wait">Working out the map…</p>}
              {map && (
                <Around value={boxes}>
                  <ReactFlow<BoxNode, LineEdge>
                    aria-label="Map: what waits for what"
                    aria-describedby="map-how"
                    nodes={nodes}
                    edges={edges}
                    nodeTypes={nodeTypes}
                    edgeTypes={edgeTypes}
                    onInit={(its) => {
                      flow.current = its
                      toStart()
                      setIsReady(true)
                    }}
                    onlyRenderVisibleElements
                    nodesDraggable={false}
                    nodesFocusable={false}
                    edgesFocusable={false}
                    elementsSelectable={false}
                    disableKeyboardA11y
                    deleteKeyCode={null}
                    selectionKeyCode={null}
                    multiSelectionKeyCode={null}
                    panActivationKeyCode={null}
                    panOnScroll
                    zoomOnDoubleClick={false}
                    minZoom={FURTHEST}
                    maxZoom={NEAREST}
                    connectOnClick={false}
                    connectionRadius={1}
                    connectionDragThreshold={6}
                    connectionLineComponent={LineDrawn}
                    onConnectStart={(_, { nodeId }) => {
                      hasDrawn.current = true
                      setFrom(nodeId)
                    }}
                    onConnectEnd={onEnd}
                    onEdgeClick={({ clientX, clientY }, { source, target }) => {
                      hangAt(clientX, clientY)
                      setOpen({ what: 'line', tie: { from: source, to: target } })
                    }}
                  >
                    <DrawingSaid from={from} all={all} off={off} />
                  </ReactFlow>
                </Around>
              )}
              {map && (
                <div className="map-zoom" role="group" aria-label="How close">
                  <Button look="plain" size="medium" again label="Closer" onPress={() => { flow.current?.zoomTo(Math.min(NEAREST, flow.current.getZoom() * CLOSER)).catch(() => undefined) }}>+</Button>
                  <Button look="plain" size="medium" again label="Further away" onPress={() => { flow.current?.zoomTo(Math.max(FURTHEST, flow.current.getZoom() / CLOSER)).catch(() => undefined) }}>−</Button>
                </div>
              )}
              {map && alone !== '' && <p className="map-foot">{alone}<span> Draw a line from one issue to another, and it waits.</span></p>}
            </div>
          )}
          {beside.length > 0 && (
            <div className="issues-strip" tabIndex={-1}>
              <h2 className="map-beside">Not on the map ({total})</h2>
              <IssueList
                label="Not on the map"
                groups={[{ id: 'beside', of: { by: 'nothing' }, rows: beside }]}
                {...{ known, today, onOpen, off, returnTo }}
                words={word}
                show={['number']}
                chosen={nobody}
                onEdit={(edits) => { handOn({ edit: edits }) }}
              />
              {more > 0 && <WhileHere className="map-list-step" returnTo={backToList}>
                <Button again look="quiet" size="small" onPress={() => { expand({ word, extra: extra + more }) }}>Show {more} more</Button>
              </WhileHere>}
              {extra > 0 && <WhileHere className="map-list-step" returnTo={backToList}>
                <Button look="quiet" size="small" onPress={() => { expand({ word, extra: 0 }) }}>Show fewer</Button>
              </WhileHere>}
            </div>
          )}
          <span ref={spot} className="map-spot" style={spotAt} />
        </div>
        <p className="unseen" role="status"><span key={said.at}>{said.text}</span></p>
        {menu.menu}
        {open?.what === 'lines' && map && (
          <LinesMenu
            {...hung}
            anchor={line}
            id={open.id}
            ties={map.ties.filter((tie) => tie.from === open.id || tie.to === open.id)}
            onHow={(how) => {
              hangBelow(find(open.id))
              setOpen({ what: 'pick', id: open.id, how })
            }}
            onUntie={untie}
          />
        )}
        {open?.what === 'line' && <LineMenu {...hung} anchor={spot} tie={open.tie} onUntie={untie} />}
        {open?.what === 'waits' && (
          <PickIssue {...hung} anchor={spot} returnTo={button} title="Which one has to wait?" all={all} refused={() => undefined} onPick={(id) => { setOpen({ what: 'pick', id, how: 'blocked_by', isFirst: true }) }} />
        )}
        {pick && (
          <PickIssue
            key={pick.how}
            {...hung}
            anchor={spot}
            {...(pick.isFirst && { returnTo: button })}
            title={`${pick.id} ${pick.how === 'blocks' ? 'blocks' : 'is blocked by'}…`}
            all={all}
            except={pick.id}
            back={pick.isFirst
              ? { name: 'Back to which one has to wait', go: () => { setOpen({ what: 'waits' }) } }
              : { name: 'Back to the lines', go: () => { setOpen({ what: 'lines', id: pick.id }) } }}
            refused={(other) => whyNot(all, tieOf(other))}
            onPick={(other) => { if (draw(tieOf(other)) && !order.includes(pick.id)) setLanding({ id: pick.id, over: stop.id }) }}
          />
        )}
        {single?.row && (
          <ChangeMenu what={single.what} rows={[single.row]} {...{ known, off, returnTo }} anchor={line} isOpen onOpenChange={(isOpen) => { if (!isOpen) close() }} />
        )}
      </div>
    </ClaimQuestion>
  )
}
