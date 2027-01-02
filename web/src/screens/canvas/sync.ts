import type { CanvasStep } from '../../wire/CanvasStep.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { Draw } from '../../wire/Draw.ts'
import type { Drawn } from '../../wire/Drawn.ts'
import type { Overtaken } from '../../wire/Overtaken.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { nameKey } from '../files/kinds.ts'
import { saidOf } from './said.ts'

// What was drawn here goes to the server, and what others drew comes from there. Nothing drawn here is
// ever replaced before the server has it, and nothing moves under the hand.
//
// The numbers of the server's changes say what is newer. Excalidraw has a number of its own on each
// shape, `version`, and its `reconcileElements` goes by that. It counts every step of a drag, and the
// server counts one for each change it saves, so an agent's later change would look older and be lost.

/** One shape as it is drawn. Excalidraw changes these in place. */
export interface Shape {
  readonly id: string
  readonly type: string
  readonly version: number
  readonly versionNonce: number
  readonly isDeleted: boolean
  readonly index: string | null
  readonly [more: string]: unknown
}

/** The drawing itself, as far as this needs it. */
export interface Board {
  /** All shapes in their order, with those that were taken away. */
  shapes: () => readonly Shape[]
  /** Puts these in. An undo here never takes them back. */
  put: (shapes: readonly Shape[]) => void
  /** The full shapes for these things: a short one that an agent wrote can become several. */
  whole: (things: readonly CanvasThing[], shapes: readonly Shape[], all: readonly CanvasThing[]) => Shape[]
  /** `hand`: a stroke or a drag is going on. `words`: somebody types in a text. */
  busy: () => 'hand' | 'words' | null
}

/** Where it is saved. */
export interface Server {
  draw: (draw: Draw) => Promise<Drawn>
}

/** Who hears of it. */
export interface Tell {
  /** The server has it. `said`: what was done, in one sentence. */
  drawn: (drawn: Drawn, said: string) => void
  /** Agents had changed the same things, and what was drawn here counts now. */
  overtook: (things: readonly Overtaken[], event: number) => void
}

export interface State {
  /** How many things here aren't saved yet. */
  unsaved: number
  /** Why the server didn't take them. */
  refused: string | null
}

interface Known {
  version: number
  versionNonce: number
  /** Everything about it that counts, to see whether it was really changed. */
  content: string
  /** The number of the server's change that this is from. 0: the server has no such thing. */
  change: number
  gone: boolean
  /** An agent wrote it in short or replaced its label. Save its rendered words with it. */
  isShort: boolean
}

/** How long somebody stops typing before their words are saved. */
export const TYPING = 1_000
/** The shapes that the server takes. Whatever else is pasted doesn't come in. */
const types: ReadonlySet<string> = new Set(['rectangle', 'ellipse', 'diamond', 'text', 'line', 'arrow', 'frame', 'freedraw', 'image'])
export const isKnown = (type: string) => types.has(type)

/** What Excalidraw notes for itself, or what no canvas has. */
const own: ReadonlySet<string> = new Set(['version', 'versionNonce', 'updated', 'isDeleted', 'label', 'link'])
/** What the server keeps of a shape. */
export function kept(shape: Shape): Record<string, unknown> {
  const its: Record<string, unknown> = Object.fromEntries(Object.entries(shape).filter(([field]) => !own.has(field)))
  if (typeof its['name'] !== 'string' || its['name'].trim() === '') delete its['name']
  // Pictures of others are looked up by their hash, so nobody has to say that one has arrived.
  if (shape.type === 'image') its['status'] = 'saved'
  return its
}
const contentOf = (shape: Shape) => JSON.stringify(kept(shape))
/** Something that isn't finished: a text without a word, or a picture that the server doesn't have yet. Once
    it does, its file has the name that the server gave it, and no other. */
