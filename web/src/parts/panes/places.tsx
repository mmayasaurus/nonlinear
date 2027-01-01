import { createPortal } from 'react-dom'
import { PaneSize } from './active.ts'
import { createContext, use, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { DockviewReact, type DockviewApi, type DockviewReadyEvent, type IDockviewPanelProps } from 'dockview-react'
import 'dockview-react/dist/styles/dockview.css'
import { restKeys } from '../hanging.ts'
import { few } from '../listed.ts'
import { putInOrder } from './in-order.ts'
import { Keys } from '../keys.tsx'
import { Title } from '../title.tsx'
import type { Carried, Lands } from './carry.ts'
import { GAP, inTabs, leaves, LEAST, whereItStands, type Box, type Line, type Place, type Room, type View } from './layout.ts'
import './places.css'

// Dockview moves visible panels without rebuilding them. Hidden window tabs and
// live conversations unmount and release their watches. Drafts live in the store.
// Only the gallery keeps hidden panels mounted for its local examples.
//
// Its own tabs, its own drag, its spoken words and its pop-out windows are off. The first would
// be a second row of tabs, the drag begins only there, the words speak of "panels", and the
// windows need a pop-up, which the app refuses. Its paid modules aren't there at all.

type ShowPane = (chat: number) => ReactNode
const Shows = createContext<ShowPane>(() => null)

/** One chat, where Dockview puts it. */
function Stand({ params }: IDockviewPanelProps<{ chat: number }>) {
  return use(Shows)(params.chat)
}

// The same objects each time, or Dockview would make everything anew.
const components = { chat: Stand, nothing: () => null }
const theme = { name: 'chats', className: 'chats-dock', gap: GAP }

const group = (chat: number, others: readonly number[] = []) => ({
  id: `place ${String(chat)}`, views: [chat, ...others].map(String), activeView: String(chat), hideHeader: true,
})

/** The page as Dockview reads it. Those in the tabs lie behind the first chat that shows, or behind
    nothing: one that has no place at all would be thrown away. */
function asDockview(view: View, room: Room, hidden: readonly number[]) {
  const { page, rects, above } = view
  const shown = page.fills ?? page.places
  const [first] = leaves(shown)
  const extent = (place: Place, along: 'width' | 'height') => {
    const [from, to] = along === 'width' ? (['left', 'width'] as const) : (['top', 'height'] as const)
    const all = leaves(place).flatMap((chat) => rects.get(chat) ?? [])
    return Math.max(...all.map((box) => box[from] + box[to])) - Math.min(...all.map((box) => box[from]))
  }
  type Node = { type: 'leaf'; size: number; data: ReturnType<typeof group> } | { type: 'branch'; size: number; data: Node[] }
  const node = (place: Place, size: number): Node => {
    if (typeof place === 'number') return { type: 'leaf', size, data: group(place, place === first ? hidden : []) }
    const along = place.along === 'across' ? 'width' : 'height'
    // Dockview takes the lines out of each part in equal pieces.
    const line = (GAP * (place.parts.length - 1)) / place.parts.length
    return { type: 'branch', size, data: place.parts.map(({ is }) => node(is, extent(is, along) + line)) }
  }
  const isDown = shown !== null && typeof shown !== 'number' && shown.along === 'down'
  const across = isDown ? room.width : room.height
  const nothing = { id: 'nothing', views: ['nothing', ...hidden.map(String)], activeView: 'nothing', hideHeader: true }
  const data = shown === null ? [{ type: 'leaf' as const, size: room.width, data: nothing }] : typeof shown === 'number' ? [node(shown, room.width)] : (node(shown, across).data as Node[])
  // The last one lies on top: see `bringUp`.
  const floats = above.flatMap((chat) => { const position = rects.get(chat); return position ? [{ data: group(chat), position }] : [] })
  const all = [...rects.keys(), ...hidden]
  return {
    grid: { root: { type: 'branch' as const, size: across, data }, ...room, orientation: (isDown ? 'VERTICAL' : 'HORIZONTAL') as never },
    panels: {
      ...Object.fromEntries(all.map((chat) => [String(chat), { id: String(chat), contentComponent: 'chat', renderer: 'always' as const, params: { chat }, title: '' }])),
      ...(shown === null && { nothing: { id: 'nothing', contentComponent: 'nothing', title: '' } }),
    },
    ...(first !== undefined && { activeGroup: group(first).id }),
    floatingGroups: floats,
  }
}

/** What has to be the same for Dockview to only move its lines. */
function shapeOf({ page }: View, hidden: readonly number[]): string {
  const shape = (place: Place): unknown => (typeof place === 'number' ? place : [place.along, place.parts.map(({ is }) => shape(is))])
  const shown = page.fills ?? page.places
  return JSON.stringify([shown === null ? null : shape(shown), page.floats, hidden])
}

/** What the pointer has: a line, or the edge of one that floats. */
type Grip = { line: Line } | { float: number }
/** `room`: as big as all of it was then. */
interface Held { grip: Grip; was: readonly number[]; room: Room }

const lineKey = ({ along, before, after }: Line) => `${along} ${before.join()} ${after.join()}`

interface PlacesProps {
  view: View
  room: Room
  nameOf: (chat: number) => string
  /** Restore focus when a divider disappears. */
  leadTo: (id: number) => void
  keepHidden?: boolean
  children: ShowPane
  onLine: (line: Line, share: number) => void
  /** A floating one got another size. */
  onFloat: (chat: number, box: Box) => void
  /** The last thing that was done with a chat's place in this window: another object each time. */
  doneHere: object | null
}

/** The chats, each in its place. */
export function Places({ view, room, nameOf, children, onLine, onFloat, doneHere, leadTo, keepHidden }: PlacesProps) {
  const box = useRef<HTMLDivElement>(null)
  const [api, setApi] = useState<DockviewApi>()
  /** Those in the tabs that were on the page before stay as they were left. The others aren't
      drawn before somebody brings them up. */
  const [wasThere, setWasThere] = useState<ReadonlySet<number>>(new Set())
  if (keepHidden && [...view.rects.keys()].some((chat) => !wasThere.has(chat))) setWasThere(new Set([...wasThere, ...view.rects.keys()]))
  const hidden = keepHidden ? inTabs(view).filter((chat) => wasThere.has(chat)) : []
  const shape = shapeOf(view, hidden)
  const shown = useRef('')
  /** Those that float, as they lie over each other just now. */
  const above = useRef('')
  const done = useRef(doneHere)
  /** Waits until Dockview has given each floating chat its size. */
  const waiting = useRef<ResizeObserver>(null)
  useEffect(() => () => { waiting.current?.disconnect() }, [])

  /** What the pointer makes bigger or smaller, until that is measured and kept. */
  const [held, setHeld] = useState<Held | null>(null)
  const isHeld = held !== null

  const lay = useEffectEvent(() => {
    // Whatever comes in meanwhile waits: Dockview would put back what is in the hand. It does that by
    // itself too when its box gets another size, so that one stays as it is until then.
    if (!api || !box.current || isHeld) return
    const page = asDockview(view, room, hidden)
    const had = document.activeElement instanceof HTMLElement && document.activeElement.closest('.chats-places') === box.current ? document.activeElement.dataset['line'] : undefined
    if (shown.current === shape) {
      api.layout(room.width, room.height)
      setSizes(api, view)
    } else {
      shown.current = shape
      above.current = ''
      api.fromJSON(page, { reuseExistingPanels: true })
      api.layout(room.width, room.height, true)
      setSizes(api, view)
      // Dockview gives one that begins to float its size only after the next picture. Until then
      // it would be as small as its least size, and its words would break elsewhere.
      for (const { chat, width, height } of view.page.floats) {
        api.getPanel(String(chat))?.group.api.setConstraints({ minimumWidth: width, minimumHeight: height })
      }
      beQuiet(api)
      // Each chat lies in a layer of Dockview's, and it sets where that is by numbers only.
      putInOrder([...view.rects.keys()].flatMap((chat) => api.getPanel(String(chat))?.view.content.element.closest<HTMLElement>('.dv-render-overlay') ?? []))
      // Dockview observes these boxes first and lays them out in the next frame. A timer can
      // beat it and squeeze every chat to its minimum width for a frame, even on a sideways move.
      waiting.current?.disconnect()
      waiting.current = new ResizeObserver((_, one) => {
        one.disconnect()
        requestAnimationFrame(() => { if (waiting.current === one) setLeast(api, 'floating') })
      })
      for (const one of box.current.querySelectorAll('.dv-resize-container > .dv-grid-view')) waiting.current.observe(one)
    }
    if (above.current !== view.above.join()) {
      above.current = view.above.join()
      bringUp(api, view.above)
    }
    drawLines(box.current, view, nameOf)
    // Another window moved something while the keyboard was on a line: it stays on that one, or
    // on another line, and without any it goes to the chat that was used last. If there is
    // none either, it goes to the page, as from a chat that is gone.
    if (had !== undefined && document.activeElement === document.body) {
      const lines = Array.from(box.current.querySelectorAll<HTMLElement>('[data-line]')).filter((bar) => bar.closest('.chats-places') === box.current)
      const next = lines.find((one) => one.dataset['line'] === had) ?? lines[0]
      // An arrow would move another line than the one that somebody looks at.
      if (next?.dataset['line'] !== had && done.current === doneHere) restKeys()
      if (next) next.focus()
      else if (view.now !== null) leadTo(view.now)
      else box.current.closest('main')?.focus()
    }
  })
  useLayoutEffect(() => { lay() }, [api, view, shape, room.width, room.height, nameOf, isHeld])
  // After that: what is done here changes the view in the same picture.
  useLayoutEffect(() => { done.current = doneHere }, [doneHere])

  const onReady = useCallback(({ api: ready }: DockviewReadyEvent) => { setApi(ready) }, [])
  const lineAt = (target: EventTarget) => {
    const key = target instanceof HTMLElement && target.closest('.chats-places') === box.current ? target.dataset['line'] : undefined
    return key === undefined ? undefined : view.lines.find((line) => lineKey(line) === key)
  }

  /** What is before a line and after it, or the box of one that floats. Nothing if it isn't there. */
  const measured = (grip: Grip): number[] => {
    if ('line' in grip) return [grip.line.before, grip.line.after].map((chats) => extentOf(box, chats, grip.line.along))
    const there = standOf(box, grip.float)?.getBoundingClientRect()
    const page = box.current?.getBoundingClientRect()
    return there && page ? [there.left - page.left, there.top - page.top, there.width, there.height] : []
  }
  /** After the pointer let go: what Dockview made of it is a change like any other. `view` is what
      came in meanwhile, and all of that stays but what was in the hand. */
  const keepHeld = () => {
    setHeld(null)
    if (!held) return
    const { grip, was } = held
    const is = measured(grip)
    const isMoved = is.some((size, i) => size !== was[i])
    if ('line' in grip) {
      const line = view.lines.find((one) => lineKey(one) === lineKey(grip.line)) ?? grip.line
      const [before = 0, after = 0] = is
      if (isMoved && before + after > 0) onLine(line, before / (before + after))
    } else if (view.page.floats.some(({ chat }) => chat === grip.float)) {
      const [left = 0, top = 0, width = 0, height = 0] = is
      const now = isMoved ? { left, top, width, height } : view.rects.get(grip.float)
      if (now) onFloat(grip.float, now)
    }
  }
  const letGo = useEffectEvent(keepHeld)
  useEffect(() => {
    if (!held) return
    let next = 0
    const ends = new AbortController()
    const end = () => {
      ends.abort()
      // Dockview puts the chats in their places with the next picture.
      next = requestAnimationFrame(() => { next = requestAnimationFrame(() => { letGo() }) })
    }
    // It ends whenever it does for Dockview, which lets go of a line when a menu opens there.
    for (const what of ['pointerup', 'pointercancel', ...('line' in held.grip ? ['contextmenu'] : [])]) window.addEventListener(what, end, { signal: ends.signal })
    // The hand would mark words on its way, and with the next press it would drag those. Then
    // nobody hears of the pointer any more, and the line stays where it is.
    for (const what of ['selectstart', 'dragstart']) window.addEventListener(what, (event) => { event.preventDefault() }, { signal: ends.signal })
    // Nobody heard that the button was let go, outside of the window for example. Dockview hears it
    // from here, before it goes along with the pointer.
    window.addEventListener('pointermove', ({ buttons }) => {
      if (buttons === 0) document.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true }))
    }, { signal: ends.signal, capture: true })
    return () => {
      cancelAnimationFrame(next)
      ends.abort()
    }
  }, [held])
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!(event.target instanceof Element) || event.target.closest('.chats-places') !== box.current) return
    const line = lineAt(event.target)
    const edge = event.target instanceof HTMLElement ? event.target.closest('[class*=dv-resize-handle]') : null
    const float = edge?.closest<HTMLElement>('[data-float]')?.dataset['float']
    if (!line && float === undefined) return
    // The last one was let go only a moment ago, and isn't kept yet.
    if (held) keepHeld()
    const grip = line ? { line } : { float: Number(float) }
    setHeld({ grip, was: measured(grip), room })
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const line = lineAt(event.target)
    if (!line || event.metaKey || event.ctrlKey || event.altKey) return
    const ends = { Enter: 0.5, Home: line.least, End: line.most }
    const steps = line.along === 'across' ? { ArrowLeft: line.at - 0.05, ArrowRight: line.at + 0.05 } : { ArrowUp: line.at - 0.05, ArrowDown: line.at + 0.05 }
    const to = ({ ...ends, ...steps } as Partial<Record<string, number>>)[event.key]
    if (to === undefined) return
    event.preventDefault()
    onLine(line, Math.min(Math.max(to, line.least), line.most))
  }

  return (
    <div ref={box} className="chats-places" data-held={isHeld || undefined} style={held ? { width: held.room.width, height: held.room.height } : undefined} onPointerDownCapture={onPointerDown} onKeyDown={onKeyDown}
      onDoubleClick={(event) => {
        const line = lineAt(event.target)
        if (line) onLine(line, 0.5)
      }}>
      <Shows value={(id) => <PaneSize value={view.rects.get(id)}>{children(id)}</PaneSize>}>
        <DockviewReact
          components={components}
          theme={theme}
          onReady={onReady}
          defaultRenderer="always"
          disableAutoResizing
          disableDnd
          announcements={false}
          floatingGroupDragHandle="tabbar"
          floatingGroupBounds="boundedWithinViewport"
        />
      </Shows>
    </div>
  )
}

