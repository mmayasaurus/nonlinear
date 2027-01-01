import { ChatStrip, usePaneActive } from '../../parts/panes/active.ts'
import { use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { isKeyFor } from '../../keys.ts'
import { isComposing } from '../../parts/composing.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Sending } from '../../parts/drafts.ts'
import { Refused } from '../../parts/refused.tsx'
import { toast } from '../../parts/toast.tsx'
import type { ChatList } from '../../wire/ChatList.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { KeyModelPrices } from '../keys/chat-keys.ts'
import { FindChat, type FindChatProps } from './find.tsx'
import { FirstChat } from './first-chat.tsx'
import type { MoreOfModels } from './not-in-wire.ts'
import { NewChat } from './pick.tsx'
import type { ChatAccount } from './words.ts'
import './chats.css'

export interface ChatsProps {
  onNext?: () => void
  startNew?: (() => void) | undefined
  /** All chats, whichever was used last first. */
  list: ChatList
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  companyKeys?: CompanyKeys | undefined
  keyPrices?: KeyModelPrices | undefined
  more?: MoreOfModels | undefined
  /** Begins a chat. It begins as usual, and `tuning` is what is changed of that before its first
      message, as in `onTune`. `null`: nothing. `then` once the server has it. */
  onNew: (model: ModelView, tuning: Tuning | null, isTab: boolean, then: () => void, project?: number) => void
  starting: Sending
  onSearch: (words: string) => void
  /** What was found, and for which words. */
  found: FindChatProps['found']
  /** Why the server looks for nothing, and for which words it said that. */
  noSearch?: { words: string; says: string } | undefined
  /** The chats that stand on the page. */
  open: ReadonlySet<number>
  onOpen: (chat: ChatRow, isTab: boolean) => void
  onSignIn: (place: ChatPlace) => void
  onAddKey?: ((company?: string) => void) | undefined
  onBrowseKeyModels?: ((row: KeyRow, then: (model: ModelView) => void) => void) | undefined
  onManageKeys?: (() => void) | undefined
  /** The address of the trash. */
  trash: string
  /** The address of AI accounts, linked from the empty state when no model is ready. */
  accountsHref?: string | undefined
  /** Models or accounts are still loading for the first time. */
  isLoading?: boolean | undefined
  modelProblem?: string | undefined
  off?: string | undefined
  /** The tabs of the open chats, and how they stand. For whoever puts several beside each other. */
  tabs?: ReactNode
  arrange?: ReactNode
  bring?: (empty: boolean) => ReactNode
  /** Whether what closes `FirstChat` now is this window’s own doing, so keys needn’t rest. */
  isOwn?: (() => boolean) | undefined
  /** The open chats. If none of them shows, the page offers to begin one, and these are still there,
      out of sight. */
  children?: ReactNode
}

/** The page of the chats: what is open, finding any other, and a new one. */
export function Chats(props: ChatsProps) {
  const { list, models, accounts, companyKeys, keyPrices, more, onNew, starting, onSearch, found, noSearch, open, onOpen, onSignIn, onAddKey, onBrowseKeyModels, onManageKeys, trash, accountsHref, isLoading, modelProblem, off, tabs, arrange, isOwn, children } = props
  const [shows, setShows] = useState<'new' | 'find' | null>(null)
  const { startNew } = props
  if (startNew && !off && shows !== 'new') setShows('new')
  useEffect(() => {
    if (!startNew) return
    if (off) toast({ text: 'Couldn’t start a chat.', note: off, wrong: true })
    startNew()
  }, [startNew, off])
  const box = useRef<HTMLDivElement>(null)
  const close = () => {
    if (shows === 'find') found.reset?.()
    setShows(null)
  }
  const paneActive = usePaneActive()
  const strip = use(ChatStrip)
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!paneActive) return
    if (!event.metaKey || !event.altKey || isComposing(event) || event.defaultPrevented || document.querySelector('.veil, .pop, .picture-editor')) return
    const target = event.target as Node
    if (!box.current?.contains(target) && !strip?.contains(target) && !box.current?.closest('main')?.matches(':focus') && target !== document.body) return
    if (isKeyFor('new-chat', event) && !off) setShows('new')
    else if (isKeyFor('next-chat', event) && props.onNext) props.onNext()
    else return
    event.preventDefault()
  })
  useEffect(() => {
    const hear = (event: KeyboardEvent) => { onKey(event) }
    window.addEventListener('keydown', hear)
    return () => { window.removeEventListener('keydown', hear) }
  }, [])
  const goTo = useGoTo(open, shows, box)
  const last = list.chats[0]
  const hasTabs = tabs !== undefined
  const newButton = () => box.current?.querySelector<HTMLElement>('.chats-head .button-primary')
  const isNone = open.size === 0
  const start = (model: ModelView, tuning: Tuning | null, isTab: boolean, then?: () => void, project?: number) => {
    const there = goTo.theNewOne()
    onNew(model, tuning, isTab, () => {
      then?.()
      there()
      // Something else can be open by now.
      setShows((now) => (now === 'new' ? null : now))
    }, project)
  }
  return (
    <div ref={box} className="chats">
      <header className="chats-head">
        <h1 className={hasTabs ? 'unseen' : undefined}>Chats</h1>
        <div className="chats-tabs">{tabs}</div>
        <IconButton icon="search" label="All chats" size={34} framed onPress={() => { setShows('find') }} />
        {arrange}
        {!isNone && props.bring?.(false)}
        <Button compactIcon look="primary" icon="plus" off={off} onPress={() => { setShows('new') }}>
          New chat
        </Button>
      </header>
      {shows !== 'new' && <div className="chats-no"><Refused what="Not started.">{starting.refused}</Refused></div>}
      {/* What was put away stays as it was left, also if nothing shows. */}
      <div className="chats-open" data-none={isNone || undefined}>
        {children}
        {isNone && (
          <FirstChat
            bring={props.bring?.(true)}
            onAddKey={onAddKey ? () => { onAddKey() } : undefined}
            {...{ models, accounts, companyKeys, more, last, accountsHref, isLoading, modelProblem, off }}
            isPending={starting.isSaving}
            onStart={(model, then) => { start(model, null, false, then) }}
            onEvery={() => { setShows('new') }}
            returnTo={() => box.current?.closest<HTMLElement>('main')}
            isOwn={isOwn}
          />
        )}
      </div>
      {shows === 'new' && (
        <NewChat
          {...{ models, accounts, companyKeys, keyPrices, more, last, isLoading, modelProblem, off, hasTabs, onSignIn, onManageKeys, onAddKey }}
          isPending={starting.isSaving}
          refused={starting.refused}
          onBrowseKeyModels={
            onBrowseKeyModels
              ? (row) => {
                  close()
                  onBrowseKeyModels(row, (picked) => { start(picked, null, false) })
                }
              : undefined
          }
          onStart={(model, tuning, isTab, project) => { start(model, tuning, isTab, undefined, project) }}
          onClose={close}
          returnTo={newButton}
        />
      )}
      {shows === 'find' && (
        <FindChat
          {...{ onSearch, found, noSearch, models, more, open, hasTabs, trash }}
          onOpen={(chat, isTab) => {
            close()
            goTo.the(chat.id)
            onOpen(chat, isTab)
          }}
          onClose={close}
        />
      )}
    </div>
  )
}

