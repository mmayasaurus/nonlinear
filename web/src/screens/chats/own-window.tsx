import { useCallback, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { useKeptPage, type KeptPage } from './keeping.ts'
import { ChatLeaving } from './keeps-focus.tsx'
import { dockAgain, intoWindow, type Change } from '../../parts/panes/layout.ts'
import './places.css'

interface OwnWindowProps {
  chat: number
  /** The same preference `chats.page` as the big window has. */
  kept: KeptPage
  off?: string | undefined
  /** Draws the chat. `panes` goes to `Chat` as it is. */
  children: (panes: ReactNode) => ReactNode
}

/** A chat in a window of its own, at `/chat/<number>`. A chat stands in one place only: if it was
    brought up in the big window meanwhile, this one says so and offers to take it back. */
export function OwnWindow({ chat, kept, off, children }: OwnWindowProps) {
  const { page, change } = useKeptPage(kept)
  const isElsewhere = page.tabs.includes(chat) && !page.windows.includes(chat)
  const box = useRef<HTMLDivElement>(null)
  const showHere = useRef<HTMLButtonElement>(null)
  /** Which side this window itself asked for in this very turn. */
  const asked = useRef<'away' | 'here' | null>(null)
  const was = useRef(isElsewhere)

  const line = useCallback(() => box.current?.querySelector<HTMLElement>('.chat-write textarea'), [])
  /** The page changes within the turn of the press. If it doesn't, the change was refused, and
      whoever moves the chat later is somebody else. */
  const ask = (side: 'away' | 'here', by: Change) => {
    asked.current = side
    change(by)
    setTimeout(() => { asked.current = null }, 0)
  }
  const leaving = useMemo(
    () => ({
      returnTo: () => showHere.current,
      isOwn: () => asked.current === 'away',
    }),
    [],
  )

  useLayoutEffect(() => {
    if (was.current === isElsewhere) return
    was.current = isElsewhere
    const isOwn = asked.current === (isElsewhere ? 'away' : 'here')
    asked.current = null
    if (!isOwn) return
    const to = isElsewhere ? showHere.current : line()
    ;(to ?? box.current?.closest('main'))?.focus()
  }, [isElsewhere, line])

  return (
    <div ref={box} className="chat-own">
      {isElsewhere ? (
        <Elsewhere
          showHere={showHere}
          off={off}
          returnTo={line}
          isOwn={() => asked.current === 'here'}
          onShowHere={() => { ask('here', intoWindow(chat)) }}
        />
      ) : (
        <ChatLeaving value={leaving}>
          <Here returnTo={leaving.returnTo} isOwn={leaving.isOwn}>
            {children(
              <IconButton
                icon="beside"
                label="Put it back into the big window"
                size={28}
                off={off}
                onPress={() => { ask('away', dockAgain(chat)) }}
              />,
            )}
          </Here>
        </ChatLeaving>
      )}
    </div>
  )
}

function Elsewhere({
  showHere,
  off,
  returnTo,
  isOwn,
  onShowHere,
}: {
  showHere: RefObject<HTMLButtonElement | null>
  off: string | undefined
  returnTo: ReturnTo
  isOwn: () => boolean
  onShowHere: () => void
}) {
  const gone = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  return (
    <div ref={gone} className="chat-elsewhere">
      <Empty
        icon="beside"
        title="This chat is in the big window"
        actions={<Button ref={showHere} look="primary" off={off} onPress={onShowHere}>Show it here</Button>}
      >
        You can close this window. Nothing is lost.
      </Empty>
    </div>
  )
}

function Here({ returnTo, isOwn, children }: { returnTo: ReturnTo; isOwn: () => boolean; children: ReactNode }) {
  const gone = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  return <div ref={gone} className="chat-own-here">{children}</div>
}