/** Lays these over each other, the last one on top. For Dockview the one that is active lies there,
    and that is only its `z-index`: nothing gets another place or size, or stands elsewhere in the
    document. */
function bringUp(api: DockviewApi, above: readonly number[]) {
  for (const chat of above) api.getPanel(String(chat))?.group.api.setActive()
}

/** Its sizes, without building anything anew. */
function setSizes(api: DockviewApi, { page, rects }: View) {
  const set = (place: Place) => {
    const [first] = leaves(place)
    if (typeof place === 'number' || first === undefined) return
    const along = place.along === 'across' ? 'width' : 'height'
    for (const { is } of place.parts.slice(0, -1)) {
      const chat = leaves(is)[0]
      if (chat === undefined) continue
      const all = leaves(is).flatMap((one) => rects.get(one) ?? [])
      const [from, size] = along === 'width' ? (['left', 'width'] as const) : (['top', 'height'] as const)
      const extent = Math.max(...all.map((one) => one[from] + one[size])) - Math.min(...all.map((one) => one[from]))
      api.getPanel(String(chat))?.group.api.setSize({ [along]: extent })
    }
    for (const { is } of place.parts) set(is)
  }
  const shown = page.fills ?? page.places
  setLeast(api, 'grid')
  if (shown !== null) set(shown)
}

