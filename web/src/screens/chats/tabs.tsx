import { useStore } from '../../store/hooks.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatState } from '../../wire/ChatState.ts'
import { openChat } from './list.ts'
import { MovePane } from '../tabs/panes.tsx'
import { chatHref } from './chat.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type Ref } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { restKeys, type ReturnTo } from '../../parts/hanging.ts'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { nextTabId, splitTabs } from '../../parts/side-tabs/tab-row.ts'
import { Title } from '../../parts/title.tsx'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { RunsAt } from './not-in-wire.ts'
import { chatName, placeIcon } from './words.ts'
import './tabs.css'

/** What a tab says beside its name. */
export type TabSays = 'writes' | 'starts' | 'waits' | 'asks' | 'new'
const says: Record<TabSays, string> = {
  writes: 'Writing', starts: 'Starting', waits: 'Waits for something', asks: 'Asks you something', new: 'New',
}

export interface TabHere {
  chat: ChatRow
  runs?: RunsAt | undefined
  says?: TabSays | undefined
  isShown: boolean
  hasWindow: boolean
}

interface TabsProps {
  tabs: readonly TabHere[]
  /** The one in which the keyboard writes. */
  now: number | null
  carried: number | undefined
  onPress: (chat: number) => void
  onClose: (chat: number) => void
  onHold: (chat: number, event: PointerEvent) => void
  returnTo?: ReturnTo
  ref?: Ref<HTMLDivElement>
}

/** A tab needs so much room, in pixels, and so much the button with those that have none. */
const TAB = 146
const MORE = 46

/** The open chats, in a row. Several can be chosen, because several stand on the page. The
    arrows go from one to the next, Enter brings it up, and Delete closes it. */
