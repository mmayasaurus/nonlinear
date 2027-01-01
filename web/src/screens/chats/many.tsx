import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { isKeyFor } from '../../keys.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { Title } from '../../parts/title.tsx'
import { Menu, MenuItem, MenuRule, MenuSection, SubMenu } from '../../parts/menu.tsx'
import { Refused } from '../../parts/refused.tsx'
import { toast } from '../../parts/toast.tsx'
import type { ChatState } from '../../wire/ChatState.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { Command, CommandGroup } from '../command/commands.tsx'
import { useCarry, type Carried, type Lands } from './carry.ts'
import { Chats, type ChatsProps } from './chats.tsx'
import { useKeptPage, type KeptPage } from './keeping.ts'
import {
  asTab, bringUp, closeTab, dockAgain, fillPage, floatAt, intoWindow, leaves, placeForNew, putAt, putAway, setLine, standsNow, staying, viewOf, whereItStands, type Change,
} from './layout.ts'
import { Places, useRoom } from './places.tsx'
import type { ChatProps } from './props.ts'
import { Tabs, type TabHere, type TabSays } from './tabs.tsx'
import { backSays, canFill, fillOrBack, onChat, thingsFor, type Around } from './things.ts'
import { hasKeyboard, useLeadsTo } from './leads-to.ts'
import { holdTyping } from './typing-on.ts'
import { chatName, modelOf, placeIcon } from './words.ts'

/** What the page gives a chat that stands on it. Hand it on to `Chat` as it is. */
export type Standing = Required<Pick<ChatProps, 'panes' | 'putAway' | 'moves' | 'isNow'>> & { isActiveSurface: boolean }

export interface ManyChatsRef {
  next: () => void
  open: (chat: number) => void
  /** What the command menu can do with the chat that was used last. Nothing if none shows. */
  commands: () => CommandGroup | undefined
  openNew: (chat: number) => void
}

export interface ManyChatsProps extends Omit<ChatsProps, 'open' | 'onOpen' | 'onNew' | 'tabs' | 'arrange' | 'isOwn' | 'children'> {
  /** How the chats stand: the preference `chats.page`. */
  kept: KeptPage
  /** Begins a chat. `then` with its number, once the server has it and it is in `list`. */
  onNew: (model: ModelView, tuning: Tuning | null, then: (chat: number) => void, project?: number) => void
  /** Opens a window at `/chat/<number>`: `WindowOp::NewWindow`. `then` once it is there. */
  onOwnWindow: (chat: number, then: () => void) => void
  opening: Sending
  /** Draws a chat, with what it gets from the page. */
  children: (chat: number, standing: Standing) => ReactNode
  pending?: readonly number[]
  ref?: Ref<ManyChatsRef>
}

/** The page of the chats, with as many of them as somebody likes: beside each other, floating,
    in the tabs, or in windows of their own. */