function setLeast(api: DockviewApi, where: 'grid' | 'floating') {
  for (const one of api.groups) {
    if (one.api.location.type === where) one.api.setConstraints({ minimumWidth: LEAST.width, minimumHeight: LEAST.height })
  }
}

/** The places of Dockview are empty: the chats lie above them. So they say nothing. */
function beQuiet(api: DockviewApi) {
  for (const { element, model } of api.groups) {
    const float = element.closest<HTMLElement>('.dv-resize-container')
    const one = float ?? element
    one.setAttribute('aria-hidden', 'true')
    if (float) float.dataset['float'] = model.activePanel?.id
    for (const place of element.querySelectorAll('[tabindex]')) place.removeAttribute('tabindex')
  }
}

/** The lines between the chats are Dockview's, and what they say is ours. Their order in the
    page is the one in which `viewOf` goes through the parts. */
function drawLines(box: HTMLElement, { page, lines }: View, nameOf: (chat: number) => string) {
  const root = box.querySelector('.dv-dockview > .dv-branch-node > .dv-split-view-container')
  const all: Line[] = []
  const found: HTMLElement[] = []
  const go = (place: Place, container: Element | null | undefined) => {
    if (typeof place === 'number' || !container) return
    const bars = container.querySelectorAll<HTMLElement>(':scope > .dv-sash-container > .dv-sash')
    const parts = container.querySelectorAll(':scope > .dv-view-container > .dv-view')
    place.parts.forEach(({ is }, i) => {
      go(is, parts[i]?.querySelector('.dv-split-view-container'))
      const next = place.parts[i + 1]
      const bar = bars[i]
      const line = next && lines.find(({ before, after }) => before.join() === leaves(is).join() && after.join() === leaves(next.is).join())
      if (!line || !bar) return
      all.push(line)
      found.push(bar)
    })
  }
  if (page.fills === null && page.places !== null) go(page.places, root)
  found.forEach((bar, i) => {
    const line = all[i]
    if (!line) return
    const percent = (share: number) => String(Math.round(share * 100))
    const about = {
      role: 'separator', tabindex: '0', 'aria-label': 'Make bigger or smaller', 'aria-orientation': line.along === 'across' ? 'vertical' : 'horizontal',
      'aria-valuemin': percent(line.least), 'aria-valuemax': percent(line.most), 'aria-valuenow': percent(line.at),
      'aria-valuetext': `${few(line.before.map(nameOf))} ${percent(line.at)} percent, ${few(line.after.map(nameOf))} ${percent(1 - line.at)} percent`,
      'data-line': lineKey(line),
    }
    for (const [name, value] of Object.entries(about)) if (bar.getAttribute(name) !== value) bar.setAttribute(name, value)
  })
}