/** Leads into the line of a chat that was begun or opened from here, once it is on the page, and
    takes the focus from nobody: only from the button that led there, or if nothing has it. */
function useGoTo(open: ReadonlySet<number>, shows: 'new' | 'find' | null, box: { current: HTMLElement | null }) {
  const to = useRef<{ chat: number } | { not: ReadonlySet<number>; isLeft: boolean } | null>(null)
  const now = useRef({ open, shows })
  useEffect(() => {
    now.current = { open, shows }
    const goes = to.current
    if (!goes || shows !== null) return
    const chat = 'chat' in goes ? goes.chat : [...open].find((id) => !goes.not.has(id))
    const line = chat === undefined ? null : box.current?.querySelector<HTMLElement>(`[data-chat="${String(chat)}"] .chat-write textarea`)
    if (!line) return
    to.current = null
    const has = document.activeElement
    const isFree = !has || has === document.body || has.matches('main') || (!('isLeft' in goes && goes.isLeft) && has.closest('.chats-head') !== null)
    if (isFree && !line.closest('[data-background]')) line.focus()
  })
  return {
    the: (chat: number) => { to.current = { chat } },
    /** To call when a new one is asked for. What it gives is for the moment in which it is there. */
    theNewOne: () => {
      const { open: not, shows: from } = now.current
      return () => { to.current = { not, isLeft: now.current.shows !== from } }
    },
  }
}

/** After a chat went to the trash: it says so, and offers the way back. */
export function sayTrashed(name: string, onPutBack: () => void) {
  toast({ text: `“${name}” is in Trash`, icon: 'trash', action: { name: 'Put it back', icon: 'undo', onPress: onPutBack } })
}
