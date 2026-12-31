import { useEffect, useState, useSyncExternalStore } from 'react'
import { Lost, Refused } from '../../store/carrier.ts'
import { useStanding, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { CodeDraft } from '../../wire/CodeDraft.ts'

// The revision the editor actually opened. A later refresh of the list
// must never authorize a write over that other window’s unseen changes.
interface OpenDraft {
  key: string
  seen: string | null
}

interface Pending {
  open: OpenDraft
  draft: CodeDraft | null
  since: number
  busy: boolean
  // A lost reply can mean the server already holds this revision. Retry
  // that exact write before replacing it with what came in afterwards.
  sent?: { draft: CodeDraft | null; seen: string | null }
  timer?: ReturnType<typeof setTimeout>
  beside: ReturnType<Store['keepsBeside']>
  problem?: string
}

export const message = (why: unknown) => why instanceof Error ? why.message : String(why)

// One queue per window. It outlives the Code tab, so a failed write is
// still there to copy when somebody comes back. Never join two drafts as
// prose: the file, starting point and line endings belong to each one.
const queues = new WeakMap<Store, Set<Drafts>>()

export class Drafts {
  readonly #store: Store
  readonly #data: number
  readonly #id: string
  readonly #pending = new Map<string, Pending>()
  readonly #listeners = new Set<() => void>()
  #shown: readonly CodeDraft[] = []
  #loading: Set<string> | undefined
  #problem: string | undefined

  constructor(store: Store, id: string) {
    this.#store = store
    this.#data = store.whichData()
    this.#id = id
  }

  static forIssue(store: Store, id: string) {
    const known = queues.get(store) ?? new Set<Drafts>()
    const same = [...known].find((one) => one.#data === store.whichData() && store.calledNow(one.#id) === id)
    if (same) return same
    const made = new Drafts(store, id)
    known.add(made)
    queues.set(store, known)
    return made
  }

  readonly list = () => this.#shown
  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  #draw() {
    this.#shown = [...this.#shown]
    this.#listeners.forEach((tell) => { tell() })
  }

  get problem() { return this.#problem }

  load() {
    // A reply can predate a just-finished save. Keep the local state for
    // those keys, while still picking up other drafts from before the restart.
    const changed = new Set(this.#pending.keys())
    this.#loading = changed
    void this.#store.call({ window: { code_drafts: { id: this.#id } } }).then((drafts) => {
      if (this.#loading !== changed) return
      this.#loading = undefined
      this.#problem = undefined
      this.#shown = [...this.#shown.filter((draft) => changed.has(draft.key)), ...drafts.filter((draft) => !changed.has(draft.key))]
      this.#draw()
    }, (why: unknown) => {
      if (this.#loading !== changed) return
      this.#loading = undefined
      this.#problem = message(why)
      this.#draw()
    })
  }

  open(key: string, seen: string | null): OpenDraft {
    return this.#pending.get(key)?.open ?? { key, seen }
  }

  state(key: string) {
    const writing = this.#pending.get(key)
    return writing ? writing.problem ?? 'Saving draft…' : 'Draft saved'
  }

  write(open: OpenDraft, draft: CodeDraft | null) {
    const { key } = open
    if (!draft && open.seen === null && !this.#pending.has(key)) return
    this.#loading?.add(key)
    const now = performance.now()
    const pending: Pending = this.#pending.get(key) ?? {
      draft, open, since: now, busy: false, beside: this.#store.keepsBeside(),
    }
    this.#pending.set(key, pending)
    this.#shown = this.#shown.filter((one) => one.key !== key)
    if (draft) this.#shown = [draft, ...this.#shown]
    pending.draft = draft
    clearTimeout(pending.timer)
    if (!pending.busy) {
      this.#tell(key, pending)
      if (draft) pending.timer = setTimeout(() => { this.flush(key) }, Math.min(1000, pending.since + 5000 - now))
      else this.flush(key)
    }
    this.#draw()
  }

  #tell(key: string, pending: Pending, problem?: string) {
    if (problem) pending.problem = problem
    else delete pending.problem
    pending.beside.is({
      op: { window: { code_draft: { id: this.#id, key, draft: pending.draft, seen: pending.open.seen } } },
      state: problem ? 'refused' : 'saving', says: problem ?? 'Saving a code draft…',
      needsYou: !!problem, canDrop: false, mayBeDone: false,
      again: () => { this.flush(key) }, drop: () => () => undefined,
    })
  }

  flush(key: string) {
    const pending = this.#pending.get(key)
    if (!pending || pending.busy || this.#data !== this.#store.whichData()) return
    clearTimeout(pending.timer)
    const { draft, seen } = pending.sent ?? { draft: pending.draft, seen: pending.open.seen }
    pending.sent = { draft, seen }
    pending.busy = true
    this.#tell(key, pending)
    void this.#store.call({ window: { code_draft: { id: this.#id, key, seen, draft } } }).then(() => {
      pending.busy = false
      delete pending.sent
      pending.open.seen = draft?.revision ?? null
      if (pending.draft !== draft) this.flush(key)
      else {
        this.#pending.delete(key)
        pending.beside.is(undefined)
      }
      this.#draw()
    }, (why: unknown) => {
      if (!(why instanceof Lost)) delete pending.sent
      const failed = () => {
        pending.busy = false
        this.#tell(key, pending, message(why))
        this.#draw()
      }
      if (!(why instanceof Refused) || why.status !== 400 || seen === null) {
        failed()
        return
      }
      // A different window may have resumed the same draft. Confirm that
      // before giving our text a separate key. Never retry over its revision.
      void this.#store.call({ window: { code_drafts: { id: this.#id } } }).then((list) => {
        const other = list.find((item) => item.key === key)
        if (this.#data !== this.#store.whichData() || other?.revision === seen) {
          failed()
          return
        }
        this.#pending.delete(key)
        this.#shown = this.#shown.filter((one) => one.key !== key)
        if (other) this.#shown = [...this.#shown, other]
        const fresh = crypto.randomUUID()
        pending.open.key = fresh
        pending.open.seen = null
        if (pending.draft) {
          pending.busy = false
          pending.draft = { ...pending.draft, key: fresh }
          this.#loading?.add(fresh)
          this.#pending.set(fresh, pending)
          this.#shown = [pending.draft, ...this.#shown]
          this.flush(fresh)
        } else pending.beside.is(undefined)
        this.#draw()
      }, failed)
    })
  }

  flushAll() { for (const key of this.#pending.keys()) this.flush(key) }
}

export function useCodeDrafts(id: string) {
  const store = useStore()
  const here = useStanding().is === 'here'
  const [book] = useState(() => Drafts.forIssue(store, id))
  const drafts = useSyncExternalStore(book.subscribe, book.list)
  useEffect(() => {
    if (here) {
      book.flushAll()
      book.load()
    }
    const flush = () => { book.flushAll() }
    const hidden = () => { if (document.hidden) flush() }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', hidden)
      flush()
    }
  }, [book, here])
  return { book, drafts }
}