export function ManyChats({ kept, pending, onNew, onOwnWindow, opening, children, ref, ...chats }: ManyChatsProps) {
  const { list, more = {}, models, off } = chats
  const saved = useKeptPage(kept)
  // Opening a chat in a backup or while offline mustn't queue a layout change for later.
  const [local, setLocal] = useState<typeof saved.page>()
  if (local && off === undefined) setLocal(undefined)
  const page = local ?? saved.page
  const change = off === undefined ? saved.change : (by: Change) => { setLocal((before) => by(before ?? saved.page)) }
  const [placesBox, places] = useRoom()
  const { room } = places
  const root = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  /** The one that was used last in this window, and then those that showed here at that moment:
      they stay if there isn't room for all. Another window has others. */
  const [used, setUsed] = useState<readonly number[]>([])
  /** The one that was moved last, to say where it stands now. */
  const [moved, setMoved] = useState<{ chat: number; isClosed: boolean } | null>(null)
  const { leadTo, leadFromTop, leadIfLost, leadToPage, isLeading } = useLeadsTo()
  /** The chat that has the focus, and whether somebody writes there. */
  const inside = useRef<{ chat: number; writes: boolean } | null>(null)
  /** The name of the chat in the hand, kept in case it goes to the trash before it is let go. */
  const heldName = useRef<{ chat: number; name: string } | null>(null)

  const rows = useMemo(() => new Map(list.chats.map((chat) => [chat.id, chat])), [list.chats])
  const known = useMemo(() => new Set([...rows.keys(), ...(pending ?? [])]), [rows, pending])
  const nameOf = useCallback((chat: number) => { const row = rows.get(chat); return row ? chatName(row) : 'A chat' }, [rows])

  const least = useMemo(() => room ?? { width: 1, height: 1 }, [room])
  const still = useMemo(() => viewOf(page, known, least, used), [page, known, least, used])
  /** `goes`: the one that goes first if there isn't room for all. */
  const act = (chat: number, by: Change, goes: number | null = null) => {
    setMoved({ chat, isClosed: false })
    setUsed(staying(still, [chat], goes))
    change(by)
  }
  /** The same for one that goes. Whoever was in it goes on in the one that was used last. */
  const goesAway = (chat: number, by: Change, isClosed: boolean) => {
    const stay = staying(still, chat === still.now || still.now === null ? [] : [still.now]).filter((one) => one !== chat)
    const { now: next } = viewOf(by(page), known, least, stay)
    setMoved({ chat, isClosed })
    setUsed(next === null ? [] : [next, ...stay.filter((one) => one !== next)])
    change(by)
    leadIfLost(next)
  }
  /** Only a tab: whoever is somewhere else stays there. */
  const onlyTab = (chat: number) => {
    setMoved({ chat, isClosed: false })
    change(asTab(chat))
  }
  const drop = (chat: number, lands: Lands) => {
    if (!known.has(chat)) return
    if (lands.at === 'float') act(chat, floatAt(chat, lands.box))
    else if (lands.at === 'tabs') goesAway(chat, putAway(chat), false)
    else if (lands.target.fits) {
      act(chat, putAt(chat, lands.target))
      // Whoever was writing in the one that makes room goes on in this one.
      const written = inside.current?.chat
      if (lands.target.side === 'instead' && written !== undefined && lands.target.of.includes(written)) leadTo(chat)
    }
  }
  const { carried, begin } = useCarry({
    view: still,
    room,
    places: () => places.box,
    tabs,
    onDrop: drop,
    onGone: (chat) => {
      const name = rows.has(chat) ? nameOf(chat) : heldName.current?.chat === chat ? heldName.current.name : 'A chat'
      toast({ text: `“${name}” isn’t here any more, so nothing was moved.`, wrong: true })
    },
    after: (chat, by) => viewOf(by(page), known, least, staying(still, [chat])),
  })
  const startCarry = (chat: number, event: { clientX: number; clientY: number; button: number }, by: Parameters<typeof begin>[2]) => {
    if (event.button !== 0 || !still.page.tabs.includes(chat)) return
    heldName.current = { chat, name: nameOf(chat) }
    begin(chat, event, by)
  }
  useEffect(() => {
    if (carried && rows.has(carried.chat)) heldName.current = { chat: carried.chat, name: nameOf(carried.chat) }
  }, [carried, rows, nameOf])
  // One that floats goes along with the pointer, and is kept once it is let go.
  const lifted = carried?.isFloat && carried.lands?.at === 'float' ? carried.lands.box : undefined
  const liftedChat = carried?.chat
  const view = useMemo(
    () => (lifted && liftedChat !== undefined ? viewOf(floatAt(liftedChat, lifted)(page), known, least, staying(still, [liftedChat])) : still),
    // The box is a new one each time, with the same numbers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [still, page, known, least, liftedChat, lifted?.left, lifted?.top, lifted?.width, lifted?.height],
  )
  const news = useNews(list.chats, useMemo(() => new Set([...view.rects.keys(), ...view.page.windows]), [view]))

  // Before anything was measured nobody knows what has room, but that something stands there.
  const open: ReadonlySet<number> = room ? new Set(view.rects.keys()) : new Set(leaves(still.page.places))
  const { now } = view
  const press = (chat: number) => {
    leadTo(chat)
    act(chat, bringUp(chat, now), now)
  }
  const ownWindow = (chat: number) => {
    onOwnWindow(chat, () => { goesAway(chat, intoWindow(chat), false) })
  }
  const around: Around = { view, room: least, nameOf, act, away: goesAway, goTo: (chat) => { setUsed(staying(still, [chat])); leadTo(chat) }, onOwnWindow: ownWindow, off }
  const openNew = (chat: number) => {
    const target = placeForNew(view, chat, least)
    act(chat, target ? putAt(chat, target) : bringUp(chat, now))
    leadFromTop(chat)
  }
  const tabHere = (chat: number): TabHere[] => {
    const row = rows.get(chat)
    if (!row) return []
    const runs = more[modelOf(row, models)?.id ?? -1]?.runs
    return [{ chat: row, runs, says: saysOf(row.state, row.work?.asking || row.has_open_ask, news.has(chat)), isShown: view.rects.has(chat), hasWindow: view.page.windows.includes(chat) }]
  }
  const next = () => {
    const tabs = view.page.tabs.flatMap(tabHere)
    const at = tabs.findIndex((one) => one.chat.id === now)
    const target = [...tabs.slice(at + 1), ...tabs.slice(0, Math.max(0, at))].find((one) => one.says === 'asks' || one.says === 'waits')
    if (target?.hasWindow) onOwnWindow(target.chat.id, () => {})
    else if (target) press(target.chat.id)
    else toast({ text: 'No other open chat needs you.' })
  }
  useImperativeHandle(ref, () => ({ openNew, next, open: press, commands: () => (now === null ? undefined : onChat(now, around)) }))

  // If the chat goes away with the keyboard in it, to the trash or in another window, what is typed
  // on goes nowhere. What is done here with a chat's place leads the keyboard somewhere by itself.
  const held = useRef<() => void>(undefined)
  useLayoutEffect(() => {
    const has = inside.current
    if (!room || !has || view.rects.has(has.chat)) return
    inside.current = null
    if (isLeading()) return
    held.current?.()
    if (has.writes) held.current = holdTyping(() => hasKeyboard(has.chat))
    leadToPage(has.chat, places.box?.closest('main') ?? null)
  }, [room, view, places.box, leadToPage, isLeading])
  useEffect(() => () => { held.current?.() }, [])

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (now === null || !isKeyFor('fill-page', event.nativeEvent) || !event.currentTarget.contains(event.target as Node)) return
    // The line to write in would take it for a new line.
    event.preventDefault()
    event.stopPropagation()
    const by = fillOrBack(view, now)
    if (by) act(now, by)
  }
  const onHead = (chat: number) => (event: PointerEvent<HTMLElement>) => {
    const target = event.target as HTMLElement
    if (!event.currentTarget.contains(target) || !target.closest('.chat-head') || target.closest('button, input, textarea, [data-takes-press]')) return
    startCarry(chat, event, 'head')
  }

  const stands = (chat: number) => {
    const isFloat = view.page.floats.some((one) => one.chat === chat)
    const isFilled = view.page.fills === chat
    const showPane = isFloat || isFilled || (canFill(view, chat) && (view.rects.get(chat)?.width ?? 0) >= 400)
    const things = thingsFor(chat, around)
    return (
      <div
        className="chat-stand"
        data-stand={chat}
        data-floats={isFloat || undefined}
        data-now={(chat === now && view.rects.size > 1) || undefined}
        data-carried={(chat === carried?.chat && !carried.isFloat) || undefined}
        onFocusCapture={(event) => {
          inside.current = { chat, writes: (event.target as Element).matches('textarea, input') }
          if (used[0] !== chat) setUsed(staying(still, [chat]))
        }}
        onBlurCapture={() => { inside.current = null }}
        onPointerDown={onHead(chat)}
        onMouseDown={(event) => {
          // Whoever writes in another chat goes on there after moving this one.
          const target = event.target as HTMLElement
          if (target.closest('.chat-head, .chat-grip') && !target.closest('button, input, textarea')) event.preventDefault()
        }}
      >
        {children(chat, {
          isNow: chat === now && view.rects.size > 1,
          isActiveSurface: chat === now,
          // Where there is little room, the menu beside it has it.
          panes: showPane && (
            <PaneButton
              icon={isFloat || isFilled ? 'beside' : 'fills'}
              label={isFloat || isFilled ? backSays(view, chat) : 'Fill the page'}
              onPress={() => { act(chat, isFloat || isFilled ? dockAgain(chat) : fillPage(chat)) }}
              isOwn={isLeading}
              returnTo={() => {
                const more = root.current?.querySelector<HTMLElement>(`[data-stand="${String(chat)}"] .chat-panes [aria-haspopup="true"]`)
                return more && more.getClientRects().length > 0 && getComputedStyle(more).visibility === 'visible' ? more : root.current?.closest<HTMLElement>('main')
              }}
            />
          ),
          putAway: <IconButton icon="close" label="Put away, it stays in the tabs" size={28} onPress={() => { goesAway(chat, putAway(chat), false) }} />,
          moves: things.stands.map(asItem),
        })}
        {/* "Arrange" makes it bigger and smaller by the keyboard. */}
        {isFloat && (
          <span className="chat-grip" aria-hidden="true" onPointerDown={(event) => { startCarry(chat, event, 'corner') }}>
            <Icon name="grip" size={16} />
          </span>
        )}
      </div>
    )
  }

  const newChat = () =>
    root.current?.querySelector<HTMLElement>('.chats-head .button-primary') ?? root.current?.closest<HTMLElement>('main')

  return (
    <div ref={root} className="many-chats" onKeyDownCapture={onKeyDown} data-carrying={carried ? '' : undefined}>
      <Chats
        {...chats}
        open={open}
        onNext={next}
        tabs={
          <Tabs
            ref={tabs}
            tabs={view.page.tabs.flatMap(tabHere)}
            now={now}
            carried={carried?.chat}
            onPress={press}
            onClose={(chat) => { goesAway(chat, closeTab(chat), true) }}
            onHold={(chat, event) => { startCarry(chat, event, 'tab') }}
          />
        }
        arrange={now !== null && <Arrange chat={now} around={around} returnTo={newChat} isOwn={isLeading} />}
        isOwn={isLeading}
        onOpen={({ id }, isTab) => {
          if (isTab) onlyTab(id)
          else press(id)
        }}
        onNew={(model, tuning, isTab, then, project) => {
          onNew(model, tuning, (chat) => {
            then()
            if (isTab && project === undefined) onlyTab(chat)
            else openNew(chat)
          }, project)
        }}
      >
        <div className="chats-many">
          <div className="chats-no"><Refused what="Not opened.">{opening.refused}</Refused></div>
          <div className="chats-room" ref={placesBox}>
            {room && (
              <Places
                view={view}
                room={room}
                nameOf={nameOf}
                onLine={(line, share) => { change(setLine(line, share)) }}
                onFloat={(chat, box) => { act(chat, floatAt(chat, box)) }}
                doneHere={moved}
              >
                {stands}
              </Places>
            )}
            {carried && !carried.isFloat && <LandsHere lands={carried.lands} nameOf={nameOf} />}
          </div>
        </div>
      </Chats>
      {carried && !carried.isFloat && <Held carried={carried} row={rows.get(carried.chat)} />}
      <p className="unseen" role="status">
        {moved && (moved.isClosed ? `${nameOf(moved.chat)} is closed. It is still in All chats.` : `${nameOf(moved.chat)}: ${standsNow(view, moved.chat, least, nameOf)}.`)}
      </p>
    </div>
  )
}

