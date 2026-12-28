import { useState, type ReactNode } from 'react'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { Refused } from '../../parts/refused.tsx'
import { toast } from '../../parts/toast.tsx'
import type { ChatList } from '../../wire/ChatList.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import { FindChat } from './find.tsx'
import { FirstChat } from './first-chat.tsx'
import type { MoreOfModels } from './not-in-wire.ts'
import { NewChat } from './pick.tsx'
import type { ChatAccount } from './words.ts'
import './chats.css'

export interface ChatsProps {
  /** All chats, whichever was used last first. */
  list: ChatList
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  more?: MoreOfModels | undefined
  /** Begins a chat. `tuning`: set it like that before its first message. `null`: as usual. `then`
      once the server has it. */
  onNew: (model: ModelView, tuning: Tuning | null, isTab: boolean, then: () => void) => void
  starting: Sending
  onSearch: (words: string) => void
  /** What was found, and for which words. */
  found: { words: string; list: ChatList }
  /** The chats that stand on the page. */
  open: ReadonlySet<number>
  onOpen: (chat: ChatRow, isTab: boolean) => void
  onSignIn: (place: ChatPlace) => void
  /** The address of the trash. */
  trash: string
  off?: string | undefined
  /** The tabs of the open chats, and how they stand. For whoever puts several beside each other. */
  tabs?: ReactNode
  arrange?: ReactNode
  /** The open chats. Without one the page offers to begin one. */
  children?: ReactNode
}

/** The page of the chats: what is open, finding any other, and a new one. */
export function Chats(props: ChatsProps) {
  const { list, models, accounts, more, onNew, starting, onSearch, found, open, onOpen, onSignIn, trash, off, tabs, arrange, children } = props
  const [shows, setShows] = useState<'new' | 'find' | null>(null)
  const close = () => { setShows(null) }
  const last = list.chats[0]
  const hasTabs = tabs !== undefined
  const newButton = () => document.querySelector<HTMLElement>('.chats-head .button-primary')
  const isNone = open.size === 0
  return (
    <div className="chats">
      <header className="chats-head">
        <h1 className={hasTabs ? 'unseen' : undefined}>Chats</h1>
        <div className="chats-tabs">{tabs}</div>
        <IconButton icon="search" label="All chats" size={34} framed onPress={() => { setShows('find') }} />
        {arrange}
        <Button look="primary" icon="plus" off={off} onPress={() => { setShows('new') }}>
          New chat
        </Button>
      </header>
      {isNone ? (
        <>
          <FirstChat
            {...{ models, accounts, more, last, off }}
            isPending={starting.isSaving}
            onStart={(model) => { onNew(model, null, false, () => undefined) }}
            onEvery={() => { setShows('new') }}
          />
          {shows === null && <div className="chats-no"><Refused what="Not started.">{starting.refused}</Refused></div>}
        </>
      ) : (
        <div className="chats-open">{children}</div>
      )}
      {shows === 'new' && (
        <NewChat
          {...{ models, accounts, more, last, off, hasTabs, onSignIn }}
          isPending={starting.isSaving}
          refused={starting.refused}
          onStart={(model, tuning, isTab) => { onNew(model, tuning, isTab, close) }}
          onClose={close}
          returnTo={newButton}
        />
      )}
      {shows === 'find' && (
        <FindChat
          {...{ onSearch, found, open, hasTabs, trash }}
          onOpen={(chat, isTab) => {
            close()
            onOpen(chat, isTab)
          }}
          onClose={close}
        />
      )}
    </div>
  )
}

/** After a chat went to the trash: it says so, and offers the way back. */
export function sayTrashed(name: string, onPutBack: () => void) {
  toast({ text: `“${name}” is in the trash`, icon: 'trash', action: { name: 'Put it back', icon: 'undo', onPress: onPutBack } })
}
