import type { Wanted } from '../screens/canvas/into-issues.tsx'
import { elementOf, uniqueNames } from '../screens/canvas/frames.ts'
import { preview, textOn } from '../screens/canvas/hand.ts'
import type { CanvasChange } from '../wire/CanvasChange.ts'
import type { CanvasRow } from '../wire/CanvasRow.ts'
import type { CanvasThing } from '../wire/CanvasThing.ts'
import type { CanvasView } from '../wire/CanvasView.ts'
import type { Draw } from '../wire/Draw.ts'
import type { Drawn } from '../wire/Drawn.ts'
import type { NewNote } from '../wire/NewNote.ts'
import type { CanvasNote } from '../parts/notes/said.ts'
import type { ChangePart } from '../wire/ChangePart.ts'
import type { ScreenPart } from '../wire/ScreenPart.ts'
import type { ScreenView } from '../wire/ScreenView.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'

type Body = Record<string, JsonValue>
const wordsIn = (one: JsonValue | undefined) => (typeof one === 'string' ? one : '')

/** A server for one canvas, made up, by the rules of the core as far as the page can tell: each save is
    one change with a number, an agent that is late is refused, and the owner's hand wins. */
export class CanvasServer {
  readonly row: CanvasRow
  things = new Map<string, CanvasThing>()
  changes: CanvasChange[] = []
  notes: CanvasNote[] = []
  readonly files = new Map<string, Blob>()
  /** Everything that the page sent, for the tests. */
  readonly draws: Draw[] = []
  /** What issues were asked for. */
  readonly filed: Wanted[] = []
  /** Why it says no. */
  says: string | null = null
  #held: (() => void)[] | null = null
  #last = 0
  readonly #before = new Map<number, (CanvasThing | null)[]>()
  readonly #hear: () => void

  constructor(title: string, hear: () => void) {
    this.row = { id: 7, of: { issue: 'TST-14' }, title, change: 0, at: Date.now(), who: [], things: 0, picked: null, picked_issue: null, project: 1, links: [] }
    this.#hear = hear
  }

  pick(picked: CanvasRow['picked']) {
    this.row.picked = picked
    this.row.picked_issue = null
    this.#hear()
  }
  pickBecomes(issue: string) {
    this.row.picked_issue = issue
    this.#hear()
  }

