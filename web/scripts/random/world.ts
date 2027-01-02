// A small server to break the store against. It keeps the rules of the real one that the store
// counts on: a request with the same id is done once, an edit that finds another value is
// refused with what is there, each start has another `life`, and a backup that is put back has
// the events, the drafts and the remembered requests of its day.
//
// Nothing here answers by itself. Whoever runs a course says when a call arrives, when its answer
// is lost, when a stream is cut, and when the server stops.

import { callName, kindOf } from '../../src/store/calls.ts'
import { Lost, Refused, type Carrier } from '../../src/store/carrier.ts'
import { fewBasics, row as newRow } from '../../src/store/listed.ts'
import { hadOf, textOf } from '../../src/store/ops.ts'
import type { Call } from '../../src/wire/Call.ts'
import type { Changes } from '../../src/wire/Changes.ts'
import type { Edit } from '../../src/wire/Edit.ts'
import type { IssueView } from '../../src/wire/IssueView.ts'
import type { IssueRow } from '../../src/wire/IssueRow.ts'
import type { Newest } from '../../src/wire/Newest.ts'
import type { Op } from '../../src/wire/Op.ts'
import type { Part } from '../../src/wire/Part.ts'
import type { Reply } from '../../src/wire/Reply.ts'
import type { JsonValue } from '../../src/wire/serde_json/JsonValue.ts'
import { clock } from './clock.ts'

interface Event {
  when: number
  kind: string
  issue: string | null
  part: Part | null
  /** The name of the draft that it changed. */
  draft?: string
  /** The window that did it. Nothing if an agent did. */
  by?: string
}

interface Comment {
  id: number
  issue: string
  body: string
}

/** Everything that is in the data folder: a backup has all of it. */
interface Data {
  events: Event[]
  rows: Map<string, IssueRow>
  descriptions: Map<string, string>
  levels: Map<string, string | null>
  files: Map<string, string[]>
  lines: Map<string, IssueView['done_means']>
  answers: Map<number, string>
  checks: Map<string, boolean>
  comments: Comment[]
  prefs: Record<string, JsonValue>
  drafts: Map<string, { key: string; value: JsonValue; at: number }>
  /** The first answer of each request that changed something. */
  replies: Map<string, { asked: string; reply: JsonValue }>
  nextIssue: number
  /** Which issue each ID means that any issue ever had, and the ID that each issue has now. An
      issue that goes to another team gets another ID, and the old one goes on meaning it. */
  issueOf: Map<string, number>
  idOf: Map<number, string>
}

const copyOf = (data: Data): Data => ({
  events: [...data.events],
  rows: new Map(data.rows),
  descriptions: new Map(data.descriptions),
  levels: new Map(data.levels),
  files: new Map(data.files),
  lines: new Map(data.lines),
  answers: new Map(data.answers),
  checks: new Map(data.checks),
  comments: [...data.comments],
  prefs: { ...data.prefs },
  drafts: new Map(data.drafts),
  replies: new Map(data.replies),
  nextIssue: data.nextIssue,
  issueOf: new Map(data.issueOf),
  idOf: new Map(data.idOf),
})

/** A call on its way. `waits`: the page still waits for its answer. */
export interface Flight {
  n: number
  net: Net
  call: Call
  /** The start of the server that it was sent to, or 0 if nobody was there. A connection never
      reaches a later one: a server that is gone refuses at once. */
  life: number
  waits: boolean
  /** It was answered already, and the answer is still on its way back. */
  said?: Reply | Error
  resolve: (reply: Reply) => void
  reject: (why: Error) => void
}

interface Stream {
  net: Net
  at: number
  first: boolean
  heard: (said: Reply | null) => void
  end: (why?: Error) => void
}

/** What the server did for a request that changed something. */
export interface Done {
  request: string
  net: string
  op: Op
  life: number
  /** The number of the newest event before it. */
  before: number
  /** The how-manieth call of this world it was when it was sent. */
  sent: number
}

export const LONGEST_TITLE = 200

