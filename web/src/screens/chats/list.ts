import { useEffect, useEffectEvent, useMemo, useState, useSyncExternalStore } from 'react'
import { useStore, useWhichData } from '../../store/hooks.tsx'
import { inParts } from '../../store/in-parts.ts'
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

/** A picker searches the whole list. Keep following its last row until
    every matching chat has arrived, including older imported copies. */
export function useChatList(words: string | undefined) {
  const store = useStore()
  const data = useWhichData()
  const read = useMemo(() => inParts(
    (part: Part) => store.answered(part) as Answered<ChatList>,
    ({ chats }) => chats,
    ({ id }: ChatRow) => id,
    999,
  ), [store])
  const now = useSyncExternalStore(store.subscribe, () => read(
    words ?? '', data,
    (after) => ({ window: { chats: { list: { words: words ?? '', limit: 0, ...(after !== null && { after }) } } } }),
    words === undefined ? 0 : Number.MAX_SAFE_INTEGER,
  ))
  const asked = JSON.stringify(now.parts)
  useEffect(() => {
    const ends = (JSON.parse(asked) as Part[]).map((part) => store.watch(part, BY_LIST))
    return () => { for (const end of ends) end() }
  }, [store, asked])
  const answer = useMemo(() => {
    const first = now.answers[0]
    if (!first) return undefined
    const rows = new Map(now.lines.map((row) => [row.id, row]))
    return { ...first, chats: Array.from(rows.values()) }
  }, [now])
  return { answer, problem: now.problem }
}
