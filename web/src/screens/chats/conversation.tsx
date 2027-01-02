import { usePaneActive } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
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
import { readAround } from './around.ts'
import { Foot } from './around-field.tsx'
import { Goes } from './keeps-focus.tsx'
import type { ChatProps } from './props.ts'
import { DayLine, questionText, Transcript } from './transcript.tsx'
import { ChatPermission } from '../preferences/permissions.tsx'
import { canLoadEarlier, isBusy } from './words.ts'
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
export function useChatTools({ page, found, does, off, saving, sendOff, around, projectName }: Pick<ChatProps, 'page' | 'found' | 'does' | 'off' | 'saving' | 'sendOff' | 'around' | 'projectName'>,
  open: (what: 'goes_on' | 'tune') => void, free = false) {
  const { chat, said } = page
  const review = () => { does.onWork?.(null) }
  // Steps follow the reply they belong to, even while it is still arriving.
  const last = said.findLast(({ by }) => by !== 'note')
  // A saved reply has a start time but no end time. Only time a turn we saw
  // arrive and finish without losing the connection or queuing another message.
  const previous = useRef(last?.id)
  const timing = useRef<number>(undefined)
  const [ends, setEnds] = useState<ReadonlyMap<number, { ended: number; free: boolean }>>(() => new Map())
  useLayoutEffect(() => {
    const arrived = previous.current !== last?.id
    previous.current = last?.id
    if (off !== undefined || last?.by !== 'model' || said.some((one) => one.state === 'waits')) {
      timing.current = undefined
    } else if (last.state === 'coming') {
      if (arrived) timing.current = last.id
    } else if (timing.current === last.id) {
      timing.current = undefined
      const end = Date.now()
      if (end >= last.at) queueMicrotask(() => { setEnds((before) => new Map(before).set(last.id, { ended: end, free })) })
    }
  }, [last, off, said, free])

  const { box, away, toEnd, reveal } = useFollowing(said[0]?.id, said.at(-1)?.id, said.findLast(({ by }) => by === 'owner')?.id)
  const field = () => box.current?.parentElement?.querySelector<HTMLTextAreaElement>('.chat-write textarea')
  const search = found && found.words !== '' ? found.words : null
  const [typed, type] = useState<string | null>(search)
  const [at, choose] = useState(0)
  // A workspace hit identifies a message even if it matched by meaning alone.
  const [arrival, setArrival] = useState(found)
  const [target, setTarget] = useState(found?.id)
  if (arrival !== found) {
    setArrival(found)
    if (found) {
      // A link to a message alone has nothing to look for.
      type(search)
      setTarget(found.id)
      choose(0)
    }
  }
  const first = said[0]?.id
  const earlier = target !== undefined && canLoadEarlier(page, target, saving?.older?.refused)
  const older = useEffectEvent(does.onOlder)
  useEffect(() => {
    if (earlier && !saving?.older?.isSaving) older()
  }, [earlier, first, saving?.older?.isSaving])
  // Nobody is left at the end of a chat without a word. The server knows where the message is now.
  const gone = target !== undefined && !earlier && !said.some((one) => one.id === target) ? target : undefined
  const missing = useEffectEvent((id: number) => { does.onMissing?.(id) })
  useEffect(() => { if (gone !== undefined) missing(gone) }, [gone, found])
  const opener = useRef<HTMLButtonElement>(null)
  const back = useRef<HTMLElement>(null)
  const term = typed?.trim() ?? ''
  const settled = useSettled(term)
  const query = term === settled ? term.toLowerCase() : ''
  // Like Rooms, count matching messages. Search the saved words, including folded text.
  const matches = useMemo(() => query ? said.flatMap((one) => {
    const inCard = !!one.ask && !one.words.toLowerCase().includes(query)
    const words = inCard ? questionText(one) : one.words
    const where = words.toLowerCase().indexOf(query)
    return where < 0 ? [] : [{ id: one.id, card: inCard ? one.ask?.id : undefined, around: words.slice(Math.max(0, where - 36), where + Math.min(query.length, 100) + 36) }]
  }) : [], [said, query])
  const count = matches.length
  const index = target !== undefined ? matches.findIndex(({ id }) => id === target) : count ? at % count : 0
  const hit = matches[index]
  const move = (delta: number) => {
    if (!count) return
    setTarget(undefined)
    choose(index < 0 ? (delta < 0 ? count - 1 : 0) : (index + count + delta) % count)
  }
  const jump = useEffectEvent(() => {
    const card = hit?.card === undefined ? null : box.current?.querySelector<HTMLElement>(`[data-chat-question="${String(hit.card)}"]`)
    const one = card ?? box.current?.querySelector<HTMLElement>('[data-match]')
    if (one) reveal(one, placeOf(one, query))
  })
  const hitId = earlier || gone !== undefined ? undefined : target ?? hit?.id
  useLayoutEffect(() => { if (hitId !== undefined) jump() }, [hitId, query])
  const find = () => {
    if (typed === null) {
      back.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null
      type('')
    }
    requestAnimationFrame(() => box.current?.parentElement?.querySelector<HTMLInputElement>('.chat-find input')?.select())
  }
  const close = () => {
    setTarget(undefined)
    type(null)
    requestAnimationFrame(() => (back.current?.isConnected && visible(back.current) ? back.current : field())?.focus())
  }
  const busy = isBusy(chat)
  const stopped = useRef(false)
  useLayoutEffect(() => { stopped.current = false }, [busy, saving?.stop?.refused])
  const paneActive = usePaneActive()
  const key = useEffectEvent((event: KeyboardEvent) => {
    if (!paneActive) return
    if (!event.metaKey && event.key !== 'Escape' && event.key !== 'End') return
    if (event.defaultPrevented || isComposing(event) || !(event.target instanceof Element)) return
    if (document.querySelector('.veil, .pop, .picture-editor') ?? event.target.closest('[role=dialog], [role=menu], [role=alertdialog]')) return
    const area = box.current?.parentElement
    if (!area || !visible(area)) return
    if (!area.contains(event.target)) {
      if (area.matches('.lead-talk') || event.target.closest('.chat, .lead-talk') !== null || !event.target.matches('main, body, .chats-head *')) return
      const scope = area.closest('main') ?? document
      const current = scope.querySelector('.chat[data-now]')
      const active = current && visible(current) ? current : Array.from(scope.querySelectorAll('.chat')).find(visible)
      if (!active?.contains(area)) return
    }
    if (isKeyFor('chat-find', event)) find()
    else if (isKeyFor('back', event)) {
      if (event.target.closest('.chat-naming') ?? document.querySelector('.off-why')) return
      if (typed !== null) close()
      else if (busy && !off && !sendOff) {
        if (!stopped.current && !saving?.stop?.isSaving) {
          stopped.current = true
          does.onStop()
        }
      } else return
    } else if (isKeyFor('chat-end', event)) {
      if (!area.contains(event.target) && !event.target.matches('main, body')) return
      if (event.target.closest(`${WRITING}, [role=tab], [role=slider], input[type=range]`)) return
      toEnd()
    } else if (!('brought' in chat.place) && !off && !sendOff && isKeyFor('chat-model', event)) open('goes_on')
    else if (!('brought' in chat.place) && !off && !sendOff && isKeyFor('chat-effort', event)) {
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
    reveal,
    last,
    review,
    workQuestion: (
      <div role="status">
        {chat.work && does.onPermissions && <ChatPermission row={chat} open={does.onPermissions} notice={field} />}
        {chat.work?.asking && (
          <Goes returnTo={field}>
            <div className="chat-ask">
              <Icon name="folder" size={16} />
              <strong>May I?</strong>
              <span>Waiting for your answer on this Mac.</span>
              <Button size="snug" onPress={review} off={off} isPending={saving?.work_pane?.isSaving ?? false}>Review request…</Button>
            </div>
          </Goes>
        )}
      </div>
    ),
    foot: (context: ReactNode) => (
      <Goes key={chat.work ? 'work' : 'talk'} returnTo={field}>
        <Foot below={(around?.set ?? readAround(null)).below} work={chat.work} projectName={projectName} onReview={review}
          permission={does.onPermissions && <ChatPermission row={chat} open={does.onPermissions} />} context={context} />
      </Goes>
    ),
    menu: <Transcript {...{ page, does, off, find }} />,
    search: typed !== null && (
      <div className="chat-find">
        <ViewSearch local label="Find in this chat" opener={opener} typed={typed} onClose={close}
          onType={(value) => { setTarget(undefined); type(value); choose(0) }} onFirst={() => { move(1) }} onPrevious={() => { move(-1) }}>
          <span role="status">{!term ? '' : !query || earlier ? 'Searching…' : index < 0 && count ? `${String(count)} matches` : count ? `${String(index + 1)} of ${String(count)}` : 'No matches'}</span>
          {term && <MatchSteps count={count} move={move} />}
        </ViewSearch>
        {page.more && <p>Earlier messages aren’t loaded. Choose “Show what was said before” above the first message.</p>}
        {hit && <p>{'brought' in chat.place && 'Outside copy · '}<Found words={query.slice(0, 100)}>{hit.around}</Found></p>}
      </div>
    ),
    end: away !== undefined && (
      <Goes returnTo={field}>
        <div className="chat-end"><Button again size="small" onPress={toEnd}>To the end{newer > 0 && ` · ${String(newer)} new`}</Button></div>
      </Goes>
    ),
    day: (i: number, at: number) => <DayLine key={`day ${String(said[i]?.id ?? i)}`} at={at} before={said[i - 1]?.at} />,
    message: (id: number) => ({
      found: hitId === id,
      onMoreFiles: does.onMoreFiles,
      ...ends.get(id),
    }),
  }
}