export class World {
  alive = true
  life = 1
  /** The window's key. The app makes another one at each start. */
  key = 1
  data: Data
  backups: Data[] = []
  flights: Flight[] = []
  streams = new Set<Stream>()
  /** Every text that the server ever had, in any of its data, with how often it was put in. */
  had = new Map<string, number>()
  done: Done[] = []
  /** What became of each call that changed something: for whoever asks afterwards. */
  fates: { net: string; op: Op; fate: 'done' | 'refused' | 'lost on the way' | 'done, answer lost' | 'nobody there'; says?: string; at: number }[] = []
  #flights = 0
  /** Told of everything that is done for a request. */
  onDone: (done: Done) => void = () => undefined

  constructor(issues: number) {
    this.data = {
      events: [], rows: new Map(), descriptions: new Map(), levels: new Map(), files: new Map(), lines: new Map(), comments: [], prefs: {}, drafts: new Map(),
      answers: new Map(), checks: new Map(), replies: new Map(), nextIssue: 1, issueOf: new Map(), idOf: new Map(),
    }
    for (let i = 0; i < issues; i++) this.agentCreates()
  }

  get at(): number {
    return this.data.events.length
  }

  // ---- What whoever runs the course does ----

  net(name: string): Net {
    return new Net(this, name, this.key)
  }

  /** The call arrives and is answered. */
  deliver(flight: Flight) {
    if (!this.#take(flight)) return
    if (!this.alive || flight.life !== this.life) {
      this.#fate(flight, 'nobody there')
      this.#fail(flight, new Lost('nobody there'))
      return
    }
    const wasOnItsWay = flight.said !== undefined
    const said = flight.said ?? this.#say(flight)
    if (said instanceof Error) {
      this.#fate(flight, 'refused', said.message)
      this.#fail(flight, said)
      return
    }
    this.#fate(flight, 'done')
    const { ok } = said
    // A late answer can't replace newer rows. After a backup the numbers belong to other data.
    if (flight.waits && typeof ok === 'object' && ok !== null && 'rows' in ok && typeof ok['at'] === 'number'
      && (!wasOnItsWay || !this.has(flight.net) || ok['at'] >= flight.net.shownAt)) {
      flight.net.shownAt = ok['at']
      flight.net.shown = this.data.events.slice(0, ok['at'])
    }
    if (flight.waits) {
      this.#tell(flight.net)
      // A view answered before the move and delivered after its answer must not undo that answer.
      const { op } = flight.call
      if (wasOnItsWay && typeof op === 'object' && 'view' in op && typeof ok === 'object' && ok !== null && 'id' in ok) {
        const id = op.view.id
        const now = this.idNow(id)
        if (now && ok['id'] !== now && flight.net.moved.get(id) === now) flight.net.lateAfterMove.set(id, now)
      }
      if (typeof op === 'object' && 'owner' in op && typeof op.owner === 'object' && 'move_to_team' in op.owner) {
        for (const id of op.owner.move_to_team.ids) {
          const now = this.idNow(id)
          if (now) flight.net.moved.set(id, now)
        }
      }
      this.#asked(flight, true)
      flight.resolve(said)
    }
    flight.waits = false
  }

  /** What the server says to a call at this moment. */
  #say(flight: Flight): Reply | Error {
    try {
      const ok = this.#answer(flight)
      return { ok, notice: null, life: `life-${String(this.life)}`, newest: this.#newest() }
    } catch (why) {
      return why instanceof Error ? why : new Error('odd')
    }
  }

  /** A question is answered now, and the answer is on its way for a while: it arrives with
      `deliver`, and says what was there now. Not for what changes something. */
  answerNow(flight: Flight) {
    if (flight.said !== undefined || kindOf(flight.call.op) === 'changes' || !this.flights.includes(flight)) return
    if (!this.alive || flight.life !== this.life) return
    flight.said = this.#say(flight)
  }

  /** The server runs into a fault with a call, and says so. `done`: it did it all the same. */
  fault(flight: Flight, done: boolean) {
    if (!this.alive || flight.life !== this.life) {
      this.lose(flight, false)
      return
    }
    if (!this.#take(flight)) return
    if (done) {
      const said = this.#say(flight)
      this.#fate(flight, said instanceof Error ? 'refused' : 'done, answer lost', said instanceof Error ? said.message : undefined)
    } else this.#fate(flight, 'lost on the way')
    this.#fail(flight, this.#no(500, 'Nonlinear encountered an error but is still running. Check whether the request went through before trying again.'))
  }

  #fate(flight: Flight, fate: World['fates'][number]['fate'], says?: string) {
    if (kindOf(flight.call.op) !== 'changes') return
    this.fates.push({ net: flight.net.name, op: flight.call.op, fate, at: clock.passed(), ...(says !== undefined && { says }) })
  }

  /** The answer never gets back. `done`: the call did arrive, and was carried out. */
  lose(flight: Flight, done: boolean) {
    if (!this.#take(flight)) return
    if (done && this.alive && flight.life === this.life) {
      try {
        this.#answer(flight)
        this.#fate(flight, 'done, answer lost')
      } catch (why) {
        // Nobody hears what the server said.
        this.#fate(flight, 'refused', why instanceof Error ? why.message : 'odd')
      }
    } else this.#fate(flight, 'lost on the way')
    this.#fail(flight, new Lost('lost'))
  }

  #take(flight: Flight): boolean {
    const had = this.flights.includes(flight)
    this.flights = this.flights.filter((other) => other !== flight)
    return had
  }

  #fail(flight: Flight, why: Error) {
    if (flight.waits) this.#asked(flight, why instanceof Refused)
    if (flight.waits) flight.reject(why)
    flight.waits = false
  }