const asItem = ({ id, words, icon, caps, off, onDo }: Command) => (
  <MenuItem key={id} id={id} icon={icon} off={off} right={caps && <Keys press={caps} />} onAction={onDo}>{words}</MenuItem>
)

/** The button that fills the page or puts a chat back. If it goes while it has the focus, the menu
    beside it takes over (which has the same line). */
function PaneButton({ icon, label, onPress, returnTo, isOwn }: {
  icon: 'beside' | 'fills'
  label: string
  onPress: () => void
  returnTo: ReturnTo
  isOwn: () => boolean
}) {
  const pressed = useRef(false)
  const button = useGoesAway<HTMLButtonElement>(returnTo, () => pressed.current || isOwn())
  return (
    <IconButton
      ref={button}
      icon={icon}
      label={label}
      size={28}
      onPress={() => {
        pressed.current = true
        onPress()
        setTimeout(() => { pressed.current = false }, 0)
      }}
    />
  )
}

/** Everything that can be done with the place of the chat that was used last. */
function Arrange({ chat, around, returnTo, isOwn }: { chat: number; around: Around; returnTo: ReturnTo; isOwn: () => boolean }) {
  const { steps, stands, others, places, beside } = thingsFor(chat, around)
  const button = useGoesAway<HTMLButtonElement>(returnTo, isOwn)
  return (
    <Menu
      label="Arrange"
      width={290}
      returnTo={returnTo}
      button={<Button ref={button} size="tall" icon="beside" label="Arrange"><span className="chats-arrange"><Icon name="chevron" size={12} /></span></Button>}
    >
      <MenuSection title={around.nameOf(chat)}>{steps.map(asItem)}</MenuSection>
      <SubMenu label="Another place" icon="beside" width={290} off={places.length === 0 ? 'No other chat stands beside it' : undefined}>{places.map(asItem)}</SubMenu>
      <SubMenu label="Put another chat beside it" icon="plus" width={290} off={beside.length === 0 ? 'No other chat is in the tabs' : undefined}>{beside.map(asItem)}</SubMenu>
      <MenuRule />
      <MenuSection label="How it stands">{stands.map(asItem)}</MenuSection>
      <MenuRule />
      <MenuSection label="Its tab, and the next chat">{others.map(asItem)}</MenuSection>
    </Menu>
  )
}

