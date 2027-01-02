import { useState } from 'react'
import { useAnswer, useLast, useStore, useWhichData } from '../../store/hooks.tsx'
import type { PageAction } from '../../wire/PageAction.ts'
import type { PageReading } from '../../wire/PageReading.ts'
import type { PageView } from '../../wire/PageView.ts'
import type { PageChange, PageLeftOut, SinceRead } from './made-of.ts'

const ask = (page: number, read: PageReading | null) => ({ window: { page_since: { page, read } } }) as const

interface Visit {
  /** For which page, in which data. */
  of: string
  /** What they had read when they came. Their marks go by this until something new comes. */
  read: PageReading
  /** What stood in front of them since, and when that was last. */
  seen: readonly string[]
  seenAt: number
}

/** What others changed in a page since the owner had it in front of them. The marks stay while
    somebody reads, and with the next change only what is new is marked. */
export function usePageSince(page: number, view: PageView | undefined, onChange: (action: PageAction) => Promise<void>): { changed: PageChange | null; left_out: PageLeftOut | null; since: SinceRead } {
  const store = useStore()
  const of = `${String(page)} ${String(useWhichData())}`
  const [kept, keep] = useState<Visit>()
  const visit = kept?.of === of ? kept : undefined
  const { answer } = useAnswer(ask(page, visit?.read ?? null), { parts: ['pages'] })
  const now = useLast(answer, of)
  const [last, setLast] = useState(now)
  const places = now?.places ?? []
  const seen = visit?.seen ?? []
  const isNews = (place: typeof places[number]) => !place.took_out && !seen.includes(place.key)
  /** The same visit, with all of that version read. What was taken out waits for an answer. */
  const after = (was: Visit, { version, places }: NonNullable<typeof now>, at: number, also: readonly string[] = []): Visit => ({
    ...was, seen: [],
    read: places.some((place) => place.took_out && !was.seen.includes(place.key))
      ? { ...was.read, seen: [...was.read.seen, ...was.seen, ...also] }
      : { version, at, seen: [] },
  })
  if (now?.read && !visit) keep({ of, read: now.read, seen: [], seenAt: 0 })
  if (now !== last) {
    setLast(now)
    // All that was marked has been read, and something new came: only that is marked from here on. What
    // the owner writes in a marked place makes it another one, but nothing new of somebody else.
    const newest = Math.max(...(last?.places ?? []).map(({ at }) => at))
    if (visit && last && seen.length > 0 && !last.places.some(isNews) && places.some((place) => isNews(place) && place.at > newest)) keep(after(visit, last, visit.seenAt))
  }
  const saw = (keys: readonly string[]) => {
    if (!now) return
    const at = Date.now()
    keep((was) => (was?.of === of ? { ...was, seen: [...new Set([...was.seen, ...keys])], seenAt: at } : was))
    store.call({ window: { saw_page: { page, version: now.version, places: [...keys] } } })
      // What the next visit begins with.
      .then(() => store.askAgain(ask(page, null)))
      .catch(() => { /* It stays unread, and is marked again the next time. */ })
  }
  const isCurrent = view !== undefined && view.version === now?.version
  /** Nobody decides on what they haven't seen. */
  const notYet = () => Promise.reject(new Error('The page is still loading the latest changes. Try again in a moment.'))
  const change = (keys: readonly string[]) => {
    if (!isCurrent) return notYet()
    if (!now.read) return Promise.resolve()
    return onChange({ take_back_since: { since: now.read.version, places: [...keys], from: now.sha } })
  }
  const marked = places.filter((place) => !place.took_out)
  const out = places.filter((place) => place.took_out && !seen.includes(place.key))
  const free = marked.filter((place) => !place.overwritten)
  const keysOf = (some: typeof places) => some.map(({ key }) => key)
  const newest = (some: typeof places) => some.toSorted((a, b) => b.at - a.at)
  const [first] = newest(marked)
  const [gone] = newest(out)
  // The page and its places are two answers. Until both are there, `stillThere` leaves out what moved.
  const version = now?.version ?? view?.version ?? 0
  return {
    changed: first ? {
      by: first.by[0] ?? '', at: first.at, version,
      people: [...new Set(newest(marked).flatMap(({ by }) => by))],
      ...(now?.read && { readAt: now.read.at }),
      places: marked.flatMap(({ key, by, overwritten, marks }) => marks.map((mark) => ({ ...mark, key, by, overwritten }))),
      isRead: !marked.some(isNews),
    } : null,
    left_out: gone ? {
      by: gone.by[0] ?? '', at: gone.at, version,
      pieces: out.flatMap(({ marks }) => marks.map(({ line, was }) => ({ line, text: was ?? '' }))),
    } : null,
    since: {
      isCurrent,
      onSaw: (keys) => {
        if (!isCurrent) return
        const news = keys.filter((key) => !seen.includes(key))
        // The page itself counts once for each version, and only if that says something new.
        if (news.length > 0 || (keys.length === 0 && places.length === 0 && now.read?.version !== now.version)) saw(news)
      },
      onRead: () => {
        if (!isCurrent) return
        saw(keysOf(marked))
        const at = Date.now()
        keep((was) => (was?.of === of ? after(was, now, at, keysOf(marked)) : was))
      },
      onTakeBack: async () => {
        await change(keysOf(free))
        return marked.flatMap(({ overwritten, marks }) => (overwritten ? marks : [])).length
      },
      noUndo: marked.length > 0 && free.length === 0 ? 'You’ve edited the same text since then. Undo would remove your edits too.' : undefined,
      onPutBack: () => change(keysOf(out)),
      onLeaveOut: async () => {
        if (!isCurrent) return notYet()
        await store.call({ window: { saw_page: { page, version: now.version, places: keysOf(out) } } })
        keep((was) => (was?.of === of ? { ...was, seen: [...was.seen, ...keysOf(out)] } : was))
        store.askAgain(ask(page, null)).catch(() => { /* The next visit asks anyway. */ })
      },
    },
  }
}