  /** Notes whether the window heard what it last asked about the page of an issue. */
  #asked({ call: { op }, net }: Flight, heard: boolean) {
    if (typeof op === 'object' && 'view' in op) net.heardOf.set(op.view.id, heard)
  }

  /** Says to each stream what it hasn't heard, and gives a sign of life. */
  pump() {
    for (const stream of [...this.streams]) {
      if (stream.net.stalled) continue
      if (stream.first || this.at > stream.at) {
        const asked = stream.net.follows.at(-1)
        if (stream.first && asked) Object.assign(asked, { there: this.at, calls: this.#flights })
        const changes = this.#since(stream.at)
        stream.at = this.at
        stream.first = false
        stream.net.heardAt = this.at
        this.#tell(stream.net)
        stream.heard({ ok: changes as unknown as JsonValue, notice: null, life: `life-${String(this.life)}`, newest: this.#newest() })
      } else stream.heard(null)
    }
  }

  cut(net: Net, how: 'ends' | 'breaks') {
    for (const stream of [...this.streams]) {
      if (stream.net === net) stream.end(how === 'breaks' ? new Lost('cut') : undefined)
    }
  }

  /** As a power cut does it. Each call on its way may or may not have been done. */
  kill(wasDone: (flight: Flight) => boolean) {
    for (const flight of [...this.flights]) this.lose(flight, wasDone(flight))
    this.alive = false
    for (const stream of [...this.streams]) stream.end(new Lost('killed'))
  }

  /** As the app does it: whatever was asked is still answered. */
  stop() {
    for (const flight of [...this.flights]) this.deliver(flight)
    this.alive = false
    for (const stream of [...this.streams]) stream.end()
  }

  /** The newest event, as each answer names it. */
  #newest(): Newest {
    const event = this.data.events.at(-1)
    return { event: this.at, at: event?.when ?? 0, what: event?.kind ?? '' }
  }

  /** Who did those of the events that a window got rows of which this data lacks, or that of a
      backup: a window by its name. */
  lacking({ shown }: { shown: readonly object[] }, backup?: number): string[] {
    const { events } = backup === undefined ? this.data : (this.backups[backup] ?? this.data)
    return shown.flatMap((event, i) => (events[i] === event ? [] : [(event as Event).by ?? 'an agent']))
  }

  /** Whether this data has all of these events, each in its place. */
  hasAll(events: readonly object[]): boolean {
    return events.every((event, i) => this.data.events[i] === event)
  }

  #tell(net: Net) {
    if (this.hasAll(net.told)) net.told = this.data.events.slice()
  }

  /** A window has found out that this is other data: from now on it knows this one. */
  knowsAnew(net: Net) {
    net.told = this.data.events.slice()
  }

  /** Whether it has the newest of them. */
  has({ shown }: { shown: readonly object[] }, backup?: number): boolean {
    const { events } = backup === undefined ? this.data : (this.backups[backup] ?? this.data)
    return shown.length === 0 || events[shown.length - 1] === shown.at(-1)
  }

  backUp() {
    this.backups.push(copyOf(this.data))
  }

  /** `backup`: the data of that day instead of today's. `newKey`: as the app starts it. */
  start({ backup, newKey = false }: { backup?: number; newKey?: boolean } = {}) {
    const older = backup === undefined ? undefined : this.backups[backup]
    if (older) this.data = copyOf(older)
    if (newKey) this.key += 1
    this.life += 1
    this.alive = true
  }

  // ---- What agents do, beside the window ----

  agentCreates(): string {
    const number = this.data.nextIssue++
    const id = `TST-${String(number)}`
    this.data.rows.set(id, newRow(id, { title: `Issue ${id} of life ${String(this.life)}` }))
    this.data.descriptions.set(id, '')
    this.data.issueOf.set(id, number)
    this.data.idOf.set(number, id)
    this.#event('issue.create', id, null)
    return id
  }

  agentEdits(id: string, field: 'title' | 'priority' | 'status' | 'area' | 'claim', to: JsonValue) {
    const row = this.data.rows.get(id)
    if (!row) return
    this.data.rows.set(id, { ...row, [field]: to })
    this.#event(`issue.${field}`, id, null)
  }

  agentDescribes(id: string, text: string) {
    if (!this.data.rows.has(id)) return
    this.data.descriptions.set(id, text)
    this.#event('issue.description', id, null)
  }

  /** The ID that an issue has now, by any that it ever had. */
  idNow(id: string): string | undefined {
    const now = this.data.idOf.get(this.data.issueOf.get(id) ?? -1)
    return now !== undefined && this.data.rows.has(now) ? now : undefined
  }

  agentTrashes(id: string) {
    if (!this.data.rows.delete(id)) return
    this.#event('issue.trash', id, null)
  }

  // ---- The server ----

  #event(kind: string, issue: string | null, part: Part | null, draft?: string): number {
    this.data.events.push({ when: clock.now(), kind, issue, part, ...(draft !== undefined && { draft }) })
    return this.at
  }

  #since(at: number): Changes {
    const all: Part[] = ['teams', 'projects', 'labels', 'crew', 'brain', 'asks', 'inbox', 'backups', 'prefs', 'drafts']
    if (at > this.at) return { at: this.at, issues: [], parts: all, drafts: [], said: null, too_many: true }
    const news = this.data.events.slice(at)
    return {
      at: this.at,
      issues: [...new Set(news.flatMap(({ issue }) => issue ?? []))],
      parts: [...new Set(news.flatMap(({ part }) => part ?? []))],
      drafts: [...new Set(news.flatMap(({ draft }) => draft ?? []))],
      said: [],
      too_many: false,
    }
  }

  #answer(flight: Flight): JsonValue {
    const { call, net } = flight
    if (net.key !== this.key) throw this.#no(401, 'Nonlinear was started again, so this window can’t ask it anything more.')
    const { op, request_id } = call
    if (kindOf(op) !== 'changes') return this.#look(op)
    const asked = JSON.stringify(op)
    const earlier = this.data.replies.get(request_id)
    if (earlier) {
      if (earlier.asked === asked) return earlier.reply
      throw this.#no(400, 'That request id was already used for a different request.')
    }
    const before = this.at
    const reply = this.#change(op)
    for (const event of this.data.events.slice(before)) event.by = net.name
    this.data.replies.set(request_id, { asked, reply })
    const done = { request: request_id, net: net.name, op, life: this.life, before, sent: flight.n }
    this.done.push(done)
    this.onDone(done)
    return reply
  }

  #no(status: number, message: string, detail: JsonValue = null): Refused {
    return new Refused(status, { message, detail, life: `life-${String(this.life)}` })
  }

  #has(text: JsonValue) {
    if (typeof text === 'string') this.had.set(text, (this.had.get(text) ?? 0) + 1)
  }

  #change(op: Op): JsonValue {
    if (typeof op !== 'object') return null
    if ('edit' in op) return this.edit(op.edit)
    if ('edit_issue' in op) return this.edit([{ what: { issue: op.edit_issue.id }, changes: op.edit_issue.changes }])
    if ('owner' in op && typeof op.owner === 'object' && 'answer' in op.owner) {
      const { ask, answer } = op.owner.answer
      this.data.answers.set(ask, answer)
      this.#event('ask.answer', null, 'asks')
      return null
    }
    if ('check' in op) {
      const { id, pass } = op.check
      if (this.data.checks.has(id)) throw this.#no(400, `${id} isn't waiting for a check.`)
      this.data.checks.set(id, pass)
      this.#event(pass ? 'check.pass' : 'check.fail', id, null)
      return pass ? 'done' : 'sent_back'
    }
    if ('comment' in op) {
      const id = this.idNow(op.comment.id) ?? op.comment.id
      const { body } = op.comment
      const row = this.data.rows.get(id)
      if (!row) throw this.#no(404, `There is no ${id}.`)
      if (body.trim() === '') throw this.#no(400, 'A comment needs some words.')
      const number = this.data.comments.length + 1
      this.data.comments.push({ id: number, issue: id, body })
      this.data.rows.set(id, { ...row, comments: row.comments + 1 })
      this.#has(body)
      this.#event('comment.add', id, null)
      return number
    }
    if ('owner' in op && typeof op.owner === 'object' && 'place' in op.owner) {
      const { from, status, had } = op.owner.place
      const id = this.idNow(op.owner.place.id) ?? op.owner.place.id
      const row = this.data.rows.get(id)
      if (!row) throw this.#no(404, `There is no ${id}.`)
      if (row.status !== from && row.status !== status) {
        throw this.#no(409, `${id} now has a different status. Nothing was saved. Review the current value before deciding.`, { what: id, field: 'status', now: row.status, changed: { issue: op.owner.place.id } })
      }
      // Of the three columns in a course only To do ends a claim.
      const ends = status === 1 && status !== row.status && row.claim
      if (ends && (ends.crew !== had?.crew || ends.since !== had.since)) {
        const now = { status: row.status, had: hadOf(ends) }
        throw this.#no(409, `${ends.crew} has ${id} now.`, { what: id, field: 'status', now, changed: { issue: op.owner.place.id } })
      }
      this.data.rows.set(id, { ...row, status, claim: ends ? null : row.claim })
      return [this.#event('issue.status', id, null)]
    }
    if ('owner' in op && typeof op.owner === 'object' && 'move_to_team' in op.owner) return this.#move(op.owner.move_to_team.ids, op.owner.move_to_team.team)
    if ('window' in op && typeof op.window === 'object' && 'set_pref' in op.window) {
      const { key, value } = op.window.set_pref
      if (key.startsWith('draft.')) throw this.#no(400, 'A draft is kept with `set_draft`, which says what its window believes is there.')
      if (JSON.stringify(value).length > 200 * 1024) {
        throw this.#no(400, 'What is kept under one name can be 200 KB at most. Make it shorter.')
      }
      const there: JsonValue = this.data.prefs[key] ?? null
      if (JSON.stringify(there) === JSON.stringify(value)) return null
      if (value === null) this.data.prefs = Object.fromEntries(Object.entries(this.data.prefs).filter(([other]) => other !== key))
      else this.data.prefs = { ...this.data.prefs, [key]: value }
      this.#event('pref.set', null, 'prefs')
      return null
    }
    if ('window' in op && typeof op.window === 'object' && 'set_draft' in op.window) {
      // A draft can be as long as a description. No course writes one that long.
      const { key, there, value, copied_to } = op.window.set_draft
      const now: JsonValue = this.data.drafts.get(key)?.value ?? null
      if (JSON.stringify(now) === JSON.stringify(value)) return null
      // Another window was first. Nothing is written over.
      if (textOf(now) !== there || (copied_to && textOf(this.data.drafts.get(copied_to[0])?.value) !== copied_to[1])) {
        throw this.#no(409, 'The draft changed. Nothing was saved. Review the current value before deciding.', { draft: key, now })
      }
      if (value === null) this.data.drafts.delete(key)
      else this.data.drafts.set(key, { key, value, at: clock.now() })
      if (typeof value === 'object' && value !== null && 'text' in value) this.#has(value['text'] ?? null)
      this.#event('draft.set', null, 'drafts', key)
      return null
    }
    return null
  }

  /** Issues go to another team, and each gets the ID that it has there: the one that it had
      there before, or the next one. What was begun to be written for it goes along, and nothing
      of that is written over. */
  #move(ids: readonly string[], team: string): JsonValue {
    const moving = ids.map((id) => ({ asked: id, from: this.idNow(id) }))
    for (const { asked, from } of moving) if (from === undefined) throw this.#no(404, `There is no ${asked}.`)
    const issues: JsonValue[] = []
    const events: number[] = []
    for (const { from = '' } of moving) {
      const row = this.data.rows.get(from)
      const issue = this.data.issueOf.get(from)
      if (!row || issue === undefined || row.team === team) continue
      const before = [...this.data.issueOf].find(([id, its]) => its === issue && id.startsWith(`${team}-`))?.[0]
      const to = before ?? `${team}-${String(this.data.nextIssue++)}`
      this.data.issueOf.set(to, issue)
      this.data.idOf.set(issue, to)
      this.data.rows.delete(from)
      this.data.rows.set(to, { ...row, id: to, team })
      this.data.descriptions.set(to, this.data.descriptions.get(from) ?? '')
      this.data.descriptions.delete(from)
      this.data.levels.set(to, this.data.levels.get(from) ?? null)
      this.data.levels.delete(from)
      this.data.files.set(to, this.data.files.get(from) ?? [])
      this.data.files.delete(from)
      this.data.lines.set(to, this.data.lines.get(from) ?? [])
      this.data.lines.delete(from)
      this.data.comments = this.data.comments.map((one) => (one.issue === from ? { ...one, issue: to } : one))
      this.#event('issue.move', from, null)
      events.push(this.#event('issue.move', to, null))
      for (const [key, draft] of [...this.data.drafts]) {
        if (!key.startsWith(`draft.${from}.`)) continue
        const there = `draft.${to}.${key.slice(`draft.${from}.`.length)}`
        const [kept, comes] = [textOf(this.data.drafts.get(there)?.value ?? null), textOf(draft.value)]
        const text = kept === null || kept.trim() === '' ? comes : kept.split('\n').includes(comes ?? '') ? kept : `${kept}\n\n${comes ?? ''}`
        this.data.drafts.delete(key)
        this.data.drafts.set(there, { key: there, value: { from: '', ...(draft.value as object), text }, at: clock.now() })
        this.#event('draft.set', null, 'drafts', key)
        this.#event('draft.set', null, 'drafts', there)
      }
      issues.push({ from, to, left_project: null, left_labels: [], hidden_status: null })
    }
    return { events, issues }
  }

  /** All of it or nothing: first everything is looked at, then everything is written. */
  edit(edits: readonly Edit[]): JsonValue {
    const named = new Set<string>()
    // An empty text and none look the same to whoever saw them.
    const shown = (value: JsonValue) => JSON.stringify(value === '' ? null : value)
    const idOf = (what: Edit['what']) => ('issue' in what ? (this.idNow(what.issue) ?? what.issue) : '')
    for (const { what, changes } of edits) {
      const id = idOf(what)
      const row = this.data.rows.get(id)
      if (!row) throw this.#no(404, `There is no ${id}.`)
      for (const { field, from, to } of changes) {
        if (named.has(`${id} ${field}`)) throw this.#no(400, `This asks twice for ${id} to have another ${field}.`)
        named.add(`${id} ${field}`)
        if (field === 'title' && (typeof to !== 'string' || to.trim() === '' || to.length > LONGEST_TITLE)) {
          throw this.#no(400, `A title has 1 to ${String(LONGEST_TITLE)} characters.`)
        }
        let now: JsonValue = (row as unknown as Record<string, JsonValue>)[field] ?? null
        if (field === 'description') now = this.data.descriptions.get(id) ?? ''
        if (field === 'proof_level') now = this.data.levels.get(id) ?? null
        if (field === 'touches') now = this.data.files.get(id) ?? []
        if (field === 'done_means') now = (this.data.lines.get(id) ?? []).map(({ id, text }) => ({ id, text, met: null }))
        if (shown(now) !== shown(from) && shown(now) !== shown(to)) {
          throw this.#no(409, `${id} now has a different ${field}. Nothing was saved. Review the current value before deciding.`, { what: id, field, now, changed: what })
        }
      }
    }
    const events: number[] = []
    for (const { what, changes } of edits) {
      const id = idOf(what)
      for (const { field, to } of changes) {
        const row = this.data.rows.get(id)
        if (!row) continue
        if (field === 'description') this.data.descriptions.set(id, typeof to === 'string' ? to : JSON.stringify(to))
        else if (field === 'proof_level') this.data.levels.set(id, typeof to === 'string' ? to : null)
        else if (field === 'touches' && Array.isArray(to)) this.data.files.set(id, to.filter((file) => typeof file === 'string'))
        else if (field === 'done_means' && Array.isArray(to)) {
          // The course replaces the whole list with new lines. Nobody has proved one yet.
          this.data.lines.set(id, to.map((line, i) => ({
            id: this.at + i + 1, text: (line as { text: string }).text, met_at: null, proof: null, by: null, attachment: null, gone_file: null,
          })))
          this.data.rows.set(id, { ...row, done_means: [0, to.length] })
        } else this.data.rows.set(id, { ...row, [field]: to })
        this.#has(to)
        events.push(this.#event(`issue.${field}`, id, null))
      }
    }
    return events
  }

  view(asked: string): IssueView | undefined {
    const id = this.idNow(asked)
    const row = id && this.data.rows.get(id)
    if (!row) return undefined
    const statusOf = (number: number) => fewBasics.teams[0]?.statuses.find((one) => one.id === number)
    const status = statusOf(row.status)
    // The first two issues are related, also after one of them moves.
    const other = this.data.issueOf.get(row.id) === 1 ? 2 : this.data.issueOf.get(row.id) === 2 ? 1 : 0
    const link = this.data.rows.get(this.data.idOf.get(other) ?? '')
    return {
      status_outside: false, project_outside: false, labels_outside: [], creator_is_person: false,
      id: row.id, team: row.team, title: row.title, description: this.data.descriptions.get(row.id) ?? '', priority: row.priority,
      type: row.type, pulls: [], stuck: null, stuck_at: null, stuck_by: null, estimate: null, starts_on: row.starts_on, began_at: row.began_at, due_on: row.due_on,
      project: row.project, parent: row.parent, claim: row.claim, needs_owner: false, blocked_by: [], attachments: [],
      proof_level: this.data.levels.get(row.id) ?? 'checks', own_proof_level: this.data.levels.get(row.id) ?? null, owner_accepts: false, waiting_check_by: null, outside: row.outside, handoffs: [], asks: [],
      who_checks: { who: 'other_kind', from: 'team', set_for: `the team ${row.team}` },
      waiting: false, named_in: [], named_in_total: 0, related_by_name: 0, branch_name: '', created_by: 'owner', created_at: row.created_at, updated_at: row.updated_at, status_since: row.status_since,
      area: row.area, status: status?.name ?? '', status_kind: status?.kind ?? '', labels: [], owners: [],
      done_means: this.data.lines.get(row.id) ?? [], touches: this.data.files.get(row.id) ?? [],
      comments: this.data.comments.filter(({ issue }) => issue === id).map(({ id: number, body }) => ({
        id: number, body, author: 'owner', author_is_person: false, kind: 'comment', check_mark: null, at: number, outside: false, attachment: null, gone_file: null,
      })),
      links: link ? [{ kind: 'related', issue: link.id, title: link.title, status_outside: false, status_kind: statusOf(link.status)?.kind ?? '', status: statusOf(link.status)?.name ?? '', open: link.status !== 4, outside: false }] : [],
      finished_at: null,
    }
  }

  #look(op: Op): JsonValue {
    if (typeof op !== 'object') return null
    if ('view' in op) {
      const view = this.view(op.view.id)
      if (!view) throw this.#no(404, `There is no ${op.view.id}.`)
      return view
    }
    if (!('window' in op)) return null
    const asked = op.window
    if (asked === 'basics') return { ...fewBasics, prefs: this.data.prefs, at: this.at }
    if (asked === 'drafts') {
      return [...this.data.drafts.values()].sort((one, other) => other.at - one.at)
    }
    if (typeof asked !== 'object') return null
    if ('rows' in asked) {
      const names = 'these' in asked.rows ? asked.rows.these : [...this.data.rows.keys()]
      const rows = names.flatMap((id) => this.data.rows.get(id) ?? [])
      return { rows, gone: names.filter((id) => !this.data.rows.has(id)), at: this.at }
    }
    if ('drafts_named' in asked) {
      const { keys } = asked.drafts_named
      const found = [...this.data.drafts.values()].filter(({ key }) => keys.includes(key))
      return found.sort((one, other) => other.at - one.at)
    }
    if ('has_event' in asked) {
      const { event, at, what } = asked.has_event
      const found = this.data.events[event - 1]
      return found?.when === at && found.kind === what
    }
    if ('history' in asked) {
      const { issue, before, limit } = asked.history
      const lines = this.data.events
        .map((event, i) => ({ ...event, number: i + 1 }))
        .filter(({ number, issue: its, kind }) => kind !== 'draft.set' && number < (before ?? Infinity) && (issue === null || its === issue))
        .reverse()
        .slice(0, limit)
      return lines.map(({ number, when, kind, issue: its }) => ({
        event: number, at: when, by: 'owner', issue: its, what: kind, before: null, after: null, can_undo: false, outside: false,
      }))
    }
    if ('changes_since' in asked) return this.#since(asked.changes_since.at)
    return null
  }

  // ---- For the carriers ----

  fly(net: Net, call: Call, until: AbortSignal): Promise<Reply> {
    return new Promise((resolve, reject) => {
      const flight: Flight = { n: ++this.#flights, net, call, life: this.alive ? this.life : 0, waits: true, resolve, reject }
      net.sent.push(call)
      // The page stops waiting. What it sent may still arrive, and is done then.
      until.addEventListener('abort', () => {
        this.#fail(flight, new Lost('gave up'))
      })
      if (until.aborted) {
        this.#fail(flight, new Lost('gave up'))
        return
      }
      this.flights.push(flight)
    })
  }

  follow(net: Net, at: number, heard: Stream['heard'], until: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.alive || net.stalled) {
        reject(new Lost('nobody there'))
        return
      }
      if (net.key !== this.key) {
        reject(this.#no(401, 'Nonlinear was started again, so this window can’t ask it anything more.'))
        return
      }
      net.follows.push({ life: this.life, from: at })
      const stream: Stream = {
        net, at, heard, first: true,
        end: (why) => {
          if (!this.streams.delete(stream)) return
          if (why) reject(why)
          else resolve()
        },
      }
      this.streams.add(stream)
      until.addEventListener('abort', () => {
        stream.end()
      })
    })
  }
}

