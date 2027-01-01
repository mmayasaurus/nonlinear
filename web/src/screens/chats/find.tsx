import { useEffect, useEffectEvent, useState } from 'react'
import { Autocomplete } from 'react-aria-components/Autocomplete'
import { ListBox, ListBoxItem } from 'react-aria-components/ListBox'
import { Input, SearchField } from 'react-aria-components/SearchField'
import { Icon } from '../../icons/icon.tsx'
import { When } from '../../parts/ago.tsx'
import { isComposing } from '../../parts/composing.ts'
import { Dialog } from '../../parts/dialog.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { isWholeList, useVirtualLines } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Reached } from '../../parts/menu.tsx'
import { Tick } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { ChatList } from '../../wire/ChatList.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { MoreOfModels, RunsAt } from './not-in-wire.ts'
import { chatName, modelOf, placeIcon } from './words.ts'
import './find.css'
import './pick.css'

export interface FindChatProps {
  /** What is typed, each time it changes, and '' when it opens. */
  onSearch: (words: string) => void
  /** What was found, and for which words. Until the answer to what is typed now is here, the old
      one stays, and it says that it is searching. */
  found: { words: string; list: ChatList; isLoading?: boolean; more?: (() => void) | undefined; reset?: () => void }
  /** Why the server looks for nothing, and for which words it said that. */
  noSearch?: { words: string; says: string } | undefined
  /** What tells where a chat's model runs. */
  models: readonly ModelView[]
  more?: MoreOfModels | undefined
  /** The chats that stand on the page already. */
  open: ReadonlySet<number>
  onOpen: (chat: ChatRow, isTab: boolean) => void
  /** Chats can stand beside each other here, so it says how one becomes a tab. */
  hasTabs?: boolean
  /** The address of the trash. */
  trash: string
  onClose: () => void
  returnTo?: ReturnTo
}

/** Every chat, the one that was used last first, and finding one by its name or its words. */
export function FindChat(props: FindChatProps) {
  return (
    <Dialog label="All chats" width={700} isOpen onClose={props.onClose} close={null} {...(props.returnTo && { returnTo: props.returnTo })}>
      <Inside {...props} />
    </Dialog>
  )
}