  /** As the core does it, without the styles of the project: this server doesn’t know them. */
  #seePick() {
    const { picked } = this.row
    if (!picked?.kept) {
      delete this.row.picked_now
      return
    }
    const its = [...this.things.values()].find(({ n }) => n === picked.thing)
    const body = (its?.body ?? {}) as { width?: number; height?: number; customData?: { dark?: boolean } }
    const { version, size, dark, change } = picked.kept
    const gone = !its || its.gone
    const was = this.#states.get(change)?.find(({ n }) => n === picked.thing)?.body as Body | undefined
    // Where it lies doesn't count. What lies on it isn't looked at here, only in the core.
    const same = version === undefined ? !its?.screen?.html && ['width', 'height', 'angle', 'text', 'strokeColor', 'backgroundColor', 'strokeWidth', 'opacity'].every((key) => was?.[key] === undefined || was[key] === (body as Body)[key])
      : its?.screen?.version === version && body.width === size[0] && body.height === size[1] && (body.customData?.dark === true) === dark
    this.row.picked_now = { gone, changed: gone || !same, version: gone ? null : its.screen?.version ?? null }
  }

  /** Every state after every change. */
  readonly #states = new Map<number, CanvasThing[]>()
  at(change: number): CanvasView {
    const things = change === 0 ? [] : this.#states.get(change)
    if (!things) throw new Error(`Choose a change from 0 to ${String(this.row.change)}.`)
    return structuredClone({ canvas: { ...this.row, change }, things: things.filter(({ gone }) => !gone), changes: this.changes.filter(({ n }) => n <= change) })
  }
  async bringBack(to: number) {
    await this.#turn()
    // A frame that was filled since stays as it is, as in the core.
    const before = this.at(to).things.filter((one) => one.change !== this.things.get(one.id)?.change && !(this.things.get(one.id)?.screen?.html && !one.screen?.html))
    this.save('owner', this.row.change, `Restored the canvas to just after change ${String(to)}`, before.map((one) => ({ whole: { ...(one.body as Body), id: one.id } })))
    for (const one of before) {
      const now = this.things.get(one.id)
      if (now && one.screen) this.things.set(one.id, { ...now, screen: one.screen })
    }
    this.#hear()
  }

  view(since: number | null = null): CanvasView {
    this.#seePick()
    this.#states.set(this.row.change, [...this.things.values()])
    const things = [...this.things.values()].filter(({ change, gone }) => (since === null ? !gone : change > since))
    return structuredClone({ canvas: this.row, things, changes: this.changes.filter(({ n }) => n > (since ?? 0)) })
  }

  /** While it holds, nobody gets an answer: it is away. */
  hold(holds: boolean) {
    if (holds) this.#held ??= []
    else {
      const all = this.#held ?? []
      this.#held = null
      for (const go of all) go()
    }
  }
  async #turn() {
    await new Promise((done) => { setTimeout(done, 20) })
    if (this.#held) await new Promise<void>((go) => { this.#held?.push(go) })
    if (this.says !== null) throw new Error(this.says)
  }

  async draw(draw: Draw): Promise<Drawn> {
    this.draws.push(structuredClone(draw))
    await this.#turn()
    return this.save('owner', draw.seen, draw.say, draw.steps)
  }

  save(by: string, seen: number, say: string, steps: Draw['steps'], undoes: number | null = null): Drawn {
    this.#states.set(this.row.change, [...this.things.values()])
    const change = this.row.change + 1
    const overtook: Drawn['overtook'] = []
    const before: (CanvasThing | null)[] = []
    const next: CanvasThing[] = steps.map((step) => {
      const body = 'whole' in step ? step.whole as Body : 'add' in step ? step.add as Body : null
      const id = body ? wordsIn(body['id']) : ('change' in step ? step.change.thing : 'remove' in step ? step.remove.thing : '')
      const old = this.things.get(id)
      if (!body && (!old || old.gone)) throw new Error('That shape was removed. Refresh the canvas.')
      if (old && old.change > seen) {
        if (by !== 'owner') throw new Error('Someone changed that shape since.')
        overtook.push({ thing: old.n, name: old.name, by: old.by, change: old.change })
      }
      before.push(old ?? null)
      const now: Body = body ?? { ...(old?.body as Body), ...('change' in step ? step.change.to as Body : {}) }
      if (now['type'] === 'image' && !this.files.has(wordsIn(now['fileId']))) throw new Error('Use the hash of an uploaded picture as the image’s fileId.')
      const name = wordsIn(now['name'])
      if (name !== '' && [...this.things.values()].some((one) => !one.gone && one.id !== id && one.name.toLowerCase() === name.toLowerCase())) throw new Error('Another shape already uses that name. Choose another.')
      return {
        ...(old?.screen && { screen: old.screen }),
        id, n: old?.n ?? ++this.#last, name, by, change, gone: 'remove' in step, whole: 'whole' in step || (old?.whole ?? false),
        body: { ...now, version: Number((old?.body as Body | undefined)?.['version'] ?? 0) + 1, versionNonce: change },
      }
    })
    for (const thing of next) this.things.set(thing.id, thing)
    this.row.change = change
    this.#before.set(change, before)
    this.changes = [...this.changes, { n: change, event: 100 + change, at: Date.now(), by, say, note: null, undoes, things: next.map(({ n }) => n), stays: say.startsWith('Asked for') }]
    this.#hear()
    return { change, event: 100 + change, things: next.map(({ n }) => n), overtook }
  }

  /** Every version of every screen, by its number. */
  readonly #pages = new Map<number, { thing: number; version: number; change: number; by: string; html: string; parts: ScreenPart[] }>()

  /** What the core does with a screen, without its cleaning: so a test can hand the page a bad one. `parts`:
      what can be pointed at, by the path from the body. */
  putScreen(by: string, name: string, html: string, parts: readonly (Pick<ScreenPart, 'path' | 'role'> & Partial<ScreenPart>)[], at = { x: 0, y: 0, w: 390, h: 700 }) {
    const old = [...this.things.values()].find((one) => !one.gone && one.name.toLowerCase() === name.toLowerCase())
    const id = old?.id ?? `screen ${name}`
    const { change } = old ? this.save(by, this.row.change, `Made a new version of ${name}`, [{ change: { thing: id, to: {} } }]) : this.save(by, this.row.change, `Added the screen ${name}`, [{ add: { type: 'frame', id, name, x: at.x, y: at.y, width: at.w, height: at.h } }])
    const thing = this.things.get(id)
    if (!thing) return change
    const [number, version] = [this.#pages.size + 1, (old?.screen?.version ?? 0) + 1]
    this.#pages.set(number, { thing: thing.n, version, change, by, html, parts: parts.map((part) => ({ name: null, id: null, text: '', at: { x: 0, y: 0, w: 0, h: 0 }, hidden: false, ...part })) })
    // A small change by the owner leaves it the agent's design.
    this.things.set(id, { ...thing, screen: { html: number, version, by: by === 'owner' ? old?.screen?.by ?? by : by, waits_for: null } })
    this.#hear()
    return change
  }
  screen(thing: number, wanted?: number, beside?: readonly [number, number]): Promise<ScreenView> {
    return Promise.resolve().then(() => {
      const view = this.#screen(thing, wanted)
      if (!beside) return view
      // By the name alone, or by the place. The core looks closer.
      const other = this.#screen(...beside).parts
      return { ...view, beside: view.parts.map((part) => other.find((one) => (part.name === null ? one.path === part.path && one.name === null : one.name === part.name))?.path ?? null) }
    })
  }
  #screen(thing: number, wanted?: number): ScreenView {
    const its = [...this.things.values()].find(({ n }) => n === thing)
    const page = wanted === undefined ? this.#pages.get(its?.screen?.html ?? 0) : [...this.#pages.values()].find((one) => one.thing === thing && one.version === wanted)
    if (!its || !page) throw new Error('That screen isn’t on this canvas.')
    const versions = [...this.#pages.values()].filter((one) => one.thing === thing).map(({ version, by, change }) => ({ version, by, change, at: Date.now() }))
    const { width = 390, height = 844, customData } = its.body as { width?: number; height?: number; customData?: { dark?: boolean } }
    return { thing, name: its.name, change: this.row.change, version: page.version, html: page.html, parts: page.parts, versions, stood: { size: [width, height], dark: customData?.dark === true } }
  }
  async screenBack(thing: number, version: number, seen: number) {
    await this.#turn()
    const page = [...this.#pages.values()].find((one) => one.thing === thing && one.version === version)
    const its = [...this.things.values()].find(({ n }) => n === thing)
    if (!its || !page) throw new Error('That screen isn’t on this canvas.')
    if (its.screen?.version !== seen) throw new Error('The screen changed. Review the current version before trying again.')
    this.putScreen('owner', its.name, page.html, page.parts)
    return { version: this.things.get(its.id)?.screen?.version ?? 0 }
  }
  async askOpinions(asks: readonly { who: string; text: string }[], { spot, picture }: { spot: CanvasNote['pin']['canvas']['spot']; picture: string | null }) {
    await this.#turn()
    for (const { who, text } of asks) {
      const id = (this.notes.at(-1)?.id ?? 0) + 1
      this.notes = [...this.notes, { id, pin: { canvas: { canvas: 7, spot } }, body: text, for_who: who, picture, found: 'sure', state: 'open', author: 'owner', at: Date.now(), replies: [], seen_by: [], issue: null }]
    }
    this.#hear()
  }
  async changePart({ thing, version, edits }: Omit<ChangePart, 'canvas'>) {
    await this.#turn()
    // No other save can come between reading the current version and putting the result.
    const current = this.#screen(thing)
    const base = version === current.version ? current : this.#screen(thing, version)
    const parse = (page: ScreenView) => new DOMParser().parseFromString(page.html, 'text/html')
    const before = parse(base)
    const latest = version === current.version ? before : parse(current)
    // Rebind only by a unique name. As in the core, a stale move stays on
    // its original version rather than crossing a different sibling.
    const rebound = latest === before ? edits : edits.map((edit) => {
      const { name, path, to } = edit
      const [part, twice] = current.parts.filter((one) => one.name === name)
      if (!part || twice || 'arrange' in to || part.role !== base.parts.find((one) => one.path === path)?.role) return null
      const a = elementOf(before, path)
      const b = elementOf(latest, part.path)
      if (!a || !b || a.localName !== b.localName || uniqueNames(before).get(name) !== a || uniqueNames(latest).get(name) !== b) return null
      const value = (el: Element) => {
        if ('text' in to) return textOn(el)
        if ('picture' in to) return el.getAttribute('src')
        if ('go' in to) {
          const go = el.getAttribute('data-go')
          return go === '' ? null : go
        }
        const property = 'style' in to ? to.style.property : 'hidden' in to ? 'display' : 'background' in to ? 'background' : 'color'
        const { style } = el as HTMLElement
        return Array.from(style).filter((key) => key === property || key.startsWith(property + '-'))
          .map((key) => [key, style.getPropertyValue(key), style.getPropertyPriority(key)].join(':')).join(';')
      }
      return value(a) === value(b) ? { ...edit, path: part.path } : null
    })
    const separate = rebound.includes(null)
    const [page, doc] = separate ? [base, before] : [current, latest]
    const original = doc.documentElement.outerHTML
    const parts = page.parts.map((part) => ({ ...part }))
    preview(doc, separate ? edits : rebound.filter((one) => one !== null), parts)
    const html = doc.documentElement.outerHTML
    if (original === html) return null
    this.putScreen('owner', page.name, html, parts)
    return { version: current.version + 1, ...(separate && { separate: current.version }) }
  }
  async askScreens({ text = 'A screen', who, size: [w, h] }: { text?: string; who: readonly string[]; size: readonly [number, number] }) {
    await this.#turn()
    const things: number[] = []
    for (const name of who) {
      const all = [...this.things.values()].filter(({ gone }) => !gone)
      const id = `asked ${String(this.#last + 1)}`
      let x = 0
      const taken = new Set<string>()
      for (const thing of all) {
        const { x: left, width } = thing.body as Record<string, number>
        x = Math.max(x, (left ?? 0) + (width ?? 0) + 80)
        taken.add(thing.name.trim().toLowerCase())
      }
      let version = 1
      const letter = () => String.fromCharCode(64 + version)
      while (taken.has(`alternative ${letter().toLowerCase()}`)) version++
      this.save('owner', this.row.change, 'Asked for a screen', [{ add: { type: 'frame', id, name: `Alternative ${letter()}`, x, y: 60, width: w, height: h } }])
      const thing = this.things.get(id)
      if (thing) things.push(thing.n)
      if (thing) this.things.set(id, { ...thing, screen: { html: null, version: 0, by: null, waits_for: name, since: Date.now(), request: (this.notes.at(-1)?.id ?? 0) + 1 } })
      // The note comes in the same change, and that can’t be undone.
      const [n, at] = [this.row.change, Date.now()]
      this.changes = this.changes.map((one) => (one.n === n ? { ...one, at, stays: true } : one))
      const spot = { change: n, mark: { box: { x, y: 60, w, h } }, on: [{ thing: thing?.n ?? 0, within: { x: 0, y: 0, w: 1, h: 1 } }] }
      this.notes = [...this.notes, { id: (this.notes.at(-1)?.id ?? 0) + 1, pin: { canvas: { canvas: 7, spot } }, body: text, for_who: name, picture: null, found: 'sure', state: 'open', author: 'owner', at, replies: [], seen_by: [], issue: null }]
    }
    this.#hear()
    return { things }
  }

  /** `null`: nobody makes it anymore, and why. */
  waitsFor(n: number, who: string | null, why = '') {
    const thing = [...this.things.values()].find((one) => one.n === n)
    if (!thing?.screen) return
    const { waits_for: before, request } = thing.screen
    this.things.set(thing.id, { ...thing, screen: { html: null, version: 0, by: null, waits_for: who, ...(request !== undefined && { request }), ...(who === null ? { ended: { who: before ?? '', by: 'owner', why } } : { since: Date.now() }) } })
    this.#hear()
  }

  takeBack(n: number) {
    const before = this.#before.get(n) ?? []
    const [was] = this.changes.filter((one) => one.n === n)
    const steps: Draw['steps'] = (was?.things ?? []).flatMap((thing, i): Draw['steps'] => {
      const old = before[i]
      const now = [...this.things.values()].find((one) => one.n === thing)
      return !now ? [] : old && !old.gone ? [{ whole: { ...(old.body as Body), id: old.id } }] : now.gone ? [] : [{ remove: { thing: now.id } }]
    })
    this.save('owner', this.row.change, '', steps, n)
  }

  async addFile(file: Blob): Promise<string> {
    await this.#turn()
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))
    const sha = [...bytes].map((one) => one.toString(16).padStart(2, '0')).join('')
    this.files.set(sha, file)
    return sha
  }

  async note(note: NewNote, author = 'owner'): Promise<number> {
    if (author === 'owner') await this.#turn()
    const id = (this.notes.at(-1)?.id ?? 0) + 1
    if (!('canvas' in note.pin)) throw new Error('This server has only a canvas.')
    this.notes = [...this.notes, { id, ...note, pin: note.pin, for_who: note.for_who ?? 'agent-a', found: 'sure', state: 'open', author, at: Date.now(), replies: [], seen_by: [], issue: null }]
    this.#hear()
    return id
  }
  changeNote(id: number, to: (note: CanvasNote) => Partial<CanvasNote> | null) {
    this.notes = this.notes.flatMap((note) => {
      if (note.id !== id) return [note]
      const now = to(note)
      return now ? [{ ...note, ...now }] : []
    })
    this.#hear()
  }
  async reply(id: number, author: string, body: string, did = false, change: string | null = null) {
    if (author === 'owner') await this.#turn()
    this.changeNote(id, ({ replies }) => ({ state: did ? 'did' : 'open', replies: [...replies, { id: replies.length + 1, author, body, change_ref: change, at: Date.now() }] }))
  }
  async settle(id: number, settled: boolean) {
    await this.#turn()
    this.changeNote(id, () => ({ state: settled ? 'settled' : 'open' }))
  }
}

