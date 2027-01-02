import { isKeyFor } from '../../keys.ts'
import { LayoutLines, SaveLayout } from './save-layout.tsx'
import { ChatStrip, PaneClose } from '../../parts/panes/active.ts'
import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { IconButton } from '../../parts/button.tsx'
import { MenuItem, SubMenu } from '../../parts/actions/offer.tsx'
import { placeAt, useCarry } from '../../parts/panes/carry.ts'
import {
  dockAgain, fillPage, leaves, LEAST, placeForNew, putAt, putAway, setLine, standsNow, staying, targetHere,
  targetsFor, viewOf, whereItStands, type Change, type Target,
} from '../../parts/panes/layout.ts'
import { HeldTab, LandsHere, Places, useRoom } from '../../parts/panes/places.tsx'
import { TabsAround, type OpenTabs } from '../shell/router.tsx'
import type { Favorite } from '../yours/made-of.ts'
import { addressOfTab, current, type Tab } from './history.ts'
import { splitAddress } from '../command/lately.ts'
import './panes.css'

const noRoom = 'Enlarge the window to fit another pane.'
const Panes = createContext<ReturnType<typeof useArrangement> & { openLayout: (key: string) => void } | undefined>(undefined)
export const usePanes = () => use(Panes)

function useArrangement({ row, act }: OpenTabs, names: readonly Favorite[], alone: boolean, besideWidth: number) {
  const [measure, { box, room = LEAST }] = useRoom(besideWidth)
  const strip = useRef<HTMLElement>(null)
  const [chatStrip, setChatStrip] = useState<HTMLElement | null>(null)
  const [saving, setSaving] = useState<boolean | string>(false)
  const [moved, setMoved] = useState<{ id: number }>()
  const view = useMemo(() => viewOf(alone ? { ...row.panes, fills: row.active } : row.panes, undefined, room, row.recent), [alone, row, room])
  const nameOf = useCallback((id: number) => {
    const at = row.tabs.findIndex((tab) => tab.id === id)
    const name = names[at]?.name ?? 'Tab'
    return names.some((one, i) => i !== at && one.name === name) ? `${name}, tab ${String(at + 1)}` : name
  }, [names, row.tabs])
  const arrange = (id: number, by: Change) => {
    setMoved({ id })
    act({ arrange: by })
  }
  const place = (id: number, target: Target) => { arrange(id, putAt(id, target)) }
  const away = (id: number) => { arrange(id, putAway(id)) }
  const fills = view.page.fills
  const multiple = view.rects.size > 1
  const expand = (id: number) => {
    if (fills === id || multiple) arrange(id, fills === id ? dockAgain(id) : fillPage(id))
  }
  const beside = placeForNew(view, row.next, room)
  const openAt = (href: string, target: Target) => {
    setMoved({ id: row.next })
    act({ open: href, beside: target })
  }
  const open = (href: string, existing?: number) => {
    if (!beside) return
    if (existing !== undefined && !view.rects.has(existing)) place(existing, beside)
    else openAt(href, beside)
  }
  const after = (id: number, by: Change) => viewOf(by(row.panes), undefined, room, staying(view, [id]))
  const outside = (x: number, y: number) => {
    const bounds = box?.getBoundingClientRect()
    if (!bounds || !multiple || x < bounds.left || x > bounds.right || y < bounds.top || y > bounds.bottom) return
    return placeAt(view, row.next, room, x - bounds.left, y - bounds.top, after)
  }
  const { carried, begin, byHead } = useCarry({
    view, room, places: () => box, tabs: strip,
    after,
    onDrop: (id, lands) => {
      if (lands.at === 'tabs' && multiple) away(id)
      if (lands.at === 'place' && lands.target.fits) place(id, lands.target)
    },
    onTabDrop: (id, x, y) => {
      const tab = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-window-tab]')
      const to = row.tabs.findIndex((one) => one.id === Number(tab?.dataset['windowTab']))
      if (to >= 0 && row.tabs[to]?.id !== id) move(id, to)
      else if (!tab && multiple && view.rects.has(id)) away(id)
    },
  })
  const [said, say] = useState('')
  function move(id: number, to: number) {
    const at = row.tabs[to]
    if (!at || at.id === id || at.pinned !== row.tabs.find((one) => one.id === id)?.pinned) return
    act({ move: id, to })
    say(`Tab moved to position ${String(to + 1)} of ${String(row.tabs.length)}.`)
    requestAnimationFrame(() => { strip.current?.querySelector<HTMLElement>(`[data-window-tab="${String(id)}"]`)?.focus() })
  }
  return {
    alone, box, outside, openAt, saving, setSaving, view, room, row, act, measure, strip, chatStrip, setChatStrip, nameOf, moved, place, away, expand, fills, multiple, carried, begin, byHead, move, said,
    beside: { open, off: beside ? undefined : fills !== null ? 'Show the other panes first.' : noRoom },
  }
}

