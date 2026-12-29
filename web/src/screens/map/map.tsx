import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ReactFlow, type FinalConnectionState, type ReactFlowInstance } from '@xyflow/react'
import '@xyflow/react/dist/base.css'
import { Button } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useLines } from '../../parts/lines.ts'
import { useOpenLink } from '../../parts/link.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Segments } from '../../parts/segments.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Edit } from '../../wire/Edit.ts'
import type { Op } from '../../wire/Op.ts'
import { arrange } from '../issues/arrange.ts'
import { ChangeMenu } from '../issues/change-menu.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import { FilterBar, FilterMenu } from '../issues/filter.tsx'
import { finishes } from '../issues/flags.ts'
import { useOwnChanges } from '../issues/own-changes.ts'
import { useRows, type Changing } from '../issues/rows.ts'
import type { Known, View } from '../issues/view.ts'
import '../issues/issues.css'
import { Around, handles, IssueBox, type BoxNode } from './box.tsx'
import type { Measure } from './chain.ts'
import { DrawingSaid } from './drawing.tsx'
import { Line, LineDrawn, type LineEdge } from './lines.tsx'
import { inOrder, type LinkedRow, type Tie } from './links.ts'
import { Note } from './note.tsx'
import { HIGH, wayOf, WIDE, type Places } from './places.ts'
import { aloneSaid, boxSaid, tieGoneSaid, tieSaid } from './said.ts'
import { sightOf, startOf, steady } from './sight.ts'
import { LineMenu, LinesMenu, PickIssue, whyNot, type How } from './tie-menus.tsx'
import { useMap } from './use-map.ts'
import { stepFrom } from './ways.ts'
import './map.css'

/** What the map sends, in the server's own words. Each is one step, so one undo takes it back. */
export type MapOp = Extract<Op, { edit: unknown } | { relate: unknown } | { unrelate: unknown }>