/** A sketch of the owner's, and what an agent made of it. */
export function fill(server: CanvasServer) {
  const text = (id: string, x: number, y: number, words: string, more: Body = {}): Body => ({ type: 'text', id, x, y, text: words, fontSize: 20, ...more })
  const add = (by: string, say: string, all: Body[]) => server.save(by, server.row.change, say, all.map((one) => ({ add: one })))
  add('owner', 'Drew a phone', [
    { type: 'rectangle', id: 'phone', name: 'My idea', x: 40, y: 60, width: 210, height: 400, roundness: { type: 3 }, strokeWidth: 2 },
    text('title', 70, 90, 'It asks me'),
    { type: 'rectangle', id: 'yes', x: 65, y: 250, width: 160, height: 60, label: 'yes', roundness: { type: 3 } },
    { type: 'rectangle', id: 'no', x: 65, y: 330, width: 160, height: 60, label: 'no', roundness: { type: 3 } },
  ])
  add('owner', 'Wrote “big enough for my thumb!”', [text('thumb', 60, 480, 'big enough for my thumb!')])
  add('agent-a', 'Added the steps after an answer', [
    { type: 'rectangle', id: 'answer', name: 'Answer', x: 380, y: 90, width: 170, height: 70, label: 'Answer' },
    { type: 'diamond', id: 'sure', name: 'Sure?', x: 375, y: 230, width: 180, height: 110, label: 'Sure?' },
    { type: 'ellipse', id: 'saved', name: 'Saved', x: 380, y: 410, width: 170, height: 80, label: 'Saved' },
    { type: 'arrow', id: 'a1', x: 465, y: 165, width: 0, height: 60, start: 'answer', end: 'sure' },
    { type: 'arrow', id: 'a2', x: 465, y: 345, width: 0, height: 60, start: 'sure', end: 'saved' },
  ])
  add('agent-a', 'Added a screen with two big buttons', [
    { type: 'frame', id: 'screen', name: 'Two big buttons', x: 640, y: 60, width: 220, height: 440 },
    text('clock', 700, 100, '2:47', { fontSize: 36 }),
    { type: 'rectangle', id: 'keep', name: 'Keep them', x: 660, y: 240, width: 180, height: 70, label: 'Keep them' },
    { type: 'rectangle', id: 'drop', name: 'Remove them', x: 660, y: 330, width: 180, height: 70, label: 'Remove them' },
  ])
  const pin = (n: number, mark: CanvasNote['pin']['canvas']['spot']['mark'], within = { x: 0.5, y: 0.5, w: 0, h: 0 }): CanvasNote['pin'] => ({ canvas: { canvas: 7, spot: { change: 3, mark, on: [{ thing: n, within }] } } })
  const began = Date.now()
  server.notes = [
    { id: 1, pin: pin(6, { box: { x: 372, y: 82, w: 186, h: 86 } }, { x: 0, y: 0, w: 1, h: 1 }), found: 'sure', state: 'did', body: 'Say who asked first. Then I know if it’s urgent.', author: 'owner', at: began - 9 * 60_000, for_who: 'agent-a', replies: [{ id: 1, author: 'agent-a', body: 'The first line names them now.', change_ref: '3', at: began - 60_000 }], seen_by: [{ who: 'agent-a', reply: null, at: began }], picture: null, issue: null },
    { id: 2, pin: pin(4, { point: { x: 145, y: 360 } }), found: 'sure', state: 'open', body: 'Is this one easy to press by accident?', author: 'owner', at: began - 5 * 60_000, for_who: 'agent-a', replies: [], seen_by: [{ who: 'agent-a', reply: null, at: began }], picture: null, issue: null },
    { id: 3, pin: pin(99, { point: { x: 300, y: 200 } }), found: 'lost', state: 'open', body: 'Keep this free.', author: 'owner', at: began - 50 * 60_000, for_who: 'agent-b', replies: [], seen_by: [], picture: null, issue: null },
  ]
}