const standOf = (box: RefObject<HTMLElement | null>, chat: number) =>
  Array.from(box.current?.querySelectorAll<HTMLElement>(`[data-stand="${String(chat)}"], [data-pane="${String(chat)}"]`) ?? []).find((one) => one.closest('.chats-places') === box.current)
function extentOf(box: RefObject<HTMLElement | null>, chats: readonly number[], along: Line['along']): number {
  const all = chats.flatMap((chat) => standOf(box, chat)?.getBoundingClientRect() ?? [])
  return along === 'across'
    ? Math.max(...all.map(({ right }) => right)) - Math.min(...all.map(({ left }) => left))
    : Math.max(...all.map(({ bottom }) => bottom)) - Math.min(...all.map(({ top }) => top))
}

/** How big something is, in whole pixels, whenever it is on the page. Give the first one as its
    `ref`. Nothing before the first picture. */
export function useRoom(sidebar?: number): [(box: HTMLElement | null) => void, { box: HTMLElement | null; room: Room | undefined }] {
  const [box, setBox] = useState<HTMLElement | null>(null)
  const beside = sidebar ?? 0
  const inWindow = sidebar !== undefined
  // Keep the width including the sidebar. When it moves we can give Dockview
  // the width left over in the very same render, before the browser tells us.
  const [total, setTotal] = useState<Room>()
  const room = useMemo(() => total && { width: Math.max(0, total.width - beside), height: total.height }, [total, beside])
  const measure = useCallback((node: HTMLElement | null) => {
    setBox(node)
    if (!node || !node.clientWidth || !node.clientHeight) return
    const width = node.clientWidth + beside
    const height = node.clientHeight
    setTotal((was) => (was?.width === width && was.height === height ? was : { width, height }))
  }, [beside])
  const look = useEffectEvent(() => { measure(box) })
  useLayoutEffect(() => {
    if (!box) return
    // Inside Chats the available space is independent of the panels. Update
    // the controls and their focus as soon as the space changes.
    if (!inWindow) {
      const sizes = new ResizeObserver(() => { look() })
      sizes.observe(box)
      return () => { sizes.disconnect() }
    }
    // The window grid is shallower than the sidebar. Observing it directly
    // would require a second delivery at a depth the browser has already passed.
    // Dockview’s full-size host is deeper and independent of its panel sizes.
    const host = box.querySelector(':scope > .chats-places > div') ?? box
    let frame = 0
    const sizes = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => { look() })
    })
    sizes.observe(host)
    return () => {
      sizes.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [box, inWindow])
  return [measure, { box, room }]
}