export function PaneLayout({ tabs, names, alone, beside, openLayout, children }: {
  openLayout: (key: string) => void
  tabs: OpenTabs; names: readonly Favorite[]; alone: boolean; beside: number; children: ReactNode
}) {
  const panes = useArrangement(tabs, names, alone, beside)
  const { moved, carried, view, room, nameOf } = panes
  return (
    <TabsAround value={{ ...tabs, beside: panes.beside }}>
      <Panes value={{ ...panes, openLayout }}>
        {children}
        {panes.saving && <SaveLayout editing={panes.saving} row={tabs.row} close={() => { panes.setSaving(false) }} />}
        <span className="unseen" role="status">{panes.said}</span>
        <span className="unseen" role="status">
          {moved && view.page.tabs.includes(moved.id) && `${nameOf(moved.id)}. ${standsNow(view, moved.id, room, nameOf)}.`}
        </span>
        {carried && <HeldTab carried={carried} inRow={panes.byHead}>{nameOf(carried.chat)}</HeldTab>}
      </Panes>
    </TabsAround>
  )
}

// A press on a control in the head belongs to that control. The inner Chats layout owns
// the heads of its conversations, just as it owns its own lines.
const heads = '.page-head, .past-head, .thrown-head, .issue-head, .file-top, .folder-head, .chats-head, .chat-own .chat-head, .search-line, .room-head, h1'
function onHead(at: EventTarget) {
  return at instanceof Element && !at.closest('.canvas-over') && at.closest(heads) && !at.closest('button, a, input, textarea, [role=tab], [contenteditable], [data-takes-press]')
}

