import { useEffect, useState, useSyncExternalStore } from 'react'
import { toast } from '../../parts/toast.tsx'
import { Lost, Refused } from '../../store/carrier.ts'
import { useStanding, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import type { CodeDraft } from '../../wire/CodeDraft.ts'
import type { CodeEdit } from '../../wire/CodeEdit.ts'
import { copyLater } from '../copying.ts'
import { asOneLine } from '../said/folders.ts'
import { useThrownDrafts } from '../new/thrown-drafts.ts'

export const interrupted = 'This text was being saved when Nonlinear stopped or lost track of the file.'

// The revision the editor actually opened. A later refresh of the list
// must never authorize a write over that other window’s unseen changes.
interface OpenDraft {
  key: string
  seen: string | null
  discarded?: boolean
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
  readonly #discarded = new Map<string, CodeDraft>()
  #recovering = new Map<string, string | null>()
  readonly #listeners = new Set<() => void>()
  #shown: readonly CodeDraft[] = []
  #loading: Set<string> | undefined
  #problem: string | undefined
  #stop: (() => void) | undefined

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

  copyOf(draft: CodeDraft) { return this.#recovering.get(draft.key) }

  #read(after: string | null = null, all: { draft: CodeDraft; at: number }[] = [], recovering?: Map<string, string | null>): Promise<CodeDraft[]> {
    return this.#store.call({ window: { code_drafts: { id: this.#id, after } } }).then(({ drafts, at, next, pending }) => {
      if (recovering) for (const [key, path] of pending) recovering.set(key, path)
      for (const [i, draft] of drafts.entries()) all.push({ draft, at: at[i] ?? 0 })
      if (next && this.#data === this.#store.whichData()) return this.#read(next, all, recovering)
      return all.sort((a, b) => Number(b.draft.interrupted) - Number(a.draft.interrupted) || b.at - a.at).map(({ draft }) => draft)
    })
  }

  load() {
    // A reply can predate a just-finished save. Keep the local state for
    // those keys, while still picking up other drafts from before the restart.
    const changed = new Set(this.#pending.keys())
    this.#loading = changed
    const recovering = new Map<string, string | null>()
    void this.#read(null, undefined, recovering).then((drafts) => {
      if (this.#loading !== changed) return
      this.#loading = undefined
      this.#problem = undefined
      this.#recovering = recovering
      this.#shown = [...this.#shown.filter((draft) => changed.has(draft.key)), ...drafts.filter((draft) => !changed.has(draft.key) && !this.#discarded.has(draft.key))]
      this.#draw()
    }, (why: unknown) => {
      if (this.#loading !== changed) return
      this.#loading = undefined
      this.#problem = message(why)
      this.#draw()
    })
  }

  canDiscard(draft: CodeDraft) {
    return draft.interrupted && !this.#recovering.has(draft.key)
      && this.#shown.some((item) => item.key === draft.key && item.revision === draft.revision)
  }

  // The server keeps both texts until the Undo message goes away.
  readonly throwing = {
    onThrowAway: (key: string) => {
      const draft = this.#shown.find((item) => item.key === key)
      if (!draft || !this.canDiscard(draft)) return
      this.#discarded.set(key, draft)
      this.#shown = this.#shown.filter((item) => item.key !== key)
      this.#draw()
    },
    onPutBack: (key: string) => {
      const draft = this.#discarded.get(key)
      if (!draft) return
      this.#discarded.delete(key)
      this.#shown = [draft, ...this.#shown]
      this.#draw()
    },
    onForget: (keys: string[]) => {
      for (const key of keys) {
        const draft = this.#discarded.get(key)
        this.#discarded.delete(key)
        if (draft && this.#data === this.#store.whichData()) this.write(this.open(key, draft.revision), null)
      }
    },
  }

  open(key: string, seen: string | null): OpenDraft {
    return this.#pending.get(key)?.open ?? { key, seen }
  }

  state(open: OpenDraft) {
    if (open.discarded) return 'Draft discarded'
    const writing = this.#pending.get(open.key)
    return writing ? writing.problem ?? 'Saving draft…' : 'Draft saved'
  }

  // A file save can't be retried automatically. Keep it visible to leave()
  // even when its editor has gone, independently of the draft write.
  async save(open: OpenDraft, folder: string, path: string, edit: CodeEdit, here: () => boolean) {
    const store = this.#store
    const id = store.calledNow(this.#id)
    const op = { window: { code_save: { id, folder, path, edit } } }
    const beside = store.keepsBeside()
    const stop = store.showsItself((one) => one.key === beside.key)
    const revision = this.#pending.get(open.key)?.draft?.revision ?? open.seen
    const waiting = { op, canDrop: false, canAgain: false, mayBeDone: false, again: () => undefined, drop: () => () => undefined }
    const refused = (says: string) => {
      // A close already in progress must wait for the owner to read this.
      beside.is({ ...waiting, state: 'refused', says, needsYou: true })
      if (!here()) toast({
        text: `Open Code in ${store.calledNow(id)} to check your draft.`, note: asOneLine(says), wrong: true, stays: true,
        action: { name: 'Copy draft', onPress: () => { copyLater('the draft', Promise.resolve(edit.to)) } },
      })
    }
    try {
      beside.is({ ...waiting, state: 'saving', says: 'Saving the file…', needsYou: false })
      this.flush(open.key)
      const answer = await store.call(op)
      if (answer.places.length) refused('The file changed. Choose which lines to keep before saving.')
      // A reopened editor may already have written a newer revision.
      else if (!here() && this.#data === store.whichData() && (answer.saved || answer.text === edit.to)
        && this.#shown.some((one) => one.key === open.key && one.revision === revision && one.edit.to === edit.to)) {
        this.write(open, null)
      }
      return answer
    } catch (why) {
      refused(message(why))
      throw why
    } finally {
      beside.is(undefined)
      stop()
    }
  }

  write(open: OpenDraft, draft: CodeDraft | null) {
    const { key } = open
    if (!draft && open.seen === null && !this.#pending.has(key)) return
    this.#loading?.add(key)
    const now = performance.now()
    const pending: Pending = this.#pending.get(key) ?? {
      draft, open, since: now, busy: false, beside: this.#store.keepsBeside(),
    }
    this.#watch(key, pending)
    delete open.discarded
    this.#shown = this.#shown.filter((one) => one.key !== key)
    if (draft) this.#shown = [draft, ...this.#shown]
    pending.draft = draft
    clearTimeout(pending.timer)
    this.#tell(key, pending)
    if (!pending.busy) {
      if (draft) pending.timer = setTimeout(() => { this.flush(key) }, Math.min(1000, pending.since + 5000 - now))
      else this.flush(key)
    }
    this.#draw()
  }

  #watch(key: string, pending: Pending) {
    this.#pending.set(key, pending)
    this.#stop ??= this.#store.subscribe(() => {
      if (this.#data === this.#store.whichData()) return
      this.#stop?.()
      this.#stop = undefined
      for (const [k, item] of this.#pending) {
        clearTimeout(item.timer)
        this.#tell(k, item)
      }
      this.#draw()
    })
  }

  #remove(key: string, pending: Pending) {
    clearTimeout(pending.timer)
    this.#pending.delete(key)
    if (!this.#pending.size) {
      this.#stop?.()
      this.#stop = undefined
    }
    pending.beside.is(undefined)
  }

  #tell(key: string, pending: Pending, problem?: string) {
    const stale = this.#data !== this.#store.whichData()
    if (stale && !pending.draft) {
      this.#remove(key, pending)
      return
    }
    if (stale) problem = 'Nonlinear switched to different data. Copy your changes before discarding this draft.'
    if (problem) pending.problem = problem
    else delete pending.problem
    const { draft } = pending
    pending.beside.is({
      op: { window: { code_draft: { id: this.#id, key, draft, seen: pending.open.seen } } },
      state: problem ? 'refused' : 'saving', says: problem ?? 'Saving a code draft…',
      needsYou: !!problem, canDrop: !!problem, canAgain: !stale, mayBeDone: !!pending.sent,
      again: () => { this.flush(key) },
      drop: () => {
        if (this.#pending.get(key) !== pending || pending.draft !== draft || !pending.problem) return () => undefined
        this.#remove(key, pending)
        this.#shown = this.#shown.filter((one) => one.key !== key)
        pending.open.discarded = true
        this.#draw()
        let used = false
        return () => {
          if (!draft || used) return
          used = true
          // New typing may already have taken this key. Keep both texts.
          if (!pending.open.discarded || this.#pending.has(key)) {
            const fresh = crypto.randomUUID()
            this.write({ key: fresh, seen: null }, { ...draft, key: fresh })
            return
          }
          delete pending.open.discarded
          this.#watch(key, pending)
          this.#shown = [draft, ...this.#shown.filter((one) => one.key !== key)]
          this.#tell(key, pending, problem)
          this.#draw()
        }
      },
    })
    // A failed removal has no words to recover. The store has announced
    // the refusal, even if no list was mounted to dismiss it.
    if (problem && !draft && this.#pending.get(key) === pending) this.#remove(key, pending)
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
      if (this.#data !== this.#store.whichData()) return
      pending.busy = false
      pending.since = performance.now()
      delete pending.sent
      pending.open.seen = draft?.revision ?? null
      if (pending.draft !== draft) this.flush(key)
      else this.#remove(key, pending)
      this.#draw()
    }, (why: unknown) => {
      if (this.#data !== this.#store.whichData()) return
      if (!(why instanceof Lost)) delete pending.sent
      const failed = () => {
        if (this.#data !== this.#store.whichData()) return
        pending.busy = false
        pending.since = performance.now()
        this.#tell(key, pending, message(why))
        if (!pending.draft) this.load()
        this.#draw()
      }
      if (!(why instanceof Refused) || why.status !== 400) {
        failed()
        return
      }
      // A different window may have resumed the same draft. Confirm that
      // before giving our text a separate key. Never retry over its revision.
      void this.#read().then((list) => {
        const other = list.find((item) => item.key === key)
        if (this.#data !== this.#store.whichData() || (seen === null ? !other : other?.revision === seen)) {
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
          pending.since = performance.now()
          pending.draft = { ...pending.draft, key: fresh }
          this.#loading?.add(fresh)
          this.#pending.set(fresh, pending)
          this.#shown = [pending.draft, ...this.#shown]
          this.flush(fresh)
        } else this.#remove(key, pending)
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
  const discard = useThrownDrafts(book.throwing)
  return { book, drafts, discard }
}