/* eslint-disable no-restricted-syntax -- a design that an agent made, with colors of its own */
const PHONE = `<!DOCTYPE html><html><head><style>
  body { margin: 0; height: 100vh; font: 16px/1.4 var(--font-text, -apple-system, sans-serif); background: linear-gradient(#42607c, #2a3352); color: #fff; }
  main { display: flex; flex-direction: column; gap: 14px; padding: 40px 18px; text-align: center; }
  h1 { margin: 0; font-size: 58px; }
  section { display: flex; flex-direction: column; gap: 10px; padding: 18px; border-radius: var(--corner-card, 18px); background: #fff; color: #1f2328; text-align: left; }
  button { padding: 14px; border: 1px solid #cdd3d8; border-radius: 10px; background: #fff; font: inherit; font-weight: 600; }
  .main { border: 0; background: var(--accent, #2c4a86); color: #fff; }
</style></head><body><main><p>Saturday, December 26</p><h1 data-name="clock">2:47</h1><section data-name="question"><p>Keep answered questions for a day?</p><button data-name="keep" class="main">Keep them</button><button data-name="remove">Remove them</button></section></main></body></html>`
/** Two screens that are HTML, by two agents, and one that waits. */
export function fillScreens(server: CanvasServer) {
  const parts = [
    { path: '0', role: 'main' }, { path: '0/0', role: 'text', text: 'Saturday, December 26' }, { path: '0/1', role: 'heading', name: 'clock', text: '2:47' }, { path: '0/2', role: 'section', name: 'question' },
    { path: '0/2/0', role: 'text', text: 'Keep answered questions for a day?' }, { path: '0/2/1', role: 'button', name: 'keep', text: 'Keep them' }, { path: '0/2/2', role: 'button', name: 'remove', text: 'Remove them' },
  ]
  server.putScreen('agent-a', 'Two big buttons', PHONE, parts, { x: 0, y: 60, w: 390, h: 700 })
  server.putScreen('agent-b', 'Calm', PHONE.replace('#42607c, #2a3352', '#3f6f5e, #203a35'), parts, { x: 470, y: 60, w: 390, h: 700 })
}
