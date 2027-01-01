import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useStore, useWhichData } from '../../store/hooks.tsx'
import type { ChatPage } from '../../wire/ChatPage.ts'
import { answerIn, inParts } from '../../store/in-parts.ts'
import type { Answered } from '../../store/store.ts'
import type { ChatFind } from '../../wire/ChatFind.ts'
import type { ChatList } from '../../wire/ChatList.ts'
import type { ChatRow } from '../../wire/ChatRow.ts'
import { BY_CHATS } from './props.ts'

export const BY_LIST = { parts: [...BY_CHATS.parts, 'projects', 'crew', 'teams'] as const }

// These parts come from one preview or model list. Leaving it cancels
// interest in its reply, without holding up the next list.
export function useNextPart<K extends string | number, T>(
  key: K | undefined, from: number, total: number,
  read: (key: K) => Promise<T>, append: (part: T) => void,
) {
  const [failure, setFailure] = useState<{ key: K; says: string }>()
  const load = useEffectEvent(read)
  const add = useEffectEvent(append)
  useEffect(() => {
    if (key === undefined || from >= total) return
    let current = true
    load(key).then((part) => {
      if (current) add(part)
    }, (why: unknown) => {
      if (current) setFailure({ key, says: why instanceof Error ? why.message : String(why) })
    })
    return () => { current = false }
  }, [key, from, total])
  return failure && failure.key === key ? failure.says : undefined
}

type Part = { window: { chats: { list: ChatFind } } }

export const openChat = (chat: number) => ({ window: { chats: { open: { chat, before: null, if_here: true } } } })
const PAGE = 999
const NONE: readonly number[] = []

/** Search all chats on the server. Ask separately for open tabs and links
    beyond the part in view, so one old tab never pulls in every page. */
export function useChatList(words: string | undefined, needed = NONE) {
  const store = useStore()
  const data = useWhichData()
  const [shown, show] = useState({ words, data, count: PAGE })
  const count = shown.words === words && shown.data === data ? shown.count : PAGE
  if (count !== shown.count) show({ words, data, count })
  const reset = () => { if (count > PAGE) show({ words, data, count: PAGE }) }
  const read = useMemo(() => inParts(
    (part: Part) => store.answered(part) as Answered<ChatList>,
    ({ chats }) => chats,
    ({ used_at, id }: ChatRow): [number, number] => [used_at, id],
    PAGE,
  ), [store])
  const now = useSyncExternalStore(store.subscribe, () => read(
    words ?? '', data,
    (after) => ({ window: { chats: { list: { words: words ?? '', limit: 0, ...(after !== null && { after }) } } } }),
    words === undefined ? 0 : count,
  ))
  const missing = useMemo(() => {
    if ((!now.hasMore && !now.isLoading) || !now.answers.length || !needed.length) return NONE
    const listed = new Set(now.lines.map(({ id }) => id))
    return needed.filter((id) => !listed.has(id))
  }, [now, needed])
  const cache = useRef<Answered<ChatPage | null>[]>([])
  const tabs = useSyncExternalStore(store.subscribe, () => {
    const next = missing.map((id) => store.answered(openChat(id)) as Answered<ChatPage | null>)
    const before = cache.current
    if (before.length === next.length && before.every((one, i) => one === next[i])) return before
    cache.current = next
    return next
  })
  const asked = JSON.stringify([...now.parts, ...missing.map(openChat)])
  useEffect(() => {
    const ends = (JSON.parse(asked) as (Part | ReturnType<typeof openChat>)[]).map((part) => store.watch(part, BY_LIST))
    return () => { for (const end of ends) end() }
  }, [store, asked])
  const page = useMemo(() => {
    const first = now.answers[0]
    if (!first) return undefined
    const rows = new Map(now.lines.map((row) => [row.id, row]))
    return { ...first, chats: Array.from(rows.values()) }
  }, [now])
  const answer = useMemo(() => {
    if (!page || !tabs.length) return page
    const extra = tabs.flatMap((one) => answerIn(one, data)?.chat ?? [])
    return { ...page, chats: [...page.chats, ...extra] }
  }, [page, tabs, data])
  const pending = useMemo(() => page ? missing.filter((_, i) => {
    const one = tabs[i]
    return !one || (!one.isGone && answerIn(one, data) === undefined)
  }) : needed, [missing, tabs, data, page, needed])
  const more = now.hasMore && !now.isLoading && !now.problem ? () => { show({ words, data, count: count + PAGE }) } : undefined
  return { answer, page, pending, more, reset, problem: now.problem ?? tabs.find((one) => one.problem)?.problem }
}
