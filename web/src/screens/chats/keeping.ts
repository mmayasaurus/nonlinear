import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { readPage, saves, type Change, type Page } from './layout.ts'

/** So long a change is watched, in milliseconds. Whatever another window wrote over it comes
    much sooner. */
const WATCHED = 10_000
/** So many of the last changes the page remembers. */
const REMEMBERED = 60

const aWord = () => crypto.randomUUID().slice(0, 8)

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

/** Changes the page that is kept, while other windows change it too.
 *
 *  A preference is written as a whole, so of two windows that write at the same moment the later
 *  one would undo what the other did. So each change has a random word, and the page has the
 *  words of the last ones. If a page comes that doesn't have the word of a change from here,
 *  somebody wrote over it, and it is made once more, on top of what is there now. Whoever only
 *  hears of a page writes nothing. */
export class Keeper {
  readonly #to: Keeping
  #page: Page = readPage(undefined).page
  #mine: { word: string; change: Change; at: number }[] = []
  /** Every word that was here. A page that ends with one of them is no news: a change was
      refused, or a backup came back. */
  readonly #seen = new Set<string>()
  #aside: JsonValue | undefined

  constructor(to: Keeping) {
    this.#to = to
  }

  change(change: Change) {
    const next = change(this.#page)
    // A press on the chat that is used, or a line that is at its end already.
    if (isSame(next, this.#page)) return
    const word = aWord()
    this.#mine.push({ word, change, at: this.#to.now() })
    this.#write(next, [word])
  }

  /** What is kept now. */
  hear(kept: JsonValue | undefined) {
    const { page, isBroken } = readPage(kept)
    if (isBroken && kept !== undefined && JSON.stringify(kept) !== JSON.stringify(this.#aside)) {
      this.#aside = kept
      this.#to.setAside(kept)
    }
    this.#page = page
    const newest = page.last.at(-1)
    const isNews = newest !== undefined && !this.#seen.has(newest)
    for (const word of page.last) this.#seen.add(word)
    this.#mine = this.#mine.filter(({ at }) => this.#to.now() - at < WATCHED)
    if (!isNews) return
    const lost = this.#mine.filter(({ word }) => !page.last.includes(word))
    if (lost.length === 0) return
    this.#write(lost.reduce((now, { change }) => change(now), page), lost.map(({ word }) => word))
  }

  /** At the end stands a new word each time, also when a change is made once more. By that one
      the other windows know that this page is news. */
  #write(page: Page, words: readonly string[]) {
    const all = [...words, aWord()]
    this.#page = { ...page, last: [...page.last, ...all].slice(-REMEMBERED) }
    for (const word of all) this.#seen.add(word)
    this.#to.keep(saves(this.#page))
  }
}

export interface KeptPage {
  /** The preference `chats.page`, as `usePref` gives it, or nothing if there is none. */
  page: JsonValue | undefined
  onKeep: (page: JsonValue) => void
  /** For the preference `chats.page.broken`. */
  onSetAside: (page: JsonValue) => void
}

/** The page that is kept, and what changes it. `change` stays the same. */
export function useKeptPage({ page, onKeep, onSetAside }: KeptPage): { page: Page; change: (change: Change) => void } {
  const keep = useEffectEvent(onKeep)
  const setAside = useEffectEvent(onSetAside)
  const [keeper] = useState(() => ({ is: undefined as Keeper | undefined }))
  useEffect(() => {
    keeper.is ??= new Keeper({ keep: (value) => { keep(value) }, setAside: (value) => { setAside(value) }, now: () => performance.now() })
    keeper.is.hear(page)
  }, [keeper, page])
  const change = useCallback((by: Change) => { keeper.is?.change(by) }, [keeper])
  const read = useMemo(() => readPage(page).page, [page])
  return { page: read, change }
}
