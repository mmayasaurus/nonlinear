import type { CanvasStep } from '../../wire/CanvasStep.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { Draw } from '../../wire/Draw.ts'
import type { Drawn } from '../../wire/Drawn.ts'
import type { Overtaken } from '../../wire/Overtaken.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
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
  overtook: (things: readonly Overtaken[]) => void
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
  /** An agent wrote it in short, and its words are no thing of their own yet. */
  isShort: boolean
}

/** How long somebody stops typing before their words are saved. */
export const TYPING = 1_000
/** The words in a box that an agent wrote in short are a shape of their own only in the window. */
export const labelOf = (id: string) => `${id}:label`
/** The shapes that the server takes. Whatever else is pasted doesn't come in. */
const types: ReadonlySet<string> = new Set(['rectangle', 'ellipse', 'diamond', 'text', 'line', 'arrow', 'frame', 'freedraw', 'image'])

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
  /** What waits to be sent, and what is on its way. */
  #next = new Map<string, CanvasStep>()
  #going: Map<string, CanvasStep> | null = null
  #refused: string | null = null
  #typing: ReturnType<typeof setTimeout> | undefined
  #state = NOTHING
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
  readonly things = (): readonly CanvasThing[] => [...this.#things.values()].filter(({ gone }) => !gone)

  /** The drawing is there, with what the server has. What wasn't saved yet the last time comes on top. */
  open(board: Board, things: readonly CanvasThing[], change: number) {
    this.#board = board
    this.#seen = Math.max(this.#seen, change)
    this.#known.clear()
    // Whatever was deleted since the canvas was open the last time isn't among `things`.
    this.#things.clear()
    const inOrder = things.toSorted((one, other) => one.n - other.n)
    for (const thing of inOrder) this.#things.set(thing.id, thing)
    this.#apply(inOrder)
    for (const [id, step] of this.#next) if (!('whole' in step) && !this.#things.has(id) && this.#going?.has(id) !== true) this.#next.delete(id)
    // Of one that was drawn on while it was on its way, the later one counts.
    const mine = new Map([...(this.#going ?? []), ...this.#next])
    if (mine.size === 0) return
    const there = new Map(board.shapes().map((shape) => [shape.id, shape]))
    const over: Shape[] = []
    for (const [id, step] of mine) {
      if ('whole' in step) over.push({ ...(step.whole as unknown as Shape), version: (there.get(id)?.version ?? 0) + 1, versionNonce: 1, isDeleted: false })
      else if ('remove' in step) {
        const was = there.get(id)
        if (was) over.push({ ...was, version: was.version + 1, isDeleted: true })
      }
    }
    board.put(over)
    for (const { id } of over) this.#note(id, this.#known.get(id)?.change ?? 0, false)
  }

  /** The drawing goes away. What was drawn still gets saved. */
  close() {
    this.flush()
    clearTimeout(this.#typing)
    this.#board = null
  }

  /** Something may have changed on the drawing. Excalidraw says so at each picture it draws. */
  readonly changed = () => {
    const busy = this.#board?.busy() ?? null
    if (busy === 'hand') return
    if (busy === 'words') {
      clearTimeout(this.#typing)
      this.#typing = setTimeout(this.flush, TYPING)
      return
    }
    this.flush()
  }

  /** Saves what is there now, also in the middle of a text. */
  readonly flush = () => {
    clearTimeout(this.#typing)
    if (!this.#board || this.#board.busy() === 'hand') return
    if (this.#look()) this.#refused = null
    this.#takeWaiting()
    this.#send()
    this.#say()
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
      if (!has || thing.change >= has.change) this.#things.set(thing.id, thing)
    }
    const isNew = change > this.#seen
    this.#seen = Math.max(this.#seen, change)
    if (this.#board?.busy() !== 'hand') this.#takeWaiting()
    // An agent may just have taken away what the server said no about.
    if (isNew && this.#refused !== null) this.again()
  }

  #takeWaiting() {
    const news = [...this.#things.values()].filter(({ id, change }) => change > (this.#known.get(id)?.change ?? 0) && !this.#isMine(id))
    if (news.length > 0) this.#apply(news.sort((one, other) => one.n - other.n))
  }

  /** Drawn here, and the server doesn't have it yet. */
  #isMine(id: string): boolean {
    if (this.#next.has(id) || this.#going?.has(id)) return true
    const shape = this.#board?.shapes().find((one) => one.id === id)
    return shape !== undefined && this.#isChanged(shape)
  }

  #isChanged(shape: Shape): boolean {
    const known = this.#known.get(shape.id)
    if (!known) return !shape.isDeleted && !isNothingYet(shape)
    if (known.version === shape.version && known.versionNonce === shape.versionNonce) return false
    return known.gone !== shape.isDeleted || (!shape.isDeleted && known.content !== contentOf(shape))
  }

  #apply(things: readonly CanvasThing[]) {
    const board = this.#board
    if (!board) return
    const there = new Map(board.shapes().map((shape) => [shape.id, shape]))
    const [gone, here] = [things.filter((one) => one.gone), things.filter((one) => !one.gone)]
    const away = gone.flatMap(({ id }) => [there.get(id), there.get(labelOf(id))]).filter((one) => one !== undefined && !one.isDeleted) as Shape[]
    const whole = board.whole(here, board.shapes(), [...this.#things.values()])
    const next = (shape: Shape): Shape => ({ ...shape, version: Math.max(shape.version, there.get(shape.id)?.version ?? 0) + 1 })
    board.put([...away.map((shape) => next({ ...shape, isDeleted: true })), ...whole.map(next)])
    const changes = new Map(things.map((thing) => [thing.id, thing]))
    // Whatever else moved with it, such as the place in the order, was done by no hand either.
    const mine = new Set([...this.#next.keys(), ...(this.#going?.keys() ?? [])])
    const put = new Set(whole.map(({ id }) => id))
    for (const shape of board.shapes()) {
      const [thing, known] = [changes.get(shape.id), this.#known.get(shape.id)]
      if (thing) this.#keep(shape, thing.change, !thing.whole)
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
    const all = new Map(changed.map((shape) => [shape.id, shape]))
    // A box that an agent wrote in short is saved whole from now on, so its words have to go along.
    for (const { id } of changed) {
      const short = this.#known.get(id)?.isShort === true
      const label = short ? shapes.find((one) => one.id === labelOf(id)) : undefined
      if (label) all.set(label.id, label)
      const box = id.endsWith(':label') ? shapes.find((one) => labelOf(one.id) === id) : undefined
      if (box && this.#known.get(box.id)?.isShort === true) all.set(box.id, box)
    }
    const names = new Map(this.things().map(({ id, name }) => [name.trim().toLowerCase(), id]))
    for (const [id, shape] of all) {
      const known = this.#known.get(id)
      if (shape.isDeleted) {
        const isThere = (known?.change ?? 0) > 0 || this.#going?.has(id) === true
        if (isThere) this.#next.set(id, { remove: { thing: id } })
        else this.#next.delete(id)
      } else {
        const body = kept(shape)
        const name = shape.type === 'frame' && typeof body['name'] === 'string' ? body['name'] : (this.#things.get(id)?.name ?? '')
        const taken = names.get(name.trim().toLowerCase())
        // A copy has the name of what it was made from, and a name is there once.
        if (name === '' || (taken !== undefined && taken !== id)) delete body['name']
        else body['name'] = name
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
    this.#things.set(id, { ...thing, name })
    const shape = this.#board?.shapes().find((one) => one.id === id)
    if (!shape || shape.isDeleted) return
    // A short shape of an agent stays short: only its name changes.
    const waits = this.#next.get(id)
    this.#next.set(id, waits && 'whole' in waits ? { whole: { ...kept(shape), name } as JsonValue } : { change: { thing: id, to: { name } } })
    this.#refused = null
    this.#send()
    this.#say()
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
    const waiting = [...going.keys()].flatMap((id) => {
      const [now, known] = [this.#things.get(id), this.#known.get(id)]
      return now && now.change > (known?.change ?? 0) ? [now.change - 1] : []
    })
    const say = saidOf(steps, (id) => this.#things.get(id))
    this.#server.draw({ canvas: this.#canvas, seen: Math.min(this.#seen, ...waiting), say, note: null, steps })
      .then(
        (drawn) => {
          this.#going = null
          for (const id of going.keys()) {
            const known = this.#known.get(id)
            if (known) known.change = drawn.change
          }
          const others = drawn.overtook.filter(({ by }) => by !== 'owner')
          this.#tell.drawn(drawn, say)
          if (others.length > 0) this.#tell.overtook(others)
          if (this.#board && this.#board.busy() !== 'hand') this.#takeWaiting()
          this.#send()
        },
        (why: unknown) => {
          this.#going = null
          this.#next = new Map([...going, ...this.#next])
          this.#refused = why instanceof Error ? why.message : String(why)
        },
      )
      .then(this.#say, this.#say)
  }

  readonly #say = () => {
    const now: State = { unsaved: new Set([...this.#next.keys(), ...(this.#going?.keys() ?? [])]).size, refused: this.#refused }
    if (now.unsaved === this.#state.unsaved && now.refused === this.#state.refused) return
    this.#state = now
    for (const tell of this.#listeners) tell()
  }
}