/** Where the chat would land, in words. */
export function LandsHere({ lands, nameOf, floats }: { floats?: boolean; lands: Lands | undefined; nameOf: (chat: number) => string }) {
  if (!lands || lands.at === 'tabs') return null
  const isPlace = lands.at === 'place'
  const words = !isPlace ? 'Floats here' : lands.target.fits ? whereItStands(lands.target, nameOf) : 'No room here'
  const { left, top, width, height } = lands.box
  return (
    <div className="chats-lands" data-off={(isPlace && !lands.target.fits) || undefined} style={{ left, top, width, height }}>
      <div>
        <strong><Title>{words}</Title></strong>
        {floats && isPlace && lands.target.fits && <span><Keys press={['⇧']} /> to let it float</span>}
      </div>
    </div>
  )
}

/** Fixed to the pointer, outside any pane that clips its contents. */
const WIDEST = 420
export function HeldTab({ carried, children, icon, inRow }: { carried: Carried; children: string; icon?: ReactNode; inRow: boolean }) {
  return createPortal(
    <div className="chats-held" aria-hidden="true" data-at-left={carried.x + 8 + WIDEST > window.innerWidth || undefined} style={{ left: carried.x, top: carried.y + 6 }}>
      {icon}
      <Title lines={1}>{children}</Title>
      {inRow && carried.lands?.at === 'tabs' && <span>Keep tab open, hide pane</span>}
    </div>,
    document.body,
  )
}
