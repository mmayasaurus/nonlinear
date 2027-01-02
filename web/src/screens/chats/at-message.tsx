import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Actions } from '../../parts/actions/actions.tsx'
import { MenuItem, MenuRule } from '../../parts/actions/offer.tsx'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { Sending } from '../../parts/drafts.ts'
import type { ChatFrom } from '../../wire/ChatFrom.ts'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import type { TurnFile } from '../../wire/TurnFile.ts'
import { copyLater } from '../copying.ts'
import { useAskOpinions } from '../opinions/asking.ts'
import { addressOf } from '../shell/screen.ts'

export const messageHref = (chat: number, said: number) => `${addressOf('/chats')}?chat=${String(chat)}&said=${String(said)}`

/** What can be done with a message. It stays the same object, so a long chat isn't drawn again. */
export interface MessageActs {
  copy: (one: ChatSaid) => void
  quote: (one: ChatSaid) => void
  branch: (one: ChatSaid) => void
  chapter: (one: ChatSaid) => void
  noChapter: (one: ChatSaid) => void
  issue: (one: ChatSaid) => void
  page: (one: ChatSaid) => void
  /** The next files that a reply changed, after the first `from`. */
  files: (one: ChatSaid, from: number) => Promise<TurnFile[]>
}

export function useStableActs(now: MessageActs): MessageActs {
  const latest = useRef(now)
  useLayoutEffect(() => { latest.current = now })
  return useMemo(() => ({
    copy: (one) => { latest.current.copy(one) },
    quote: (one) => { latest.current.quote(one) },
    branch: (one) => { latest.current.branch(one) },
    chapter: (one) => { latest.current.chapter(one) },
    noChapter: (one) => { latest.current.noChapter(one) },
    issue: (one) => { latest.current.issue(one) },
    page: (one) => { latest.current.page(one) },
    files: (one, from) => latest.current.files(one, from),
  }), [])
}

interface AtMessageProps {
  one: ChatSaid
  chat: number
  project?: number | undefined
  acts: MessageActs
  /** Why no new chat can begin here, whichever message it is. */
  noBranch: string | undefined
  noQuote: string | undefined
  chapter: string | undefined
  off: string | undefined
}

/** Beside a message: copy it, go on from it in another chat, and the rest. A right-click on the
    message opens the same list. */
export function AtMessage({ one, chat, project, acts, noBranch, noQuote, chapter, off }: AtMessageProps) {
  const own = one.by === 'owner'
  const ask = useAskOpinions()
  const whose = own ? 'your message' : 'this reply'
  const why = off ?? noBranch ?? (one.state === 'waits' ? 'This message hasn’t been sent yet' : undefined)
  const empty = one.words === '' ? 'This message has no text' : undefined
  const quotes = useRef(false)
  const onClosed = () => {
    if (quotes.current) acts.quote(one)
    quotes.current = false
  }
  return (
    <span className="said-acts">
      <span className="said-near">
        {!empty && <IconButton icon="docs" label={own ? 'Copy your message' : 'Copy reply'} size={26} onPress={() => { acts.copy(one) }} />}
        <IconButton icon="pr" label={`New chat from ${whose}`} size={26} off={why} onPress={() => { acts.branch(one) }} />
      </span>
      <Actions name={whose} label={`More about ${whose}`} menuName="This message" excludeFromTabOrder={false} onClosed={onClosed}>
        <MenuItem icon="pr" off={why} onAction={() => { acts.branch(one) }}>New chat from here</MenuItem>
        <MenuRule />
        <MenuItem icon="docs" off={empty} onAction={() => { acts.copy(one) }}>Copy</MenuItem>
        <MenuItem icon="comment" off={empty ?? noQuote} onAction={() => { quotes.current = true }}>Quote</MenuItem>
        <MenuItem icon="link" onAction={() => { copyLater('the link', Promise.resolve(messageHref(chat, one.id))) }}>Copy link</MenuItem>
        <MenuRule />
        <MenuItem icon="flag" note={chapter === undefined ? 'Give this message a chapter name' : undefined} off={off} onAction={() => { acts.chapter(one) }}>
          {chapter === undefined ? 'Mark as chapter…' : 'Rename chapter…'}
        </MenuItem>
        {chapter !== undefined && <MenuItem icon="close" off={off} onAction={() => { acts.noChapter(one) }}>Remove chapter</MenuItem>}
        <MenuRule />
        <MenuItem icon="todo" off={empty ?? off} onAction={() => { acts.issue(one) }}>Create issue…</MenuItem>
        <MenuItem icon="docs" off={empty ?? off} onAction={() => { acts.page(one) }}>Create page</MenuItem>
        {ask && <MenuItem icon="comment" off={empty ?? off} onAction={() => { ask({ idea: one.words, project, source: { chat: { chat, said: one.id } } }) }}>Ask for opinions…</MenuItem>}
      </Actions>
    </span>
  )
}