const isNothingYet = ({ type, text, fileId }: Shape) =>
  (type === 'text' && (typeof text !== 'string' || text.trim() === '')) || (type === 'image' && !(typeof fileId === 'string' && /^[0-9a-f]{64}$/.test(fileId)))

const NOTHING: State = { unsaved: 0, refused: null }

export class Sync {
  readonly #canvas: number
  readonly #server: Server
  readonly #tell: Tell
  #board: Board | null = null
  readonly #known = new Map<string, Known>()
  /** The newest of each thing, as the server said it. */
  readonly #things = new Map<string, CanvasThing>()
  /** The last change of the server's that was taken in. */
  #seen = 0
  /** The last change that was made here. The server's news of it can still be on the way. */
  #mine = 0
  /** What waits to be sent, and what is on its way. */
  #next = new Map<string, CanvasStep>()
  #going: Map<string, CanvasStep> | null = null
  #refused: string | null = null
  #typing: ReturnType<typeof setTimeout> | undefined
  #state = NOTHING
  #list: readonly CanvasThing[] | undefined
  readonly #names = new Map<string, string>()
  readonly #listeners = new Set<() => void>()

  constructor(canvas: number, server: Server, tell: Tell) {
    this.#canvas = canvas
    this.#server = server
    this.#tell = tell
  }

  readonly state = (): State => this.#state
  /** The last change of the server's that is on the drawing, or waits for the hand. */
  readonly seen = (): number => this.#seen
  readonly subscribe = (tell: () => void) => {
    this.#listeners.add(tell)
    return () => {
      this.#listeners.delete(tell)
    }
  }

