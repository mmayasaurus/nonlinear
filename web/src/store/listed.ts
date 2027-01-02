import type { Basics } from '../wire/Basics.ts'
import type { Call } from '../wire/Call.ts'
import type { Changes } from '../wire/Changes.ts'
import type { ChatNews } from '../wire/ChatNews.ts'
import type { DraftView } from '../wire/DraftView.ts'
import type { Edit } from '../wire/Edit.ts'
import type { HistoryLine } from '../wire/HistoryLine.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { Newest } from '../wire/Newest.ts'
import type { Op } from '../wire/Op.ts'
import type { Part } from '../wire/Part.ts'
import type { Reply } from '../wire/Reply.ts'
import type { Rows } from '../wire/Rows.ts'
import type { SaidId } from '../wire/SaidId.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { callName } from './calls.ts'
import { Lost, Refused, type Carrier } from './carrier.ts'
import { isDraftKey, textOf } from './ops.ts'

// For tests only: a carrier that answers by a list, and does what goes wrong on purpose. It
// is no server. What the real one does is tried with the real one, in web/tests/.

/** A row as a test needs it. */
export function row(id: string, more: Partial<IssueRow> = {}): IssueRow {
  return {
    id, team: id.replace(/-\d+$/, ''), title: `The issue ${id}`, status: 1, status_kind: 'todo',
    priority: 0, type: 'feature', area: null, project: null, parent: null, labels: [], owners: [],
    claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, pulls: [], pulls_in_all: 0,
    comments: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null, order: Number(id.replace(/^.*-/, '')), outside: false, created_by: 'owner', created_at: 0, updated_at: 0,
    status_since: 0, finished_at: null, ...more,
  }
}

const statuses = (['todo', 'progress', 'review', 'done'] as const).map((kind, i) => ({
  id: i + 1, name: `Status ${kind}`, kind, hidden: false,
}))

/** One team, `TST`, and nothing else. */
export const fewBasics: Basics = {
  teams: [{ id: 1, prefix: 'TST', name: 'Test', statuses, related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [] }],
  projects: [], labels: [], crew: [], retired: [], prefs: {}, unread: [], owner_name: null, copy: 'test', at: 1,
}

export const filing = {
  owner: {
    file_issue: {
      anyway: false,
      issue: {
        team: 'TST', title: 'A title', description: 'More', kind: 'feature', area: null, priority: 1, project: null,
        parent: 'TST-1', labels: ['Database'], done_means: ['One', 'Two'], touches: [], outside: false,
        status: null, owners: [], due_on: null, files: [],
      },
    },
  },
} satisfies Op

/** A call that waits for the test to answer it. */
export interface Held {
  call: Call
  name: string
  /** Does it and says so. */
  answer: (ok?: JsonValue, undoEvent?: number) => void
  refuse: (status: number, message: string, detail?: JsonValue) => void
  /** Does it, if `done`, and the answer gets lost. */
  lose: (how?: { done: boolean }) => void
}

interface Stream {
  heard: (said: Reply | null) => void
  end: (why?: Error) => void
  at: number
}

interface WordStream {
  chats: readonly number[]
  heard: (said: Reply | null) => void
  end: (why?: Error) => void
}

export class Listed implements Carrier {
  /** Another one at each start of the server. */
  life = 'one'
  at = 1
  rows: Map<string, IssueRow>
  basics: Basics
  drafts = new Map<string, DraftView>()
  lately: string[] = []
  /** Each call that came, also those that got no answer. */
  readonly sent: Call[] = []
  /** Names of calls that wait in `held` until the test answers them, such as `edit`. */
  readonly byHand = new Set<string>()
  held: Held[] = []
  /** What other calls answer, by their names. */
  answers: Record<string, (op: Op) => JsonValue> = {}
  isGone = false
  /** The key is no good any more. */
  isOver = false
  /** Its streams stay open and say nothing, as when the Mac has slept. */
  isSilent = false
  /** The issues or parts of each event, by its number, the draft if it changed one, and when it
      was. No two events that were ever made have the same time. */
  #events: { issues: string[]; parts: Part[]; draft?: string; said?: SaidId[]; when: number }[] = [{ issues: [], parts: [], when: 1_001 }]
  #made = 1
  /** By the number of the request: what was asked, and its first answer. */
  #first = new Map<string, { op: string; ok: JsonValue }>()
  #streams = new Set<Stream>()
  #wordStreams = new Set<WordStream>()

  constructor(rows: readonly IssueRow[], basics: Partial<Basics> = {}) {
    this.rows = new Map(rows.map((one) => [one.id, one]))
    this.basics = { ...fewBasics, ...basics }
  }