export interface IssueMapProps {
  /** All that the place has. The view decides which of them show. */
  rows: readonly LinkedRow[]
  /** All issues that the window knows, those of the place too. A chain goes through any of them. */
  all: readonly LinkedRow[]
  known: Known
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
  onOpen: (id: string) => void
  /** Every change goes out here. */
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
  | { what: 'line'; tie: Tie; x: number; y: number }
  | { what: Changing; id: string }

/** Which issue waits for which: every one that does, or that holds another one up, as a box, with
    lines between them, and the longest chain drawn thicker. */
export function IssueMap(props: IssueMapProps) {
  const { rows, all, known, today, view, onView, kept, showsProject, longestBy, onLongestBy, ways, onOpen, onSend, off, empty } = props
  const around = useRef<HTMLDivElement>(null)
  const flow = useRef<ReactFlowInstance<BoxNode, LineEdge> | null>(null)

  // ---------- What shows ----------

  const inView = useMemo(
    () => arrange(rows, { ...view, layout: 'list', groupBy: 'nothing' }, today, known).flatMap((group) => group.rows).sort((one, other) => inOrder(one.id, other.id)),
    [rows, view, today, known],
  )
  const inPlace = useMemo(
    () => arrange(rows, { ...view, layout: 'list', groupBy: 'nothing', filter: [] }, today, known).reduce((sum, group) => sum + group.rows.length, 0),
    [rows, view, today, known],
  )
  const [opened, setOpened] = useState<readonly string[]>([])
  const [isAll, setIsAll] = useState(false)
  const wanted = useMemo(() => ({ measure: longestBy, opened, isAll }), [longestBy, opened, isAll])
  /** The issue at which the line begins that somebody draws now. */
  const [from, setFrom] = useState<string | null>(null)
  const { now, isWorking, failed, again } = useMap(all, inView, wanted, from !== null)
  const byId = useMemo(() => new Map(all.map((row) => [row.id, row])), [all])
  const map = now?.map
  // What went altogether since the last answer isn't drawn any more. The next answer says the rest.
  const places = useMemo(() => now?.places.boxes.filter(({ id }) => byId.has(id)) ?? [], [now, byId])
  const order = useMemo(() => places.map(({ id }) => id), [places])

  /** The one box that Tab comes to. It is always drawn, also out of sight, or the focus would fall
      out of the page when somebody moves the map. */
  const [stop, setStop] = useState<{ id: string | null; order: readonly string[] }>({ id: null, order: [] })
  /** The box that gets the focus once it is on the map: a new line brought it, or the button that
      had the focus goes. */
  const [landing, setLanding] = useState<{ id: string } | null>(null)
  if (stop.order !== order) {
    const i = stop.id === null ? -1 : stop.order.indexOf(stop.id)
    const there = new Set(order)
    // The same that `useLines` gives the focus to: the next one, else the one before.
    const next = i < 0 ? undefined : [stop.id, ...stop.order.slice(i + 1), ...stop.order.slice(0, i).reverse()].find((id) => id !== null && there.has(id))
    const lands = stop.order.length === 0 && landing && there.has(landing.id) ? landing.id : undefined
    setStop({ id: lands ?? next ?? map?.chain.ids.find((id) => there.has(id)) ?? order[0] ?? null, order })
  }
  const goTo = (id: string) => {
    setStop((was) => (was.id === id ? was : { ...was, id }))
  }

  // ---------- Whose doing it was ----------

  const own = useOwnChanges(all)
  const tied = useRef(new Map<string, number>())
  const lists = useMemo(() => [{ id: 'map', keys: order }], [order])
  /** Whether all that changed since the last map was asked for here: another filter, days instead
      of steps, or more of it. An agent's change always brings new rows, and an issue in the trash
      goes before the next map is there. And the first map is no change at all. */
  const wasHere = useRef(false)
  const was = useRef({ all, order, now, view, wanted })
  useLayoutEffect(() => {
    const before = was.current
    if (before.now === now && before.order === order) return
    wasHere.current = before.now === null || (all === before.all && (view !== before.view || wanted !== before.wanted))
    was.current = { all, order, now, view, wanted }
  })
  const isOwn = (id: string) => {
    if (wasHere.current) return true
    return own.isOwnChange(id) || Date.now() - (tied.current.get(id) ?? -Infinity) <= OWN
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
    const next = sightOf(seen, { ...box, width: WIDE, height: HIGH }, {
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
    flow.current?.setViewport(startOf(places, words)).catch(() => undefined)
    if (first !== undefined) reveal(first)
  }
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
    const middle = { x: ((pane?.width ?? 0) / 2 - seen.x) / seen.zoom - WIDE / 2, y: ((pane?.height ?? 0) / 2 - seen.y) / seen.zoom - HIGH / 2 }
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

  const [said, setSaid] = useState({ text: '', at: 0 })
  const say = (text: string) => {
    setSaid(({ at }) => ({ text, at: at + 1 }))
  }
  const landed = useRef<{ id: string } | null>(null)
  const land = useEffectEvent(() => {
    if (!landing || landing === landed.current || !order.includes(landing.id) || isWorking) return
    landed.current = landing
    // Whoever went somewhere else meanwhile stays there.
    const has = document.activeElement
    if (has && has !== document.body && has.tagName !== 'MAIN' && !has.closest('.map-note, .issues-empty, .pop')) return
    focusOn(landing.id)
  })
  useEffect(() => {
    land()
  }, [order, landing, isWorking])

  // ---------- Lines ----------

  const send = (op: MapOp) => {
    if ('edit' in op) own.noteSent(op.edit)
    onSend(op)
  }
  const sendTie = (tie: Tie, isOn: boolean) => {
    for (const id of [tie.from, tie.to]) tied.current.set(id, Date.now())
    const its = { from: tie.from, kind: 'blocks', to: tie.to }
    send(isOn ? { relate: its } : { unrelate: its })
    say(isOn ? `${tieSaid(tie)} now.` : tieGoneSaid(tie))
  }
  /** Draws a line, if it can be now. An agent may have finished one of the two meanwhile. */
  const draw = (tie: Tie): boolean => {
    const gone = [tie.from, tie.to].find((id) => finishes(byId.get(id)?.status_kind ?? 'done'))
    const why = off ?? (gone === undefined ? whyNot(all, tie) : `${gone} ${byId.has(gone) ? 'was finished' : 'went into the trash'} meanwhile, so no line was drawn.`)
    if (why !== undefined) toast({ text: why, wrong: true })
    else sendTie(tie, true)
    return why === undefined
  }
  const onEnd = (_: unknown, { toNode }: FinalConnectionState) => {
    setFrom(null)
    if (from === null || !toNode || toNode.id === from) return
    draw({ from, to: toNode.id })
  }
  const untie = (tie: Tie) => {
    if (byId.get(tie.to)?.blocked_by?.includes(tie.from)) sendTie(tie, false)
    else toast({ text: `${tie.to} doesn’t wait for ${tie.from} any more. Somebody else took the line away.` })
  }

  // ---------- What hangs on it ----------

  const [open, setOpen] = useState<Open | null>(null)
  const close = () => {
    // Choosing something may have opened the next one already.
    setOpen((is) => (is === open ? null : is))
  }
  const opener = useRef<HTMLSpanElement>(null)
  const spot = useRef<HTMLSpanElement>(null)
  // What it is about is gone. It doesn't come back with it.
  const about = open === null ? [] : 'id' in open ? [open.id] : 'tie' in open ? [open.tie.from, open.tie.to] : []
  if (open && about.some((id) => !byId.has(id))) setOpen(null)
  else if (open && 'id' in open && open.what !== 'pick' && !order.includes(open.id)) setOpen(null)
  else if (open?.what === 'line' && map && !map.ties.some(({ from: one, to }) => one === open.tie.from && to === open.tie.to)) setOpen(null)
  const pick = open?.what === 'pick' ? open : null
  const tieOf = (other: string): Tie => (pick?.how === 'blocks' ? { from: pick.id, to: other } : { from: other, to: pick?.id ?? '' })

  // ---------- The keys ----------

  const boxRows = useMemo(() => order.flatMap((id) => byId.get(id) ?? []), [order, byId])
  const { around: keys } = useRows({
    known, today, show: view.show, onEdit: (edits: Edit[]) => { send({ edit: edits }) }, onOpen,
    groups: useMemo(() => [{ id: 'map', of: { by: 'nothing' as const }, rows: boxRows }], [boxRows]),
    chosen: nobody, onChoose: () => undefined,
    onChange: (what, { id }) => {
      reveal(id)
      setOpen({ what, id })
    },
  })
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { target, key, metaKey, ctrlKey, altKey, shiftKey } = event
    const id = target instanceof HTMLElement ? target.dataset['issue'] : undefined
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
        // It may be far out of sight. So it is drawn first, and then it gets the focus. With that
        // the map moves to it.
        flushSync(() => { goTo(next) })
        const box = find(next)
        if (box) box.focus({ preventScroll: true })
        else focusOn(next)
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
  useEffect(() => {
    window.addEventListener('keydown', giveUp, true)
    return () => {
      window.removeEventListener('keydown', giveUp, true)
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
    const near = new Map<string, { waits: string[]; holds: string[] }>(order.map((id) => [id, { waits: [], holds: [] }]))
    for (const tie of map.ties) {
      near.get(tie.to)?.waits.push(tie.from)
      near.get(tie.from)?.holds.push(tie.to)
    }
    return places.flatMap(({ id, x, y }): BoxNode[] => {
      const [row, box] = [byId.get(id), boxes.get(id)]
      if (!row || !box) return []
      const isStop = stop.id === id
      const isInCircle = inCircles.has(id)
      const team = row.team === mainTeam ? null : (known.teams.find(({ prefix }) => prefix === row.team)?.name ?? row.team)
      const text = boxSaid(row, { box, steps: map.chain.ids.length, isInCircle, team, ...(near.get(id) ?? { waits: [], holds: [] }) }, known, today)
      const old = made.get(id)
      if (
        old && old.data.row === row && old.data.said === text && old.data.isStop === isStop && old.position.x === x && old.position.y === y &&
        old.data.box.more === box.more && old.data.box.step === box.step && old.data.team === team
      ) return [old]
      const node: BoxNode = {
        id, type: 'issue', position: { x, y }, width: WIDE, height: HIGH, handles,
        // The only thing that keeps a box out of sight in the page. See docs/notes/map-trial.md.
        dragging: isStop,
        data: { row, box, said: text, team, isInCircle, isStop },
        // The box itself is what has a role and a name.
        domAttributes: { 'aria-roledescription': undefined },
      }
      made.set(id, node)
      return [node]
    })
  }, [map, places, order, byId, stop.id, mainTeam, known, today, made])
  const picked = open?.what === 'line' ? wayOf(open.tie) : null
  const edges = useMemo(() => {
    if (!map) return []
    const hidden = new Set(map.boxes.filter(({ isHidden }) => isHidden).map(({ id }) => id))
    // The chain comes last, so that it lies over the others.
    return [...map.ties].filter((tie) => tie.from !== tie.to && byId.has(tie.from) && byId.has(tie.to)).sort((one, other) => Number(one.isChain) - Number(other.isChain)).map((tie): LineEdge => ({
      id: wayOf(tie), type: 'line', source: tie.from, target: tie.to,
      data: { isChain: tie.isChain, isHidden: hidden.has(tie.from) || hidden.has(tie.to), isPicked: picked === wayOf(tie), by: now.places.ways[wayOf(tie)] ?? [], end: now.places.ends[wayOf(tie)] ?? 0 },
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
  const latest = useRef(onOpen)
  useEffect(() => {
    latest.current = onOpen
  })
  // A line that is let go where it began is no press: what takes the line lies over the box then.
  const opens = useCallback((id: string) => { latest.current(id) }, [])
  const boxes = useMemo(() => ({ known, onOpen: opens, onMore, onLines }), [known, opens, onMore, onLines])

  // ---------- The credit ----------

  const openLink = useOpenLink()
  const hasFlow = order.length > 0
  useEffect(() => {
    // WebKit's Tab passes by a plain link, and this one is React Flow's own.
    around.current?.querySelector<HTMLElement>('.react-flow__attribution a')?.setAttribute('tabindex', '0')
  }, [hasFlow])

  // ---------- The page ----------

  const filtering = { view, onView, rows, known, today, showsProject }
  const showAll = <Button onPress={() => { onView({ ...view, filter: [] }) }}>Show all</Button>
  const alone = aloneSaid(map?.alone ?? 0)
  let instead: ReactNode = null
  if (rows.length === 0) instead = empty
  else if (failed) instead = <Empty title="The map couldn’t be drawn" icon="map" actions={<Button onPress={again}>Try again</Button>}>Your issues are all there. Only this way to look at them doesn’t work now.</Empty>
  else if (inView.length === 0 && view.filter.length > 0) instead = <Empty title="No issue fits these filters" icon="filter" actions={showAll} />
  else if (map && !hasFlow && view.filter.length > 0) instead = <Empty title="Nothing that fits these filters waits for anything" icon="filter" actions={showAll} />
  else if (map && !hasFlow) {
    instead = (
      <Empty
        title="Nothing waits for anything"
        icon="map"
        actions={<span ref={opener}><Button off={off} onPress={() => { setOpen({ what: 'waits' }) }}>Tie two issues together…</Button></span>}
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
    <ClaimQuestion {...{ rows: all, shown: boxRows, known, returnTo, off }} onEdit={(edits) => { send({ edit: edits }) }}>
      <div className="issues map" ref={around}>
        <div className="issues-bar">
          {ways}
          <span className="map-longest"><span aria-hidden="true">Longest by</span>{longest}</span>
          <span className="issues-bar-end">
            <FilterMenu {...filtering} />
            <Popup label="Display" width={312} button={<Button look="quiet" size="snug" icon="display">Display</Button>}>
              <div className="issue-display">
                <div className="issue-display-line"><span aria-hidden="true">Longest by</span>{longest}</div>
                <div className="issue-display-part issue-display-foot"><span>{kept}</span></div>
              </div>
            </Popup>
          </span>
        </div>
        <FilterBar {...filtering} found={inView.length} of={inPlace} />
        <div className="issues-place">
          {instead ? <div className="issues-empty">{instead}</div> : (
            <div
              className="map-ground"
              aria-busy={isWorking}
              onKeyDown={onKeyDown}
              onFocus={({ target }) => {
                const id = target.dataset['issue']
                if (id === undefined) return
                goTo(id)
                if (target.matches(':focus-visible')) reveal(id)
              }}
              onClickCapture={(event) => {
                const link = (event.target as Element).closest<HTMLAnchorElement>('.react-flow__attribution a')
                if (!link) return
                // Nothing can make the window itself go there.
                event.preventDefault()
                openLink?.(link.href)
              }}
            >
              <p id="map-how" className="unseen">The arrow to the right goes to what waits, and the one to the left to what holds it up. Down and up go through all of them.</p>
              {map && <Note map={map} first={byId.get(map.chain.ids[0] ?? '')} isWorking={isWorking} onAll={() => {
                setIsAll(true)
                if (stop.id !== null) setLanding({ id: stop.id })
              }} />}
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
                    onConnectStart={(_, { nodeId }) => { setFrom(nodeId) }}
                    onConnectEnd={onEnd}
                    onEdgeClick={({ clientX, clientY }, { source, target }) => {
                      const ground = around.current?.querySelector('.map-ground')?.getBoundingClientRect()
                      setOpen({ what: 'line', tie: { from: source, to: target }, x: clientX - (ground?.left ?? 0), y: clientY - (ground?.top ?? 0) })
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
              {open?.what === 'line' && <span ref={spot} className="map-spot" style={{ left: open.x, top: open.y }} />}
            </div>
          )}
        </div>
        <p className="unseen" role="status"><span key={said.at}>{said.text}</span></p>
        {open?.what === 'lines' && map && (
          <LinesMenu
            {...hung}
            anchor={line}
            id={open.id}
            ties={map.ties.filter((tie) => tie.from === open.id || tie.to === open.id)}
            onHow={(how) => { setOpen({ what: 'pick', id: open.id, how }) }}
            onUntie={untie}
          />
        )}
        {open?.what === 'line' && <LineMenu {...hung} anchor={spot} tie={open.tie} onUntie={untie} />}
        {open?.what === 'waits' && (
          <PickIssue {...hung} anchor={opener} returnTo={button} title="Which one has to wait?" all={all} refused={() => undefined} onPick={(id) => { setOpen({ what: 'pick', id, how: 'blocked_by', isFirst: true }) }} />
        )}
        {pick && (
          <PickIssue
            key={pick.how}
            {...hung}
            {...(pick.isFirst ? { anchor: opener, returnTo: button } : { anchor: line })}
            title={`${pick.id} ${pick.how === 'blocks' ? 'blocks' : 'is blocked by'}…`}
            all={all}
            except={pick.id}
            back={pick.isFirst
              ? { name: 'Back to which one has to wait', go: () => { setOpen({ what: 'waits' }) } }
              : { name: 'Back to the lines', go: () => { setOpen({ what: 'lines', id: pick.id }) } }}
            refused={(other) => whyNot(all, tieOf(other))}
            onPick={(other) => { if (draw(tieOf(other)) && pick.isFirst) setLanding({ id: pick.id }) }}
          />
        )}
        {single?.row && (
          <ChangeMenu what={single.what} rows={[single.row]} {...{ known, off, returnTo }} anchor={line} isOpen onOpenChange={(isOpen) => { if (!isOpen) close() }} />
        )}
      </div>
    </ClaimQuestion>
  )
}
