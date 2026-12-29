import type { ReactNode } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import { Empty } from '../../parts/empty.tsx'
import { useKeptPage, type KeptPage } from './keeping.ts'
import { dockAgain, intoWindow } from './layout.ts'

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
  if (page.tabs.includes(chat) && !page.windows.includes(chat)) {
    return (
      <div className="chat-elsewhere">
        <Empty
          icon="beside"
          title="This chat is in the big window"
          actions={<Button look="primary" off={off} onPress={() => { change(intoWindow(chat)) }}>Show it here</Button>}
        >
          You can close this window. Nothing is lost.
        </Empty>
      </div>
    )
  }
  return children(<IconButton icon="beside" label="Put it back into the big window" size={28} off={off} onPress={() => { change(dockAgain(chat)) }} />)
}