export function Tabs({ tabs, now, carried, onPress, onClose, onHold, returnTo, ref }: TabsProps) {
  const row = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  /** The one that Tab leads to, if an arrow went to another one than `now`. */
  const [went, setWent] = useState<number | null>(null)
  /** The tab that the person just asked to close here. */
  const closing = useRef<number | null>(null)
  /** The focused tab (or overflow button, with `chat: null`) that just left the row. */
  const lost = useRef<{ chat: number | null; el: HTMLElement } | null>(null)
  /** What stood in the row at the previous draw, so a gone tab knows its neighbor. */
  const prev = useRef<{ tabs: readonly TabHere[]; here: readonly TabHere[] }>({ tabs: [], here: [] })
  const fallback = () =>
    returnTo?.() ?? row.current?.closest('.chats-head')?.querySelector<HTMLElement>('.button-primary') ?? row.current?.closest<HTMLElement>('main') ?? document.getElementById('content')

  useEffect(() => {
    if (!row.current) return
    const one = row.current
    const look = () => { setWidth(one.clientWidth) }
    const sizes = new ResizeObserver(look)
    sizes.observe(one)
    look()
    return () => { sizes.disconnect() }
  }, [])
  const focused = went !== null && tabs.some(({ chat }) => chat.id === went) ? went : null
  if (went !== null && focused === null) setWent(null)
  const { here, more } = split(tabs, now, width, focused)
  const stop = here.find(({ chat }) => chat.id === focused) ?? here.find(({ chat }) => chat.id === now) ?? here[0]

  useLayoutEffect(() => {
    const was = prev.current
    prev.current = { tabs, here }
    const closedHere = closing.current !== null && !tabs.some(({ chat }) => chat.id === closing.current)
    if (closedHere) closing.current = null
    const gone = lost.current
    lost.current = null
    if (!gone || gone.el.isConnected) return
    const has = document.activeElement
    if (has && has !== document.body) return
    if (!(gone.chat === null && closedHere)) restKeys()
    const wasAt = gone.chat === null ? -1 : was.here.findIndex(({ chat }) => chat.id === gone.chat)
    const next = gone.chat === null ? here.at(-1)?.chat.id : nextTab(was.tabs, gone.chat, here, wasAt < 0 ? 0 : wasAt)
    const to = next !== undefined
      ? row.current?.querySelector<HTMLElement>(`[data-tab="${String(next)}"]`)
      : fallback()
    to?.focus()
    if (next !== undefined && to) {
      queueMicrotask(() => {
        if (to.isConnected && document.activeElement === to) setWent(next)
      })
    }
  })

  const focusOn = (chat: number | undefined) => {
    if (chat === undefined) return
    setWent(chat)
    row.current?.querySelector<HTMLElement>(`[data-tab="${String(chat)}"]`)?.focus()
  }
  const close = (chat: number) => {
    closing.current = chat
    onClose(chat)
    setTimeout(() => {
      if (closing.current === chat) closing.current = null
    }, 0)
  }
  const onKeyDown = (event: KeyboardEvent, chat: number) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const at = here.findIndex((one) => one.chat.id === chat)
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: here.length - 1 }[event.key]
    if (to !== undefined) focusOn(here[(to + here.length) % here.length]?.chat.id)
    else if (event.key === 'Enter' || event.key === ' ') onPress(chat)
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      // The focus goes to the tab beside it, before this one goes.
      focusOn((here[at + 1] ?? here[at - 1])?.chat.id)
      close(chat)
    } else return
    event.preventDefault()
  }
  return (
    <div className="chat-tabs" ref={ref} hidden={tabs.length === 0}>
      <div ref={row} className="chat-tabs-row">
        {here.length > 0 && (
          <div role="tablist" aria-label="Open chats" aria-multiselectable="true">
            {here.map((one) => (
              <Tab
                key={one.chat.id}
                tab={one}
                isNow={one.chat.id === now}
                isStop={one.chat === stop?.chat}
                isCarried={one.chat.id === carried}
                onFocus={() => {
                  if (closing.current !== null && closing.current !== one.chat.id) closing.current = null
                  setWent(one.chat.id)
                }}
                onBlur={() => { setWent(null) }}
                onKeyDown={(event) => { onKeyDown(event, one.chat.id) }}
                onHold={(event) => { onHold(one.chat.id, event) }}
                onPress={() => { onPress(one.chat.id) }}
                onClose={() => { close(one.chat.id) }}
                onGone={(el) => {
                  if (closing.current !== one.chat.id) lost.current = { chat: one.chat.id, el }
                }}
              />
            ))}
          </div>
        )}
        {more.length > 0 && (
          <MoreTabs
            more={more}
            onPress={onPress}
            returnTo={() => {
              const last = prev.current.here.at(-1)?.chat.id
              return (last !== undefined ? row.current?.querySelector<HTMLElement>(`[data-tab="${String(last)}"]`) : null) ?? fallback()
            }}
            onGone={(el) => {
              lost.current = { chat: null, el }
            }}
          />
        )}
      </div>
    </div>
  )
}

interface MoreTabsProps {
  more: readonly TabHere[]
  onPress: (chat: number) => void
  returnTo: ReturnTo
  onGone: (el: HTMLButtonElement) => void
}

function MoreTabs({ more, onPress, returnTo, onGone }: MoreTabsProps) {
  const button = useRef<HTMLButtonElement>(null)
  const gone = useEffectEvent(onGone)
  useLayoutEffect(() => {
    const it = button.current
    return () => {
      if (it?.contains(document.activeElement)) gone(it)
    }
  }, [])
  const label = `${String(more.length)} more ${more.length === 1 ? 'chat' : 'chats'}`
  return (
    <Menu
      label={label}
      width={280}
      returnTo={returnTo}
      button={<Button ref={button} look="quiet" size="medium" label={label}>{`+${String(more.length)}`}</Button>}
    >
      {more.map(({ chat, runs, says: what, hasWindow }) => (
        <MenuItem
          key={chat.id}
          icon={<Icon {...placeIcon(chat.place, runs)} size={16} />}
          note={hasWindow ? 'In a window of its own' : what && says[what]}
          onAction={() => { onPress(chat.id) }}
        >
          {chatName(chat)}
        </MenuItem>
      ))}
    </Menu>
  )
}

interface TabProps {
  tab: TabHere
  isNow: boolean
  isStop: boolean
  isCarried: boolean
  onFocus: () => void
  onBlur: () => void
  onKeyDown: (event: KeyboardEvent) => void
  onHold: (event: PointerEvent) => void
  onPress: () => void
  onClose: () => void
  onGone: (el: HTMLDivElement) => void
}

