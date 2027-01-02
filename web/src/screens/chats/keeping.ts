import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { readPage, REMEMBERED, saves, type Change, type Page } from '../../parts/panes/layout.ts'

/** So long a change is watched, in milliseconds. Whatever another window wrote over it comes
    much sooner. */
const WATCHED = 10_000

const aWord = () => crypto.randomUUID()

/** Whether the same would be kept, apart from the words of the last changes. */
const isSame = (one: Page, other: Page) => one === other || JSON.stringify(saves({ ...one, last: [] })) === JSON.stringify(saves({ ...other, last: [] }))

interface Keeping {
  /** Keeps the page: `setPref` of the store. */
  keep: (page: JsonValue) => void
  /** Keeps a page that can't be read, beside the new one. */
  setAside: (page: JsonValue) => void
  /** Milliseconds, on a clock that only goes on. */
  now: () => number
}

interface Mine {
  word: string
  change: Change
  /** When this window first heard that this change was saved, or `undefined` while its writing
      still waits. The ten seconds count from then, not while Nonlinear is away. */
  savedAt: number | undefined
  /** The words of all writings that had it. */
  within: Set<string>
}
const isIn = ({ word, within }: Mine, { last }: Page) => last.some((one) => one === word || within.has(one))

/** Changes the page that is kept, while other windows change it too.
 *
 *  A preference is written as a whole, so of two windows that write at the same moment the later
 *  one would undo what the other did. So each change has a random word, and the page has the
 *  words of the last ones. If a page comes that doesn't have the word of a change from here,
 *  somebody wrote over it, and it is made once more, on top of what is there now. Whoever only
 *  hears of a page writes nothing.
 *
 *  The page forgets a word after many changes. So each writing has a word too, the last one of
 *  its page, and a change also counts as there if the page has the word of a writing that had
 *  it. That the change was there once isn't enough: a third window can still write over it. */
export class Keeper {
  #to: Keeping
  #page: Page = readPage(undefined).page
  #mine: Mine[] = []
  /** Every word that was here. A page that ends with one of them is no news: a change was
      refused, or a backup came back. */
  readonly #seen = new Set<string>()
  #aside: JsonValue | undefined

  constructor(to: Keeping) {
    this.#to = to
  }

  /** From now on it saves with these. */
  savesWith(to: Pick<Keeping, 'keep' | 'setAside'>) {
    this.#to = { ...this.#to, ...to }
  }

  change(change: Change) {
    const next = change(this.#page)
    // A press on the chat that is used, or a line that is at its end already.
    if (isSame(next, this.#page)) return
    const word = aWord()
    this.#mine.push({ word, change, savedAt: undefined, within: new Set() })
    this.#write(next, [word])
  }

  /** What is kept now. `isWaiting`: a writing of this window hasn't been saved yet. */
  hear(kept: JsonValue | undefined, isWaiting = false) {
    const { page, isBroken } = readPage(kept)
    if (isBroken && kept !== undefined && JSON.stringify(kept) !== JSON.stringify(this.#aside)) {
      this.#aside = kept
      this.#to.setAside(kept)
    }
    this.#page = page
    const newest = page.last.at(-1)
    const isNews = newest !== undefined && !this.#seen.has(newest)
    for (const word of page.last) this.#seen.add(word)
    const now = this.#to.now()
    if (!isWaiting) {
      for (const one of this.#mine) {
        if (one.savedAt === undefined && isIn(one, page)) one.savedAt = now
      }
    }
    this.#mine = this.#mine.filter((one) => {
      if (one.savedAt !== undefined) return now - one.savedAt < WATCHED
      // Still waiting, or overwritten by news before this window heard of its own save.
      return isWaiting || isNews
    })
    if (newest !== undefined) for (const one of this.#mine) if (isIn(one, page)) one.within.add(newest)
    if (!isNews) return
    const lost = this.#mine.filter((one) => !isIn(one, page))
    if (lost.length === 0) return
    for (const one of lost) one.savedAt = undefined
    this.#write(lost.reduce((now, { change }) => change(now), page), lost.map(({ word }) => word))
  }

  /** At the end stands a new word each time, also when a change is made once more. By that one
      the other windows know that this page is news. */
  #write(page: Page, words: readonly string[]) {
    const writing = aWord()
    const all = [...words, writing]
    for (const one of this.#mine) if (words.includes(one.word) || isIn(one, page)) one.within.add(writing)
    this.#page = { ...page, last: [...page.last, ...all].slice(-REMEMBERED) }
    for (const word of all) this.#seen.add(word)
    this.#to.keep(saves(this.#page))
  }
}

export interface KeptPage {
  /** The preference `chats.page`, as `usePref` gives it, or nothing if there is none. */
  page: JsonValue | undefined
  /** Whether a writing of this window is still waiting to be saved. While it is, the ten
      seconds don't count. */
  isWaiting?: boolean | undefined
  onKeep: (page: JsonValue) => void
  /** For the preference `chats.page.broken`. */
  onSetAside: (page: JsonValue) => void
}

/** The page that is kept, and what changes it. `change` stays the same. */
export function useKeptPage({ page, isWaiting = false, onKeep, onSetAside }: KeptPage): { page: Page; change: (change: Change) => void } {
  const latest = useRef({ page, isWaiting })
  const heard = useRef<{ done: boolean; page: JsonValue | undefined; isWaiting: boolean }>({ done: false, page: undefined, isWaiting: false })
  // It is there from the first moment, and knows how to save before anybody can press anything.
  const [keeper] = useState(() => new Keeper({ keep: () => undefined, setAside: () => undefined, now: () => performance.now() }))
  useLayoutEffect(() => {
    latest.current = { page, isWaiting }
    keeper.savesWith({ keep: onKeep, setAside: onSetAside })
  })
  const hear = useCallback((kept: JsonValue | undefined, waiting: boolean) => {
    if (heard.current.done && Object.is(heard.current.page, kept) && heard.current.isWaiting === waiting) return
    heard.current = { done: true, page: kept, isWaiting: waiting }
    keeper.hear(kept, waiting)
  }, [keeper])
  useEffect(() => {
    hear(page, isWaiting)
  }, [hear, page, isWaiting])
  const change = useCallback((by: Change) => {
    hear(latest.current.page, latest.current.isWaiting)
    keeper.change(by)
  }, [hear, keeper])
  const read = useMemo(() => readPage(page).page, [page])
  return { page: read, change }
}
