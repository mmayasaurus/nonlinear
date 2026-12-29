import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type Ref } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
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
  ref?: Ref<HTMLDivElement>
}

/** A tab needs so much room, in pixels, and so much the button with those that have none. */
const TAB = 146
const MORE = 46

/** The open chats, in a row. Several can be chosen, because several stand on the page. The
    arrows go from one to the next, Enter brings it up, and Delete closes it. */
export function Tabs({ tabs, now, carried, onPress, onClose, onHold, ref }: TabsProps) {
  const row = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  /** The one that Tab leads to, if an arrow went to another one than `now`. */
  const [went, setWent] = useState<number | null>(null)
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
  const focusOn = (chat: number | undefined) => {
    if (chat === undefined) return
    setWent(chat)
    row.current?.querySelector<HTMLElement>(`[data-tab="${String(chat)}"]`)?.focus()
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
      onClose(chat)
    } else return
    event.preventDefault()
  }
  return (
    <div className="chat-tabs" ref={ref}>
      <div ref={row} className="chat-tabs-row">
        {here.length > 0 && (
          <div role="tablist" aria-label="Open chats" aria-multiselectable="true">
            {here.map(({ chat, runs, says: what, isShown, hasWindow }) => (
              <div
                key={chat.id}
                role="tab"
                aria-selected={isShown}
                aria-current={chat.id === now || undefined}
                aria-keyshortcuts="Delete"
                tabIndex={chat === stop?.chat ? 0 : -1}
                className="chat-tab"
                data-tab={chat.id}
                data-carried={chat.id === carried || undefined}
                onFocus={() => { setWent(chat.id) }}
                onBlur={() => { setWent(null) }}
                onKeyDown={(event) => { onKeyDown(event, chat.id) }}
                onPointerDown={(event) => { onHold(chat.id, event) }}
                onMouseDown={(event) => { event.preventDefault() }}
                onClick={() => { onPress(chat.id) }}
              >
                <Icon {...placeIcon(chat.place, runs)} size={16} />
                <Title lines={1}>{chatName(chat)}</Title>
                {hasWindow && <Icon name="window" size={14} color="mut" label="In a window of its own" />}
                <Mark says={what} />
                {/* Delete does the same, and "Arrange" has a line for it: a button in a tab is
                    one that VoiceOver can't reach. */}
                <span
                  aria-hidden="true"
                  className="chat-tab-close"
                  data-takes-press
                  onPointerDown={(event) => { event.stopPropagation() }}
                  onClick={(event) => {
                    event.stopPropagation()
                    onClose(chat.id)
                  }}
                >
                  <Icon name="close" size={12} />
                </span>
              </div>
            ))}
          </div>
        )}
        {more.length > 0 && (
          <Menu
            label={`${String(more.length)} more ${more.length === 1 ? 'chat' : 'chats'}`}
            width={280}
            button={<Button look="quiet" size="medium" label={`${String(more.length)} more ${more.length === 1 ? 'chat' : 'chats'}`}>{`+${String(more.length)}`}</Button>}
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
        )}
      </div>
    </div>
  )
}

/** Those that have room, in their order. A tab with the focus stays as long as it has it; then
    the ones on the page, then what needs somebody, then what is new or on its way. */
export function split(tabs: readonly TabHere[], now: number | null, width: number, focused: number | null = null): { here: readonly TabHere[]; more: readonly TabHere[] } {
  if (width === 0) return { here: [], more: [] }
  const all = Math.floor((width + 6) / TAB)
  if (tabs.length <= all) return { here: tabs, more: [] }
  const most = Math.max(Math.floor((width - MORE) / TAB), 1)
  const rank = ({ chat, says: what, isShown }: TabHere) =>
    chat.id === focused ? 0 : chat.id === now ? 1 : isShown ? 2 : what === 'asks' || what === 'waits' ? 3 : what === undefined ? 5 : 4
  const first = new Set([...tabs].sort((a, b) => rank(a) - rank(b)).slice(0, most))
  return { here: tabs.filter((tab) => first.has(tab)), more: tabs.filter((tab) => !first.has(tab)) }
}

/** Never by its color alone: a tab says it too, and so does the pointer that rests on it. */
function Mark({ says: what }: { says: TabSays | undefined }) {
  if (what === undefined) return null
  if (what === 'asks' || what === 'waits') return <Icon name="waiting" size={17} color="ask" label={says[what]} />
  return <span role="img" aria-label={says[what]} title={says[what]} className="chat-tab-dot" data-says={what} />
}