/** The way of one window to the server. */
export class Net implements Carrier {
  readonly world: World
  readonly name: string
  readonly key: number
  readonly sent: Call[] = []
  /** Its stream stays open and says nothing, as when the Mac has slept. */
  stalled = false
  /** Whether it got an answer to the last question about the page of an issue that ended, by
      the ID that it asked with. */
  heardOf = new Map<string, boolean>()
  moved = new Map<string, string>()
  lateAfterMove = new Map<string, string>()
  /** The last event that its stream told it of. */
  heardAt = 0
  /** The newest event of which it got rows, which is what it can show. And all events up to
      that one, themselves: other data can have another event under the same number. */
  shownAt = 0
  shown: readonly object[] = []
  /** All events that this window was told of: each answer names the newest one that the data
      has. An answer of other data, which lacks some of them, takes nothing away from that: the
      window still shows what it was shown, until it has found out and loaded everything anew. */
  told: readonly object[] = []
  /** Each time that it asked for the changes: of which start, since which event, and how many
      events that start had when it answered first, and how many calls the world had seen by
      then. `from` is all that the store knew of. */
  follows: { life: number; from: number; there?: number; calls?: number }[] = []

  constructor(world: World, name: string, key: number) {
    this.world = world
    this.name = name
    this.key = key
  }

  call = (call: Call, until: AbortSignal): Promise<Reply> => this.world.fly(this, call, until)
  changes = (at: number, heard: (said: Reply | null) => void, until: AbortSignal): Promise<void> =>
    this.world.follow(this, at, heard, until)
  file: Carrier['file'] = {
    fetch: () => Promise.resolve({ blob: new Blob(['a file']), isWhole: true, size: 6 }),
    send: (file) => Promise.resolve({ sha: '0'.repeat(64), size: file.size }),
  }

  names(): string[] {
    return this.sent.map(({ op }) => callName(op))
  }
}