function Tab({ tab: { chat, runs, says: what, isShown, hasWindow }, isNow, isStop, isCarried, onFocus, onBlur, onKeyDown, onHold, onPress, onClose, onGone }: TabProps) {
  const el = useRef<HTMLDivElement>(null)
  const gone = useEffectEvent(onGone)
  useLayoutEffect(() => {
    const it = el.current
    return () => {
      if (it?.contains(document.activeElement)) gone(it)
    }
  }, [])
  return (
    <div
      ref={el}
      role="tab"
      aria-selected={isShown}
      aria-current={isNow || undefined}
      aria-keyshortcuts="Delete"
      tabIndex={isStop ? 0 : -1}
      data-actions className="chat-tab"
      data-tab={chat.id}
      data-carried={isCarried || undefined}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      onPointerDown={onHold}
      onMouseDown={(event) => { event.preventDefault() }}
      onClick={onPress}
    >
      <Icon {...placeIcon(chat.place, runs)} size={16} />
      <Title lines={1}>{chatName(chat)}</Title>
      {hasWindow && <Icon name="window" size={14} color="mut" label="In a window of its own" />}
      <Mark says={what} />
      <Actions inside name={chatName(chat)} href={chatHref(chat.id)}>
        <MovePane href={chatHref(chat.id)} />
      </Actions>
      {/* Delete does the same, and "Arrange" has a line for it: a button in a tab is
          one that VoiceOver can't reach. */}
      <span
        aria-hidden="true"
        className="chat-tab-close"
        data-takes-press
        onPointerDown={(event) => { event.stopPropagation() }}
        onClick={(event) => {
          event.stopPropagation()
          onClose()
        }}
      >
        <Icon name="close" size={12} />
      </span>
    </div>
  )
}

/** Which tab gets the keyboard after `gone` left the row: the next one in order that stands in
    the row now, else the nearest one before it, else whatever stands at its place. */
export function nextTab(
  was: readonly TabHere[],
  gone: number,
  here: readonly TabHere[],
  wasAt: number,
): number | undefined {
  return nextTabId(was, gone, here, wasAt, ({ chat }) => chat.id)
}

/** Those that have room, in their order. A tab with the focus stays as long as it has it; then
    the ones on the page, then what needs somebody, then what is new or on its way. */
export function split(tabs: readonly TabHere[], now: number | null, width: number, focused: number | null = null): { here: readonly TabHere[]; more: readonly TabHere[] } {
  return splitTabs(tabs, width, {
    tabWidth: TAB,
    moreWidth: MORE,
    gap: 6,
    rank: ({ chat, says: what, isShown }) =>
      chat.id === focused ? 0 : chat.id === now ? 1 : isShown ? 2 : what === 'asks' || what === 'waits' ? 3 : what === undefined ? 5 : 4,
  })
}

/** Never by its color alone: a tab says it too, and so does the pointer that rests on it. */
function Mark({ says: what }: { says: TabSays | undefined }) {
  if (what === undefined) return null
  if (what === 'asks' || what === 'waits') return <Icon name="waiting" size={17} color="ask" label={says[what]} />
  return <span role="img" aria-label={says[what]} title={says[what]} className="chat-tab-dot" data-says={what} />
}

export function saysOf(state: ChatState, isAsking: boolean, isNew: boolean): TabSays | undefined {
  if (isAsking) return 'asks'
  if (typeof state === 'object') return 'waits'
  if (state !== 'quiet') return state
  return isNew ? 'new' : undefined
}

/** Reuse the conversation's answer. A tab alone never opens a server watch. */
export function ChatTabLabel({ id, pinned, fallback }: { id: number; pinned: boolean; fallback: string }) {
  const store = useStore()
  const page = useSyncExternalStore(store.subscribe, () => store.answered(openChat(id)).answer) as ChatPage | null | undefined
  const row = page?.chat
  const name = row ? chatName(row) : fallback
  return <>
    {row ? <Icon {...placeIcon(row.place)} size={16} /> : <Icon name="comment" size={16} />}
    {pinned ? <span className="unseen">{name}, pinned</span> : <Title lines={1}>{name}</Title>}
    {row && <Mark says={saysOf(row.state, row.work?.asking || row.has_open_ask, false)} />}
  </>
}