/** Under what was copied: where this chat began. */
export function BeganAt({ from }: { from: ChatFrom }) {
  const time = from.at !== null && <>, <When at={from.at} form="time" /></>
  return (
    <li className="chat-day chat-from">
      {from.name === null
        ? <span>From a chat in Trash or permanently deleted{time}</span>
        : <Button look="text" size="small" icon="undo" href={messageHref(from.chat, from.said)}>
          <span>From “<Words>{from.name === '' ? `Chat ${String(from.chat)}` : from.name}</Words>”{time}</span>
        </Button>}
    </li>
  )
}

/** In the chat that was there first: what went on from this message. */
export function WentOn({ chats }: { chats: readonly ChatFrom[] }) {
  return (
    <li className="chat-went">
      <LongList label="Chats continued from here" rows={chats} keyOf={({ chat }) => chat} first={3}>
        {(shown) => shown.map(({ chat, name }) => (
          <div key={chat} data-key={chat}>
            <Button look="text" size="small" icon="pr" href={`${addressOf('/chats')}?chat=${String(chat)}`}>
              <span>Continued in “<Words>{name === null || name === '' ? `Chat ${String(chat)}` : name}</Words>”</span>
            </Button>
          </div>
        ))}
      </LongList>
    </li>
  )
}

export const chapterDraft = (said: number) => `chapter ${String(said)}`

/** The name that somebody began to change. Another window can give another one meanwhile: then the
    first try is refused, and only once its name was seen does the next one take its place. */
export function useFirstName(now: string, kept: string | undefined, isRefused: boolean) {
  const [first, setFirst] = useState(kept ?? now)
  const other = isRefused && now !== first ? now : undefined
  return { was: other ?? first, other, seen: () => { if (other !== undefined) setFirst(other) } }
}

interface ChapterNameProps {
  said: number
  /** What the chapter is called now, and nothing if there is none. */
  now: string
  writing: Drafting
  saving: Sending | undefined
  off: string | undefined
  onSave: (was: string, name: string, then: () => void) => void
  onClose: () => void
  returnTo: () => HTMLElement | null | undefined
}

/** The name of a chapter. What was typed stays a draft until the server has it. */
export function ChapterName({ said, now, writing, saving, off, onSave, onClose, returnTo }: ChapterNameProps) {
  const draft = chapterDraft(said)
  const [isSent, setSent] = useState(false)
  const refused = isSent ? saving?.refused : undefined
  const { was, other, seen } = useFirstName(now, writing.drafts[draft]?.from, refused !== undefined)
  const name = textOf(writing, draft, was)
  const empty = name.trim() === '' ? 'Write a name first' : undefined
  const save = () => {
    if (empty !== undefined || off !== undefined || saving?.isSaving) return
    setSent(true)
    seen()
    onSave(was, name.trim(), () => { writing.putAway(draft, name); onClose() })
  }
  return (
    <Dialog
      isOpen
      title={was === '' ? 'Mark as chapter' : 'Rename chapter'}
      sub="Name this part of the conversation. To return here, choose Chapters from the chat’s menu."
      onClose={onClose}
      returnTo={returnTo}
      actions={<Button look="primary" off={off ?? empty} isPending={saving?.isSaving ?? false} onPress={save}>Save</Button>}
    >
      <Field
        label="Name"
        autoFocus
        value={name}
        onChange={(text) => { seen(); setSent(false); writing.write(draft, text, was) }}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); save() } }}
      />
      <Refused what="Not saved." isKept>{refused}</Refused>
      {other !== undefined && <p>{other === '' ? 'This chapter was removed. Save again to add it with your name.' : <>This chapter is now called “<Words>{other}</Words>”. Save again to use your name instead.</>}</p>}
    </Dialog>
  )
}
