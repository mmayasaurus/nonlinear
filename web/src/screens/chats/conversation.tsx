import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isKeyFor } from '../../keys.ts'
import { Button } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { Found } from '../../parts/found.tsx'
import { isShown } from '../../parts/stays-shown.ts'
import { useSettled } from '../find/look.ts'
import { MatchSteps, ViewSearch } from '../issues/view-search.tsx'
import '../issues/issues.css'
import { WRITING } from '../shortcuts/use-shortcuts.ts'
import { useFollowing } from './following.ts'
import { Goes } from './keeps-focus.tsx'
import type { ChatProps } from './props.ts'
import { DayLine, Transcript } from './transcript.tsx'
import { isBusy } from './words.ts'
import './conversation.css'

// Put-away chats keep their layout so that they can come back where they were.
const visible = (one: Element) => isShown(one) && getComputedStyle(one).visibility === 'visible'

/** Where the words stand in a message. Nothing if they are folded away or in pieces of different looks. */
function placeOf(message: HTMLElement, words: string): DOMRect | undefined {
  const texts = document.createTreeWalker(message, NodeFilter.SHOW_TEXT)
  for (let one = texts.nextNode(); one; one = texts.nextNode()) {
    const from = one.nodeValue?.toLowerCase().indexOf(words) ?? -1
    if (!(one instanceof Text) || from < 0 || one.parentElement?.closest('.unseen')) continue
    const range = document.createRange()
    range.setStart(one, Math.min(from, one.length))
    range.setEnd(one, Math.min(from + words.length, one.length))
    const place = range.getBoundingClientRect()
    if (place.height > 0) return place
  }
  return undefined
}