function Inside({ onSearch, found, noSearch, models, more = {}, open, onOpen, hasTabs = false, trash, onClose }: FindChatProps) {
  const [typed, setTyped] = useState('')
  const [asTab, setAsTab] = useState(false)
  const { chats, in_trash: inTrash = 0 } = found.list
  const words = typed.trim()
  /** What stands here isn't what was found for these words. */
  const no = noSearch?.words.trim() === words ? noSearch.says : undefined
  const isOld = found.isLoading === true || found.words.trim() !== words || no !== undefined
  const isSearching = isOld && no === undefined
  // What was found last time was for other words.
  const begin = useEffectEvent(() => { onSearch('') })
  useEffect(() => { begin() }, [])
  const has = (key: string) => chats.some(({ id }) => String(id) === key)
  const lines = useVirtualLines(typed, chats.map(({ id }) => String(id)), !isOld)
  const [went, setWent] = useState<string | null>(null)
  const isOpened = (key: string, isTab: boolean) => {
    const one = chats.find(({ id }) => String(id) === key)
    // What was found for other words isn't what somebody is waiting for.
    if (one && !isOld) onOpen(one, isTab)
  }
  const total = found.list.total ?? chats.length
  const count = `${chats.length < total ? String(chats.length) + ' of ' : ''}${String(total)} ${total === 1 ? 'chat' : 'chats'}`
  return (
    <div
      className="chat-pick"
      onScrollCapture={({ target }) => {
        if (!isOld && target instanceof HTMLElement && target.scrollHeight - target.scrollTop - target.clientHeight < 600) found.more?.()
      }}
      onFocusCapture={(event) => {
        lines.onFocusCapture(event)
        const key = event.target instanceof HTMLElement ? event.target.closest<HTMLElement>('[role=option]')?.dataset['key'] : undefined
        if (key !== undefined) setWent(key)
      }}
      onKeyDownCapture={(event) => {
        if (isComposing(event)) return
        lines.onKeyDownCapture(event)
        // The keys can also be in the list itself.
        const isAtLines = event.target instanceof HTMLInputElement ? event.target.type === 'search' : isWholeList(event.target) || (event.target instanceof Element && event.target.closest('[role=option]') !== null)
        if (event.key !== 'Enter' || event.isDefaultPrevented() || !isAtLines) return
        event.preventDefault()
        event.stopPropagation()
        const key = went !== null && has(went) ? went : String(chats[0]?.id ?? '')
        isOpened(key, hasTabs && (event.shiftKey || asTab))
      }}
    >
      <Autocomplete
        inputValue={typed}
        onInputChange={(now) => {
          setTyped(now)
          setWent(null)
          onSearch(now)
        }}
      >
        <SearchField className="pick-search" aria-label="Find a chat by its words" autoFocus>
          <Icon name="search" size={18} />
          <Input
            placeholder="Find a chat by its words"
            onKeyDownCapture={(event) => {
              if (event.key === 'Backspace') event.stopPropagation()
              // By itself the first Esc would only empty the line.
              if (event.key !== 'Escape') return
              event.preventDefault()
              event.stopPropagation()
              onClose()
            }}
          />
          <Keys press={['Esc']} />
        </SearchField>
        {chats.length > 0 ? (
          <Reached>
          <ListBox
            key={`${typed}\n${found.words}`}
            aria-label={words === '' ? 'All chats' : `Chats with “${words}”`}
            className="pop-lines find-lines"
            autoFocus="first"
            onAction={(key) => { isOpened(String(key), hasTabs && asTab) }}
          >
            {chats.map((chat) => {
              const model = modelOf(chat, models)
              return <Line key={chat.id} chat={chat} model={model?.name ?? chat.model} runs={more[model?.id ?? -1]?.runs} words={found.words.trim()} isOpen={open.has(chat.id)} />
            })}
          </ListBox>
          </Reached>
        ) : (
          <p className="pick-nothing">
            {isSearching ? 'Searching…' : isOld ? null : words === '' ? 'There is no chat yet.' : <>No chat has “<Words>{words}</Words>” in it.</>}
          </p>
        )}
      </Autocomplete>
      <div className="find-foot">
        <span role="status">
          {isSearching ? 'Searching…' : !isOld ? `${count}.` : <><strong>Not searched.</strong> <Words>{no ?? ''}</Words></>}
          {!isOld && inTrash > 0 && (
            <> {inTrash === 1 ? '1 more is' : `${String(inTrash)} more are`} in <TextLink href={trash}>Trash</TextLink>.</>
          )}
        </span>
        <Keys press={['⏎']} /> opens it
        {hasTabs && <><Keys press={['⇧', '⏎']} /><Tick label="Open in a tab" isSelected={asTab} onChange={setAsTab} /></>}
      </div>
    </div>
  )
}

const states = { writes: 'Writing', starts: 'Starting' } as const

function Line({ chat, model, runs, words, isOpen }: { chat: ChatRow; model: string; runs: RunsAt | undefined; words: string; isOpen: boolean }) {
  const { id, place, used_at: at, state, found } = chat
  const doing = chat.work?.asking || chat.has_open_ask ? 'Asks you something' : typeof state === 'object' ? 'Waits for something' : state === 'quiet' ? undefined : states[state]
  const says = [isOpen && 'Open', doing].filter(Boolean).join(', ')
  return (
    <ListBoxItem id={String(id)} textValue={chatName(chat)} className="chat-find-line">
      <Icon {...placeIcon(place, runs)} />
      <div className="find-words">
        <span className="find-name">
          <Title found={words}>{chatName(chat)}</Title>
          {says !== '' && <span className="find-state">{says}</span>}
        </span>
        {found !== null && (
          <span className="find-found">
            <Title found={words} lines={1}>{found}</Title>
          </span>
        )}
      </div>
      <div className="find-when">
        <When at={at} />
        <span>{'brought' in place && 'Outside copy · '}<Words>{model}</Words></span>
      </div>
    </ListBoxItem>
  )
}