export function ScreenPanes({ children }: { children: (tab: Tab, active: boolean, split: boolean) => ReactNode }) {
  const panes = usePanes()
  if (!panes) return null
  const { view, room, row, act, measure, moved, nameOf, carried, begin, multiple, expand, away } = panes
  // Setup has no tabs. Its first field needs focus on mount, while Dockview would still hide it.
  if (panes.alone) return children(current(row), true, false)
  // Several views of All chats share the same saved layout and just one set of tabs.
  const groups = row.tabs.filter((tab) => {
    if (!view.rects.has(tab.id)) return false
    const { path, choices } = splitAddress(addressOfTab(tab))
    return path === '/chats' && !new URLSearchParams(choices).get('chat')
  })
  const group = groups.find(({ id }) => id === row.active) ?? groups[0]
  return (
    <div className="window-panes" ref={measure} data-split={multiple || undefined} data-carrying={!!carried || undefined}>
      <Places {...{ view, room, nameOf }} doneHere={moved ?? null}
        leadTo={() => { document.getElementById('content')?.focus() }}
        onLine={(line, share) => { act({ arrange: setLine(line, share) }) }} onFloat={() => undefined}>
        {(id) => {
          const tab = row.tabs.find((one) => one.id === id)
          if (!tab || !view.rects.has(id)) return null
          const active = row.active === id
          const select = () => { if (!active) act({ select: id }) }
          return (
            <div className="window-pane" data-pane={id} data-active={active || undefined}
              onFocusCapture={(event) => { if (event.currentTarget.contains(event.target)) select() }}
              onKeyDownCapture={(event) => {
                if ((event.key === 'Enter' || event.key === ' ') && panes.chatStrip?.contains(event.target as Node)) select()
              }}
              onKeyDown={(event) => {
                if (!event.currentTarget.contains(event.target as Node)) return
                if (document.querySelector('.veil, .pop')) return
                if ((event.target as Element).closest('.canvas-over')) return
                if (event.defaultPrevented || !(multiple || panes.fills === id) || !isKeyFor('fill-page', event.nativeEvent)) return
                event.preventDefault()
                event.stopPropagation()
                expand(id)
              }}
              onPointerDownCapture={(event) => {
                if (!event.currentTarget.contains(event.target as Node)) {
                  if (panes.chatStrip?.contains(event.target as Node)) select()
                  return
                }
                select()
                if (multiple && onHead(event.target)) begin(id, event, 'head')
              }}
              onDoubleClick={(event) => { if (event.currentTarget.contains(event.target as Node) && onHead(event.target)) expand(id) }}>
              <PaneClose value={multiple && <IconButton data-pane-close icon="close" size={26} label={`Hide ${nameOf(id)} and keep its tab open`} onPress={() => { away(id) }} />}>
                <ChatStrip value={group?.id === id ? panes.chatStrip : null}>{children(tab, active, multiple)}</ChatStrip>
              </PaneClose>
            </div>
          )
        }}
      </Places>
      {carried && <LandsHere lands={carried.lands} nameOf={nameOf} />}
    </div>
  )
}

export function PaneLines({ id }: { id: number }) {
  const panes = usePanes()
  if (!panes) return null
  const { view, expand, away, fills, multiple, row, move } = panes
  const here = view.rects.has(id)
  const at = row.tabs.findIndex((tab) => tab.id === id)
  return <>
    <LayoutLines open={panes.openLayout} rename={panes.setSaving} save={leaves(row.panes.places).length > 1 ? () => { panes.setSaving(true) } : undefined}>
      {(!here || multiple || fills === id) && <>
        <MovePane id={id} />
        {here && <MenuItem icon="fills" onAction={() => { expand(id) }}>{fills === id ? 'Show the other panes' : 'Fill the page'}</MenuItem>}
        {here && multiple && <MenuItem icon="window" onAction={() => { away(id) }}>Hide pane, keep tab</MenuItem>}
      </>}
    </LayoutLines>
    {([-1, 1] as const).map((by) => row.tabs[at + by]?.pinned === row.tabs[at]?.pinned &&
      <MenuItem key={by} icon={<span style={{ rotate: by < 0 ? '180deg' : '0deg' }}><Icon name="chevron" size={15} /></span>}
        onAction={() => { move(id, at + by) }}>{by < 0 ? 'Move tab left' : 'Move tab right'}</MenuItem>)}
  </>
}

export function MovePane(props: { id: number } | { href: string }) {
  const panes = usePanes()
  if (!panes) return null
  const { view, room, nameOf, fills } = panes
  const moving = 'id' in props ? props.id : panes.row.next
  const others = leaves(view.page.places).filter((one) => one !== moving)
  const targets = targetsFor(view, moving, room)
  if (others.length > 1 && fills === null) {
    for (const side of ['left', 'right', 'above', 'below'] as const) targets.push(targetHere(view, moving, { side, of: others }, room))
  }
  const go = (target: Target) => {
    if ('href' in props) panes.openAt(props.href, target)
    else panes.place(props.id, target)
  }
  return targets.length > 0 && <SubMenu label={'href' in props ? 'Open in pane' : 'Move pane'} icon="beside" width={310}>
      {targets.map((target) => <MenuItem key={target.side + target.of.join()} off={target.fits ? undefined : noRoom}
        onAction={() => { go(target) }}>{whereItStands(target, nameOf)}</MenuItem>)}
    </SubMenu>
}