/** Shared by the page, a separate window and the project panel. */
export function useChatTools({ page, does, off, saving, sendOff }: Pick<ChatProps, 'page' | 'does' | 'off' | 'saving' | 'sendOff'>,
  open: (what: 'goes_on' | 'tune') => void) {
  const { chat, said } = page
  const last = said.at(-1)
  const { box, away, toEnd, reveal } = useFollowing(said[0]?.id, last?.id, said.findLast(({ by }) => by === 'owner')?.id)
  const field = () => box.current?.parentElement?.querySelector<HTMLTextAreaElement>('.chat-write textarea')
  const [typed, type] = useState<string | null>(null)
  const [at, choose] = useState(0)
  const opener = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLElement>(null)
  const term = typed?.trim() ?? ''
  const settled = useSettled(term)
  const query = term === settled ? term.toLowerCase() : ''
  // Like Rooms, count matching messages. Search the saved words, including folded text.
  const matches = useMemo(() => query ? said.flatMap((one) => {
    const where = one.words.toLowerCase().indexOf(query)
    return where < 0 ? [] : [{ id: one.id, around: one.words.slice(Math.max(0, where - 36), where + Math.min(query.length, 100) + 36) }]
  }) : [], [said, query])
  const count = matches.length
  const index = count ? at % count : 0
  const hit = matches[index]
  const move = (delta: number) => { if (count) choose((index + count + delta) % count) }
  const jump = useEffectEvent(() => {
    const one = box.current?.querySelector<HTMLElement>('[data-match]')
    if (one) reveal(one, placeOf(one, query))
  })
  const hitId = hit?.id
  useLayoutEffect(() => { if (hitId !== undefined) jump() }, [hitId, query])
  const find = () => {
    if (typed === null) {
      back.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
      type('')
    }
    requestAnimationFrame(() => box.current?.parentElement?.querySelector<HTMLInputElement>('.chat-find input')?.select())
  }
  const close = () => {
    type(null)
    requestAnimationFrame(() => (back.current?.isConnected && visible(back.current) ? back.current : field())?.focus())
  }
  const busy = isBusy(chat)
  const stopped = useRef<EventTarget | null>(null)
  useEffect(() => { if (busy) stopped.current = null }, [busy, saving?.stop?.refused])
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (!busy && event.key !== 'Escape') stopped.current = null
    if (!event.metaKey && event.key !== 'Escape' && event.key !== 'End') return
    if (event.defaultPrevented || isComposing(event) || !(event.target instanceof Element)) return
    if (document.querySelector('.veil, .pop, .picture-editor') ?? event.target.closest('[role=dialog], [role=menu], [role=alertdialog]')) return
    const area = box.current?.parentElement
    if (!area || !visible(area)) return
    if (!area.contains(event.target)) {
      if (area.matches('.lead-talk') || event.target.closest('.chat, .lead-talk') !== null || !event.target.matches('main, body, .chats-head *')) return
      const current = document.querySelector('.chat[data-now]')
      const active = current && visible(current) ? current : Array.from(document.querySelectorAll('.chat')).find(visible)
      if (!active?.contains(area)) return
    }
    if (isKeyFor('chat-find', event)) find()
    else if (isKeyFor('back', event)) {
      if (event.target.closest('.chat-naming') ?? document.querySelector('.off-why')) return
      if (typed !== null) close()
      else if (busy && !off && !sendOff) {
        if (!stopped.current && !saving?.stop?.isSaving) {
          stopped.current = event.target
          does.onStop()
        }
      } else if (stopped.current === event.target) {
        // A second Esc just after the answer stops mustn't close the project panel too.
        stopped.current = null
      } else return
    } else if (isKeyFor('chat-end', event)) {
      if (!area.contains(event.target) && !event.target.matches('main, body')) return
      if (event.target.closest(`${WRITING}, [role=tab], [role=slider], input[type=range]`)) return
      toEnd()
    } else if (!off && !sendOff && isKeyFor('chat-model', event)) open('goes_on')
    else if (!off && !sendOff && isKeyFor('chat-effort', event)) {
      open('tune')
      requestAnimationFrame(() => {
        const sheet = document.querySelector('.tune')
        const effort = sheet?.querySelector<HTMLElement>(':is(input, button)[aria-label*="effort" i], [aria-label*="effort" i] button[aria-checked=true]')
        const target = effort ?? sheet?.querySelector<HTMLElement>('[aria-label*="effort" i] button') ?? sheet?.querySelector<HTMLElement>('.tune-top button')
        target?.focus()
      })
    } else if (!area.closest('.chats') && does.onChatsKey && ((!off && isKeyFor('new-chat', event)) || isKeyFor('next-chat', event))) {
      does.onChatsKey(isKeyFor('new-chat', event) ? 'new' : 'next')
    } else return
    event.preventDefault()
    event.stopPropagation()
  })
  useEffect(() => {
    const hear = (event: KeyboardEvent) => { key(event) }
    document.addEventListener('keydown', hear, true)
    return () => { document.removeEventListener('keydown', hear, true) }
  }, [])

  const newer = away === undefined ? 0 : said.filter(({ id }) => id > away).length
  return {
    box,
    menu: <Transcript {...{ page, does, off, find }} />,
    search: typed !== null && (
      <div className="chat-find">
        <ViewSearch local label="Find in this chat" opener={opener} typed={typed} onClose={close}
          onType={(value) => { type(value); choose(0) }} onFirst={() => { move(1) }} onPrevious={() => { move(-1) }}>
          {term && <>
            <span role="status">{!query ? 'Searching…' : count ? `${String(index + 1)} of ${String(count)}` : 'No matches'}</span>
            <MatchSteps count={count} move={move} />
          </>}
        </ViewSearch>
        {page.more && <p>Earlier messages aren’t loaded. Choose “Show what was said before” above the first message.</p>}
        {hit && <p className="chat-match"><Found words={query.slice(0, 100)}>{hit.around}</Found></p>}
      </div>
    ),
    end: away !== undefined && (
      <Goes returnTo={field}>
        <div className="chat-end"><Button again size="small" onPress={toEnd}>To the end{newer > 0 && ` · ${String(newer)} new`}</Button></div>
      </Goes>
    ),
    day: (i: number, at: number) => <DayLine key={`day ${String(said[i]?.id ?? i)}`} at={at} before={said[i - 1]?.at} />,
    message: (id: number) => ({
      found: hit?.id === id,
      ended: id === last?.id && last.by === 'model' && last.state !== 'coming' ? chat.used_at : undefined,
    }),
  }
}