/** Where the chat would land, in words. */
function LandsHere({ lands, nameOf }: { lands: Lands | undefined; nameOf: (chat: number) => string }) {
  if (!lands || lands.at === 'tabs') return null
  const isPlace = lands.at === 'place'
  const words = !isPlace ? 'Floats here' : lands.target.fits ? whereItStands(lands.target, nameOf) : 'No room here'
  const { left, top, width, height } = lands.box
  return (
    <div className="chats-lands" data-off={(isPlace && !lands.target.fits) || undefined} style={{ left, top, width, height }}>
      <div>
        <strong><Title>{words}</Title></strong>
        {isPlace && lands.target.fits && <span><Keys press={['⇧']} /> to let it float</span>}
      </div>
    </div>
  )
}

/** As wide as `.chats-held` can get, in pixels. */
const WIDEST = 420
function Held({ carried, row }: { carried: Carried; row: Parameters<typeof chatName>[0] & Parameters<typeof placeIconOf>[0] | undefined }) {
  if (!row) return null
  return (
    // Where there is no room at the right of the pointer, it goes to its left.
    <div className="chats-held" aria-hidden="true" data-at-left={carried.x + 8 + WIDEST > window.innerWidth || undefined} style={{ left: carried.x, top: carried.y + 6 }}>
      {placeIconOf(row)}
      <Title lines={1}>{chatName(row)}</Title>
      {carried.lands?.at === 'tabs' && <span>Only in the tabs</span>}
    </div>
  )
}
const placeIconOf = ({ place }: { place: Parameters<typeof placeIcon>[0] }) => <Icon {...placeIcon(place)} size={16} />

function saysOf(state: ChatState, isAsking: boolean, isNew: boolean): TabSays | undefined {
  if (isAsking) return 'asks'
  if (typeof state === 'object') return 'waits'
  if (state !== 'quiet') return state
  return isNew ? 'new' : undefined
}

/** Those that ended an answer while they weren't in sight, here or in a window of their own, until
    they are. */
function useNews(chats: readonly { id: number; state: ChatState }[], shown: ReadonlySet<number>): ReadonlySet<number> {
  const [seen, setSeen] = useState<{ busy: ReadonlySet<number>; news: ReadonlySet<number> }>({ busy: new Set(), news: new Set() })
  const busy = new Set(chats.flatMap(({ id, state }) => (state === 'writes' ? [id] : [])))
  const news = new Set([...seen.news, ...[...seen.busy].filter((id) => !busy.has(id))].filter((id) => !shown.has(id) && !busy.has(id)))
  const isSame = (a: ReadonlySet<number>, b: ReadonlySet<number>) => a.size === b.size && [...a].every((id) => b.has(id))
  if (!isSame(busy, seen.busy) || !isSame(news, seen.news)) setSeen({ busy, news })
  return news
}