  // ---- What a test does ----

  /** Somebody else changes a row. `null`: into the trash. */
  change(id: string, more: Partial<IssueRow> | null) {
    if (more === null) this.rows.delete(id)
    else this.rows.set(id, { ...(this.rows.get(id) ?? row(id)), ...more })
    this.#event({ issues: [id], parts: [] })
  }

  /** `said`: the messages that look different since. */
  changePart(part: Part, more: Partial<Basics>, said: SaidId[] = []) {
    this.basics = { ...this.basics, ...more }
    this.#event({ issues: [], parts: [part], said })
  }

  /** Another window writes a draft. */
  changeDraft(key: string, text: string) {
    this.drafts.set(key, { key, value: { from: '', text }, at: this.when + this.at })
    this.#event({ issues: [], parts: ['drafts'], draft: key })
  }

  /** Sends streamed chat words or state to any window watching that chat. */
  sayNews(news: ChatNews) {
    for (const stream of this.#wordStreams) {
      if (stream.chats.includes(news.chat)) {
        stream.heard({ ok: news as unknown as JsonValue, notice: null, life: this.life, newest: null })
      }
    }
  }

  /** The stream breaks, and the server is still there. */
  cut() {
    for (const stream of [...this.#streams]) stream.end()
    for (const stream of [...this.#wordStreams]) stream.end()
  }

  goAway() {
    this.isGone = true
    this.cut()
    for (const held of this.held) held.lose()
  }

  /** With the same data, or with what `other` says: the data of another day, with so many
      events of its own. Or, as `aBackup`, what this data was at that event, with these rows. */
  comeBack(life = this.life, other?: { rows: readonly IssueRow[]; at: number; aBackup?: boolean }) {
    this.life = life
    if (other) {
      this.rows = new Map(other.rows.map((one) => [one.id, one]))
      this.at = other.at
      this.when += 100_000
      this.#events = other.aBackup
        ? this.#events.slice(0, other.at)
        : Array.from({ length: other.at }, () => ({ issues: [], parts: [], when: this.when + ++this.#made }))
      this.#first.clear()
      this.basics = { ...this.basics, prefs: {} }
      this.drafts.clear()
      this.lately = []
    }
    this.isGone = false
  }

  /** About when its events are. Another database has other times. */
  when = 1_000

  names(): string[] {
    return this.sent.map(({ op }) => callName(op))
  }

  get streams(): number {
    return this.#streams.size
  }

  /** Which chats are being followed on `/v1/words` streams right now. */
  get wordStreams(): readonly (readonly number[])[] {
    return [...this.#wordStreams].map(({ chats }) => chats)
  }

  /** So many signs of life. */
  beat() {
    for (const { heard } of this.#streams) heard(null)
  }

  // ---- What the store does ----

  call = (call: Call, until: AbortSignal): Promise<Reply> => {
    this.sent.push(call)
    return new Promise((resolve, reject) => {
      if (this.isGone) {
        reject(new Lost('gone'))
        return
      }
      if (this.isOver) {
        reject(new Refused(401, { message: 'Nonlinear was started again.', detail: null, life: null }))
        return
      }
      const name = callName(call.op)
      const answer = (ok?: JsonValue, undoEvent?: number) => {
        try {
          const done = ok === undefined ? this.#do(call) : this.#remember(call, ok)
          resolve({ ok: done, notice: null, life: this.life, newest: this.#eventAt(), ...(undoEvent !== undefined && { undo_event: undoEvent }) })
        } catch (why) {
          reject(why instanceof Error ? why : new Error('odd'))
        }
      }
      if (!this.byHand.has(name)) {
        answer()
        return
      }
      const done = (then: () => void) => () => {
        this.held = this.held.filter((other) => other !== held)
        then()
      }
      const held: Held = {
        call,
        name,
        answer: (ok, undoEvent) => { done(() => { answer(ok, undoEvent) })() },
        refuse: (status, message, detail = null) => {
          done(() => { reject(new Refused(status, { message, detail, life: this.life })) })()
        },
        lose: (how) => {
          done(() => {
            if (how?.done === true) this.#do(call)
            reject(new Lost('lost'))
          })()
        },
      }
      this.held.push(held)
      until.addEventListener('abort', () => { held.lose() })
    })
  }

  changes = (at: number, heard: (said: Reply | null) => void, until: AbortSignal): Promise<void> =>
    new Promise((resolve, reject) => {
      if (this.isGone) {
        reject(new Lost('gone'))
        return
      }
      if (this.isOver) {
        reject(new Refused(401, { message: 'Nonlinear was started again.', detail: null, life: null }))
        return
      }
      const stream: Stream = {
        heard,
        at,
        end: (why) => {
          this.#streams.delete(stream)
          if (why) reject(why)
          else resolve()
        },
      }
      this.#streams.add(stream)
      until.addEventListener('abort', () => { stream.end() })
      this.#tell(stream)
    })

  words = (chats: readonly number[], heard: (said: Reply | null) => void, until: AbortSignal): Promise<void> =>
    new Promise((resolve, reject) => {
      if (this.isGone) {
        reject(new Lost('gone'))
        return
      }
      if (this.isOver) {
        reject(new Refused(401, { message: 'Nonlinear was started again.', detail: null, life: null }))
        return
      }
      const stream: WordStream = {
        chats: [...chats],
        heard,
        end: (why) => {
          this.#wordStreams.delete(stream)
          if (why) reject(why)
          else resolve()
        },
      }
      this.#wordStreams.add(stream)
      until.addEventListener('abort', () => { stream.end() })
      heard(null)
    })

  file: Carrier['file'] = {
    fetch: () => Promise.resolve({ blob: new Blob(['a file']), isWhole: true, size: 6 }),
    send: (file) => Promise.resolve({ sha: '0'.repeat(64), size: file.size }),
  }

  #event(event: { issues: string[]; parts: Part[]; draft?: string; said?: SaidId[] }) {
    this.#events.push({ ...event, when: this.when + ++this.#made })
    this.at += 1
    if (!this.isSilent) for (const stream of this.#streams) this.#tell(stream)
  }

  /** An event as an answer names it, usually the newest. */
  #eventAt(event = this.at): Newest {
    const last = this.#events[event - 1]
    return { event, at: last?.when ?? 0, what: !last ? '' : last.draft !== undefined ? 'draft.set' : 'issue.title' }
  }

  #tell(stream: Stream) {
    const changes = this.#since(stream.at)
    stream.at = this.at
    stream.heard({ ok: changes, notice: null, life: this.life, newest: this.#eventAt() })
  }

  #since(at: number): Changes {
    if (at > this.at) return { at: this.at, issues: [], parts: [], drafts: [], said: null, too_many: true }
    const news = this.#events.slice(at)
    return {
      at: this.at,
      issues: [...new Set(news.flatMap(({ issues }) => issues))],
      parts: [...new Set(news.flatMap(({ parts }) => parts))],
      drafts: [...new Set(news.flatMap(({ draft }) => draft ?? []))],
      said: news.flatMap(({ said }) => said ?? []),
      too_many: false,
    }
  }

  #remember({ request_id, op }: Call, ok: JsonValue): JsonValue {
    this.#first.set(request_id, { op: JSON.stringify(op), ok })
    return ok
  }

  /** The same request gets the first answer again, and with something else in it a no. */
  #do(call: Call): JsonValue {
    const { op } = call
    const first = this.#first.get(call.request_id)
    if (first !== undefined) {
      if (first.op !== JSON.stringify(op)) throw this.#no(400, 'That request id was already used for a different request.')
      return first.ok
    }
    const own = this.answers[callName(op)]
    if (own) return this.#remember(call, own(op))
    if (typeof op === 'object' && 'edit' in op) return this.#remember(call, this.#edit(op.edit))
    if (typeof op === 'object' && 'window' in op && op.window === 'basics') return { ...this.basics, at: this.at }
    if (typeof op === 'object' && 'window' in op && op.window === 'drafts') return [...this.drafts.values()]
    if (typeof op === 'object' && 'window' in op && op.window === 'lately') return [...this.lately]
    if (typeof op === 'object' && 'window' in op && typeof op.window === 'object') {
      if ('tabs' in op.window) return { window: op.window.tabs.window ?? 0, layout: null, broken: false }
      if ('keep_tabs' in op.window) return this.#remember(call, null)
      if ('keep_lately' in op.window) {
        const { address } = op.window.keep_lately
        this.lately = [address, ...this.lately.filter((one) => one !== address)].slice(0, 50)
        return this.#remember(call, null)
      }
      if ('rows' in op.window) return this.#rowsOf(op.window.rows)
      if ('has_event' in op.window) {
        const { event, at, what } = op.window.has_event
        const found = this.#eventAt(event)
        return event > 0 && event <= this.at && found.at === at && found.what === what
      }
      if ('made_by' in op.window) {
        return op.window.made_by.requests.flatMap((request) => {
          const ok = this.#first.get(request)?.ok
          const ids = Array.isArray(ok) ? ok as string[] : []
          return ids.map((id) => ({ id, request, event: this.at, now: this.rows.has(id) ? 'there' : 'in_trash' }))
        })
      }
      if ('history' in op.window) return this.#history(op.window.history.before)
      if ('can_go_back' in op.window) return { lines: this.#history(null), looked_to: null }
      if ('drafts_named' in op.window) {
        const { keys } = op.window.drafts_named
        return [...this.drafts.values()].filter(({ key }) => keys.includes(key))
      }
      if ('set_pref' in op.window) {
        const { key, value } = op.window.set_pref
        if (isDraftKey(key)) throw this.#no(400, 'A draft is kept with `set_draft`, which says what its window believes is there.')
        const others = Object.entries(this.basics.prefs).filter(([other]) => other !== key)
        const prefs = Object.fromEntries(value === null ? others : [...others, [key, value]])
        this.basics = { ...this.basics, prefs }
        this.#event({ issues: [], parts: ['prefs'] })
        return this.#remember(call, null)
      }
      if ('set_draft' in op.window) {
        const { key, there, value, copied_to } = op.window.set_draft
        const now = this.drafts.get(key)?.value ?? null
        // What is there already is no change, whatever anybody believes.
        if (JSON.stringify(now) === JSON.stringify(value)) return this.#remember(call, null)
        if (textOf(now) !== there || (copied_to && textOf(this.drafts.get(copied_to[0])?.value) !== copied_to[1])) {
          throw this.#no(409, 'The draft changed. Nothing was saved. Review the current value before deciding.', { draft: key, now })
        }
        if (value === null) this.drafts.delete(key)
        else this.drafts.set(key, { key, value, at: this.when + this.at })
        this.#event({ issues: [], parts: ['drafts'], draft: key })
        return this.#remember(call, null)
      }
    }
    return this.#remember(call, null)
  }

  #no(status: number, message: string, detail: JsonValue = null): Refused {
    return new Refused(status, { message, detail, life: this.life })
  }

  #rowsOf(which: Rows): JsonValue {
    if ('finished' in which) return { rows: this.#finished(which.finished), gone: [], at: this.at }
    const isCurrent = ({ finished_at }: IssueRow) => finished_at === null || finished_at >= Date.now() - 14 * 24 * 60 * 60_000
    const names = 'these' in which ? which.these : [...this.rows.values()].filter(isCurrent).map(({ id }) => id)
    const found = names.map((id) => this.rows.get(id)).filter((one) => one !== undefined)
    return { rows: found, gone: names.filter((id) => !this.rows.has(id)), at: this.at }
  }

  /** As the core has it: so many before that time, the last finished first, and all that were
      finished in the same moment as the last of them. They come by their numbers. */
  #finished({ before, limit }: { before: number | null; limit: number }): IssueRow[] {
    const all = [...this.rows.values()].flatMap((one) => (one.finished_at !== null && one.finished_at < (before ?? Infinity) ? [{ one, at: one.finished_at }] : []))
    const last = all.map(({ at }) => at).sort((one, other) => other - one).slice(0, limit).at(-1) ?? 0
    return all.filter(({ at }) => at >= last).map(({ one }) => one)
  }

  #history(before: number | null): JsonValue {
    let event = Math.min(this.at, (before ?? Infinity) - 1)
    while (this.#events[event - 1]?.draft !== undefined) event--
    const line: HistoryLine = {
      event, at: this.#events[event - 1]?.when ?? 0, by: 'owner', issue: null, what: 'issue.title', before: null, after: null,
      by_person: false, imported: false, can_undo: false, undone: false, undone_by: null, together: 0, step: null, outside: false, why_not: 'This can’t be undone.',
    }
    return event < 1 ? [] : [line]
  }

  #edit(edits: readonly Edit[]): JsonValue {
    const changed = new Map<string, IssueRow>()
    for (const { what, changes } of edits) {
      const id = 'issue' in what ? what.issue : ''
      let one = changed.get(id) ?? this.rows.get(id)
      if (!one) throw new Refused(404, { message: `There is no ${id}.`, detail: null, life: this.life })
      for (const { field, from, to } of changes) {
        const has = one as unknown as Record<string, JsonValue>
        const now: JsonValue = has[field] ?? null
        // As the core has it: an empty text and none look the same.
        const nothing = (value: JsonValue) => value === null || value === ''
        const same = (value: JsonValue) => now === value || (nothing(now) && nothing(value))
        if (!same(from) && !same(to)) {
          const message = `${id} now has a different ${field}. Nothing was saved. Review the current value before deciding.`
          throw new Refused(409, { message, detail: { what: id, field, now, changed: what }, life: this.life })
        }
        one = { ...one, [field]: to }
      }
      changed.set(id, one)
    }
    for (const [id, one] of changed) this.change(id, one)
    return [this.at]
  }
}