  /** The things as they are now, with those that others drew and that wait for the hand. */
  readonly things = (): readonly CanvasThing[] => {
    this.#list ??= [...this.#things.values()].filter(({ gone }) => !gone).map((thing) => {
      const name = this.#names.get(thing.id)
      return name === undefined ? thing : { ...thing, name }
    })
    return this.#list
  }

  /** The drawing is there, with what the server has. What wasn't saved yet the last time comes on top. */
  open(board: Board, things: readonly CanvasThing[], change: number) {
    this.#board = board
    this.#seen = Math.max(this.#seen, change)
    this.#known.clear()
    // Whatever was deleted since the canvas was open the last time isn't among `things`.
    this.#list = undefined
    this.#names.clear()
    this.#things.clear()
    const inOrder = things.toSorted((one, other) => one.n - other.n)
    for (const thing of inOrder) this.#things.set(thing.id, thing)
    this.#apply(inOrder)
    for (const [id, step] of this.#next) if (!('whole' in step) && !this.#things.has(id) && this.#going?.has(id) !== true) this.#next.delete(id)
    if (this.#next.size === 0) this.#refused = null
    this.#replay()
    this.#say()
  }

  #replay() {
    const board = this.#board
    if (!board) return
    // Of one that was drawn on while it was on its way, the later one counts.
    const mine = new Map([...(this.#going ?? []), ...this.#next])
    if (mine.size === 0) return
    const there = new Map(board.shapes().map((shape) => [shape.id, shape]))
    const over: Shape[] = []
    for (const [id, step] of mine) {
      const was = there.get(id)
      const name = 'change' in step ? (step.change.to as { name: string }).name : 'whole' in step ? (step.whole as { name?: string }).name : undefined
      if (name !== undefined) this.#names.set(id, name)
      if ('change' in step && was?.type === 'frame') over.push({ ...was, name: name || null, version: was.version + 1 })
      if ('whole' in step) over.push({ ...(step.whole as unknown as Shape), version: (there.get(id)?.version ?? 0) + 1, versionNonce: 1, isDeleted: false })
      else if ('remove' in step) {
        if (was) over.push({ ...was, version: was.version + 1, isDeleted: true })
      }
    }
    this.#list = undefined
    board.put(over)
    const put = new Map(board.shapes().map((shape) => [shape.id, shape]))
    for (const { id } of over) {
      const shape = put.get(id)
      const known = this.#known.get(id)
      const step = mine.get(id)
      if (shape && step) this.#keep(shape, known?.change ?? 0, known?.isShort === true && 'change' in step)
    }
  }

  /** The drawing goes away. What was drawn still gets saved. */
  close(board: Board) {
    if (this.#board !== board) return
    // A canvas moved to Trash during a drag won't get a pointerup.
    this.flush()
    this.#board = null
  }

  /** Something may have changed on the drawing. Excalidraw says so at each picture it draws. */
  readonly changed = () => {
    const busy = this.#board?.busy() ?? null
    if (busy === 'hand') return
    if (busy === 'words') {
      clearTimeout(this.#typing)
      this.#typing = setTimeout(this.flush, TYPING)
      this.#say()
      return
    }
    this.flush()
  }

  /** The window can close in the middle of a text, a stroke or a drag.
      Save what is there, but don't move anything under the hand. */
  readonly flush = () => {
    if (!this.#board) return
    clearTimeout(this.#typing)
    this.#typing = undefined
    if (this.#look()) this.#refused = null
    if (this.#board.busy() !== 'hand') this.#takeWaiting()
    this.#send()
    this.#say()
  }

  /** The server chooses free names and places for new screens from the saved drawing. */
  saved(): Promise<void> {
    this.flush()
    return new Promise((resolve, reject) => {
      const check = () => {
        const { unsaved, refused } = this.state()
        if (unsaved && refused === null) return
        stop()
        if (refused !== null) reject(new Error(refused))
        else resolve()
      }
      const stop = this.subscribe(check)
      check()
    })
  }

  /** The change with which everything that is drawn here now is saved. Whatever others draw after that isn't in it. */
  async savedAs(): Promise<number> {
    const seen = this.#seen
    await this.saved()
    return Math.max(seen, this.#mine)
  }

  /** Keep a touch-up out of the drawing and its retry queue until the store accepts it. */
  async replacePicture(shape: Shape, was: string) {
    const old = this.#things.get(shape.id)
    if (!old || old.gone) throw new Error('This picture was deleted from the canvas meanwhile. Choose “Save as a copy” to keep your changes.')
    const body = kept(shape)
    if (old.name) body['name'] = old.name
    const whole = body as JsonValue
    const steps = [{ whole }]
    const say = saidOf(steps, () => old)
    const drawn = await this.#server.draw({ canvas: this.#canvas, seen: this.#seen, say, steps, note: null, picture_was: was })
    this.#drawn(drawn, say)
    this.take([{ ...old, body: whole, whole: true, by: 'owner', change: drawn.change }], this.#seen)
  }

  /** Only a refused save can be discarded. Keep its steps for Undo. */
  readonly drop = (): (() => string | undefined) => {
    const refused = this.#refused
    if (refused === null || this.#going || this.#typing) return () => undefined
    const steps = this.#next
    this.#next = new Map()
    this.#refused = null
    this.#names.clear()
    this.#list = undefined
    const board = this.#board
    if (board) {
      const added = board.shapes().filter(({ id }) => steps.has(id) && !this.#things.has(id))
      board.put(added.map((shape) => ({ ...shape, isDeleted: true, version: shape.version + 1 })))
      for (const { id } of added) this.#known.delete(id)
      this.#apply([...this.#things.values()].filter(({ id }) => steps.has(id)))
    }
    this.#say()
    const seen = this.#seen
    const empty = this.#next
    return () => {
      if (this.#seen !== seen || this.#next !== empty || empty.size || this.#typing) return 'The drawing has changed. Undo is no longer available.'
      this.#next = steps
      this.#refused = refused
      this.#replay()
      this.#say()
      return undefined
    }
  }

  /** Tries once more what the server didn't take. */
  readonly again = () => {
    this.#refused = null
    this.#send()
    this.#say()
  }

  /** What others drew since. A thing that is under the hand or not saved yet waits. */
  take(things: readonly CanvasThing[], change: number) {
    for (const thing of things) {
      const has = this.#things.get(thing.id)
      if (!has || thing.change >= has.change) {
        this.#list = undefined
        this.#things.set(thing.id, thing)
        if (!this.#next.has(thing.id) && !this.#going?.has(thing.id)) this.#names.delete(thing.id)
      }
    }
    const isNew = change > this.#seen
    this.#seen = Math.max(this.#seen, change)
    if (this.#board?.busy() === null) this.#takeWaiting()
    // An agent may just have taken away what the server said no about.
    if (isNew && this.#refused !== null) this.again()
  }

  #takeWaiting() {
    const board = this.#board
    if (!board) return
    const mine = new Set([...this.#next.keys(), ...(this.#going?.keys() ?? [])])
    for (const shape of board.shapes()) if (this.#isChanged(shape)) mine.add(shape.id)
    const news = [...this.#things.values()].filter(({ id, change }) => change > (this.#known.get(id)?.change ?? 0) && !mine.has(id))
    if (news.length > 0) this.#apply(news.sort((one, other) => one.n - other.n), mine)
  }

  #isChanged(shape: Shape): boolean {
    const known = this.#known.get(shape.id)
    if (!known) return !shape.isDeleted && !isNothingYet(shape)
    if (known.version === shape.version && known.versionNonce === shape.versionNonce) return false
    return known.gone !== shape.isDeleted || (!shape.isDeleted && known.content !== contentOf(shape))
  }

  #apply(things: readonly CanvasThing[], mine = new Set<string>()) {
    const board = this.#board
    if (!board) return
    const there = new Map(board.shapes().map((shape) => [shape.id, shape]))
    const [gone, here] = [things.filter((one) => one.gone), things.filter((one) => !one.gone)]
    const removed = new Set(gone.map(({ id }) => id))
    const away = board.shapes().filter(({ id, containerId, isDeleted }) => !isDeleted && !mine.has(id) &&
      (removed.has(id) || (typeof containerId === 'string' && removed.has(containerId) && !this.#things.has(id))))
    const changed = new Set(things.map(({ id }) => id))
    // A new shape may take the temporary ID of a box's words. Lay them out again under a free ID.
    for (const { id } of here) {
      const box = there.get(id)?.['containerId']
      if (typeof box !== 'string' || changed.has(box) || mine.has(box) || this.#known.get(id)?.change !== 0) continue
      const parent = this.#things.get(box)
      if (parent && !parent.gone) {
        here.push(parent)
        changed.add(box)
      }
    }
    // Bring the saved text along when its box changes, disappears or comes back.
    for (const thing of this.#things.values()) {
      const box = (thing.body as { containerId?: string }).containerId
      if (box && changed.has(box) && !changed.has(thing.id) && !thing.gone && !mine.has(thing.id)) here.push(thing)
    }
    const whole = board.whole(here, board.shapes().filter(({ id }) => !removed.has(id)), [...this.#things.values()]).filter(({ id }) => !mine.has(id))
    const next = (shape: Shape): Shape => ({ ...shape, version: Math.max(shape.version, there.get(shape.id)?.version ?? 0) + 1 })
    board.put([...away.map((shape) => next({ ...shape, isDeleted: true })), ...whole.map(next)])
    const changes = new Map([...here, ...gone].map((thing) => [thing.id, thing]))
    // Whatever else moved with it, such as the place in the order, was done by no hand either.
    const put = new Set(whole.map(({ id }) => id))
    for (const shape of board.shapes()) {
      const [thing, known] = [changes.get(shape.id), this.#known.get(shape.id)]
      if (thing) this.#keep(shape, thing.change, !thing.whole || (thing.body as { label?: unknown }).label !== undefined)
      else if (!mine.has(shape.id) && (known || put.has(shape.id))) this.#keep(shape, known?.change ?? 0, known?.isShort ?? false)
    }
    for (const { id, change } of gone) if (!this.#known.has(id)) this.#known.set(id, { version: 0, versionNonce: 0, content: '', change, gone: true, isShort: false })
  }

  /** Remembers how a shape is now, as the state that the server has or gets. */
  #keep(shape: Shape, change: number, isShort: boolean) {
    const { id, version, versionNonce, isDeleted } = shape
    const was = this.#known.get(id)
    const isSame = was?.version === version && was.versionNonce === versionNonce
    this.#known.set(id, { version, versionNonce, content: isSame ? was.content : contentOf(shape), change, gone: isDeleted, isShort })
  }
  #note(id: string, change: number, isShort: boolean) {
    const shape = this.#board?.shapes().find((one) => one.id === id)
    if (shape) this.#keep(shape, change, isShort)
  }

  /** Looks for what was drawn here, and says whether there was anything. */
  #look(): boolean {
    const board = this.#board
    if (!board) return false
    const shapes = board.shapes()
    const strange = shapes.filter((shape) => !shape.isDeleted && !types.has(shape.type))
    if (strange.length > 0) board.put(strange.map((shape) => ({ ...shape, version: shape.version + 1, isDeleted: true })))
    const changed = shapes.filter((shape) => types.has(shape.type) && this.#isChanged(shape) && !(isNothingYet(shape) && !shape.isDeleted))
    if (!changed.length) return false
    const byId = new Map(shapes.map((shape) => [shape.id, shape]))
    const inside = new Map(shapes.flatMap((shape) => {
      const id = shape['containerId']
      return typeof id === 'string' ? [[id, shape] as const] : []
    }))
    const all = new Map(changed.map((shape) => [shape.id, shape]))
    // A box that an agent wrote in short is saved whole from now on, so its words have to go along.
    for (const shape of changed) {
      const { id, containerId } = shape
      const short = this.#known.get(id)?.isShort === true
      const label = short ? inside.get(id) : undefined
      if (label) all.set(label.id, label)
      const box = typeof containerId === 'string' ? byId.get(containerId) : undefined
      if (box && this.#known.get(box.id)?.isShort === true) all.set(box.id, box)
    }
    const names = new Map(this.things().map(({ id, name }) => [nameKey(name), id]))
    // What the server doesn't have yet has its name as well.
    for (const [id, step] of [...(this.#going ?? []), ...this.#next]) {
      const name = 'whole' in step ? (step.whole as { name?: string }).name : undefined
      if (name !== undefined) names.set(nameKey(name), id)
    }
    for (const [id, shape] of all) {
      const known = this.#known.get(id)
      if (shape.isDeleted) {
        const isThere = (known?.change ?? 0) > 0 || this.#going?.has(id) === true
        if (isThere) this.#next.set(id, { remove: { thing: id } })
        else this.#next.delete(id)
      } else {
        const body = kept(shape)
        const name = shape.type === 'frame' ? (typeof body['name'] === 'string' ? body['name'] : '') : (this.#names.get(id) ?? this.#things.get(id)?.name ?? '')
        const key = nameKey(name)
        const taken = names.get(key)
        // A copy has the name of what it was made from, and a name is there once.
        if (name === '' || (taken !== undefined && taken !== id)) delete body['name']
        else {
          body['name'] = name
          names.set(key, id)
        }
        this.#next.set(id, { whole: body as JsonValue })
      }
      this.#keep(shape, known?.change ?? 0, false)
    }
    return all.size > 0
  }

  /** Changes one thing by its fields, such as its name: for the list beside the drawing. */
  name(id: string, name: string) {
    const thing = this.#things.get(id)
    if (!thing) return
    const shape = this.#board?.shapes().find((one) => one.id === id)
    if (!shape || shape.isDeleted) return
    this.#names.set(id, name)
    this.#list = undefined
    if (shape.type === 'frame') {
      const known = this.#known.get(id)
      this.#board?.put([{ ...shape, version: shape.version + 1, name: name || null }])
      this.#note(id, known?.change ?? 0, known?.isShort ?? false)
    }
    // A short shape of an agent stays short: only its name changes.
    const waits = this.#next.get(id) ?? this.#going?.get(id)
    this.#next.set(id, waits && 'whole' in waits ? { whole: { ...kept(shape), name } as JsonValue } : { change: { thing: id, to: { name } } })
    this.#refused = null
    this.#send()
    this.#say()
  }

  #drawn(drawn: Drawn, say: string) {
    this.#mine = Math.max(this.#mine, drawn.change)
    const others = drawn.overtook.filter(({ by }) => by !== 'owner')
    this.#tell.drawn(drawn, say)
    if (others.length > 0) this.#tell.overtook(others, drawn.event)
  }

  #send() {
    if (this.#going || this.#refused !== null) return
    // An agent has taken it away already, and the server refuses to do that twice.
    for (const [id, step] of this.#next) if (!('whole' in step) && this.#things.get(id)?.gone === true) this.#next.delete(id)
    if (this.#next.size === 0) return
    const going = this.#next
    this.#going = going
    this.#next = new Map()
    const steps = [...going.values()]
    // Told as seen only up to before what waits for the hand: then the server says who was overtaken.
    let seen = this.#seen
    for (const id of going.keys()) {
      const [now, known] = [this.#things.get(id), this.#known.get(id)]
      if (now && now.change > (known?.change ?? 0)) seen = Math.min(seen, now.change - 1)
    }
    const say = saidOf(steps, (id) => this.#things.get(id))
    this.#server.draw({ canvas: this.#canvas, seen, say, note: null, steps })
      .then(
        (drawn) => {
          if (drawn.corrected) this.take(drawn.corrected, this.#seen)
          this.#going = null
          // The next save can be refused before the live update arrives. Discard
          // must go back to what was just saved, even for a brand new shape.
          let index = 0
          for (const [id, step] of going) {
            const n = drawn.things[index++]
            if (!this.#next.has(id)) this.#names.delete(id)
            // A corrected screen counts as seen only when #apply puts its mark on the drawing.
            if (drawn.corrected?.some((thing) => thing.id === id)) continue
            const known = this.#known.get(id)
            if (known) known.change = drawn.change
            this.#list = undefined
            const old = this.#things.get(id)
            if (n === undefined || (old && old.change >= drawn.change)) continue
            const body = 'whole' in step ? step.whole : { ...old?.body as object, ...('change' in step ? step.change.to as object : {}) }
            const name = (body as { name?: string }).name ?? ''
            this.#things.set(id, { id, n, name, by: 'owner', body, change: drawn.change, whole: 'whole' in step || old?.whole === true, gone: 'remove' in step, ...(old?.screen && { screen: old.screen }) })
          }
          this.#drawn(drawn, say)
          if (this.#board?.busy() === null) this.#takeWaiting()
          this.#send()
        },
        (why: unknown) => {
          this.#going = null
          this.#next = new Map([...going, ...this.#next])
          // A new shape was deleted while its first save was on the way. There is
          // nothing to remove, and asking would block every other step on retry.
          for (const id of going.keys()) {
            const step = this.#next.get(id)
            if (step && 'remove' in step && !this.#things.has(id)) this.#next.delete(id)
          }
          this.#refused = this.#next.size === 0 ? null : why instanceof Error ? why.message : String(why)
        },
      )
      .then(this.#say, this.#say)
  }

  readonly #say = () => {
    const pending = new Set([...this.#next.keys(), ...(this.#going?.keys() ?? [])]).size
    const now: State = { unsaved: pending + (this.#typing === undefined ? 0 : 1), refused: this.#refused }
    if (now.unsaved === this.#state.unsaved && now.refused === this.#state.refused) return
    this.#state = now
    for (const tell of this.#listeners) tell()
  }
}
