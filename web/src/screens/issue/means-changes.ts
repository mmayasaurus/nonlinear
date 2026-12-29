import { changesOf } from '../../store/ops.ts'
import type { Store, Unsaved } from '../../store/store.ts'
import type { Change } from '../../wire/Change.ts'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import type { Op } from '../../wire/Op.ts'
import type { ProofFile } from '../../wire/ProofFile.ts'
import { placeOf, type MeansChange, type Place } from './props.ts'
import { noteSent } from './sent.ts'

// Changing the lines of "Done means". The core takes them as one list, and the last list counts.
// So a second change that was made from what this window shows could take away what the first one
// did, or what an agent did meanwhile. Two rules keep that from happening:
//
// 1. A change says of the other lines only that they are there. So it never conflicts with an
//    agent who shows another line, and never puts back an old text of one.
// 2. One goes after the other, and each is made from the lines as they are then. If the lines
//    changed right before it came, it is made once more. Only if its own line says something else
//    by now, it isn't done, and the page says why.
//
// If nobody knows whether one was done, because the server ran into a fault, it is never made anew:
// the same line could be there twice then. It stays in the store, which asks for it again under its
// own number, and those after it wait until that is known.

/** What the owner saw of a line when they changed it. */
export interface Seen {
  text: string
  isMet: boolean
}
const seenIn = (line: DoneMeans | undefined): Seen | null => (line ? { text: line.text, isMet: line.met_at !== null } : null)

/** Why a change isn't done as it was meant. `now`: the line as it is, so that whoever has read
    this can say "Try again" about it. `asks`: only the page can ask what is to become of it. */
export class Outdated extends Error {
  readonly now: Seen | null
  readonly asks: boolean
  constructor(says: string, now: Seen | null, asks = false) {
    super(says)
    this.now = now
    this.asks = asks
  }
}

/** The change of the whole list that makes this one change. `lines`: as they are now. `file`: the
    one that shows the line, once the server has it. */
export function listWith(lines: readonly DoneMeans[], change: MeansChange, seen: Seen | null, file: ProofFile | null = null): Change {
  const there = ({ id }: DoneMeans) => ({ id })
  const all = lines.map(there)
  if (change.do === 'add') return { field: 'done_means', from: all, to: [...all, { text: change.text }] }
  const line = lines.find(({ id }) => id === change.id)
  if (!line) throw new Outdated('This line was taken away meanwhile.', null)
  const others = all.filter(({ id }) => id !== line.id)
  // Where a line stands has nothing to do with what it says.
  if (change.do === 'move') return { field: 'done_means', from: all, to: [...others.slice(0, change.to), { id: line.id }, ...others.slice(change.to)] }
  const isMet = line.met_at !== null
  if (seen && line.text !== seen.text) throw new Outdated(`Somebody else changed this line meanwhile. It says “${line.text}” now.`, seenIn(line))
  if (seen && isMet && !seen.isMet && change.do !== 'untick') {
    throw new Outdated('Somebody else showed meanwhile that this line works.', seenIn(line), change.do === 'reword')
  }
  const from = lines.map((one) => (one === line ? { id: one.id, text: one.text, met: isMet ? {} : null } : there(one)))
  const as = (now: object) => all.map((one) => (one.id === line.id ? { ...one, ...now } : one))
  switch (change.do) {
    case 'reword':
      return { field: 'done_means', from, to: as({ text: change.text, ...(isMet && { still_met: change.stillMet === true }) }) }
    case 'take_away':
      return { field: 'done_means', from, to: others }
    case 'tick':
      return { field: 'done_means', from, to: as({ met: {} }) }
    case 'show': {
      const proof = change.text.trim()
      return { field: 'done_means', from, to: as({ met: { ...(proof !== '' && { proof }), ...(file && { attachment: file.id, version: file.version }) } }) }
    }
    case 'untick':
      return { field: 'done_means', from, to: as({ still_met: false }) }
  }
}

/** The place that says how far a change is. */
export function placeOfMeans(change: MeansChange): Place {
  switch (change.do) {
    case 'add':
      return change.place
    case 'reword':
      return placeOf('line', change.id)
    case 'move':
    case 'take_away':
      return 'done_means'
    default:
      return placeOf('tick', change.id)
  }
}

/** Nobody knows whether it was done, and it doesn't go again by itself. */
const mayBeDone = ({ needsYou, mayBeDone: may, before }: Unsaved) => needsYou && may && before === undefined
const isOfMeans = (op: Op, issue: string) => changesOf(op).some(({ what, change: { field } }) => field === 'done_means' && 'issue' in what && what.issue === issue)
const wordsOf = (why: unknown) => (why instanceof Error ? why.message : String(why))

/** The last one of each issue that isn't over. */
const queues = new Map<string, Promise<void>>()
/** So often it is made anew when the lines change right before it comes. */
const TRIES = 3

export interface MeansOf {
  store: Store
  issue: string
  /** The lines as the page showed them. */
  shown: readonly DoneMeans[]
  /** Sends the file that shows a line, and says which one it is on the issue. */
  attach: (file: File) => Promise<ProofFile>
}

/** `events`: nothing if it was done so long ago that the server doesn't say. */
type Then = (events: readonly number[] | undefined) => void

/** Changes one line, after the changes before it. `then` comes once the server has it, with the
    numbers of what it did. */
export function changeMeans(of: MeansOf, change: MeansChange, then: Then) {
  const { shown } = of
  const line = change.do === 'add' ? undefined : shown.find(({ id }) => id === change.id)
  const seen = seenIn(line)
  // The words that the page says it saw count: the field can be older than what shows.
  go(of, change, change.do === 'reword' && seen ? { ...seen, text: change.from } : seen, then)
}

function go(of: MeansOf, change: MeansChange, seen: Seen | null, then: Then) {
  const { store, issue, shown, attach } = of
  /** What the owner has read about since, if this wasn't done. */
  let known = seen
  const note = noteSent({
    issue,
    place: placeOfMeans(change),
    words: 'text' in change ? change.text : null,
    again: () => {
      go({ ...of, shown: [] }, change, known, then)
    },
  })
  const linesNow = async () => (await store.call({ view: { id: issue } })).done_means
  /** Sends the list, and ends once it is known what became of it. `others`: the lines were others
      by then. A no goes out of the store's line at once: only this knows what was meant, and does
      it anew. One that may be done stays there. "Try again" is the store's then, here and in the
      list of what isn't saved. */
  const send = (list: Change) => new Promise<'over' | 'others'>((ends, breaks) => {
    const { key, answer } = store.send({ edit: [{ what: { issue }, changes: [list] }] }, (events) => {
      note({ is: 'saved' })
      then(events)
      ends('over')
    })
    note({ is: 'sent', key })
    answer.catch((why: unknown) => {
      let wasUnsure = false
      const look = () => {
        const its = store.unsaved().find(({ first }) => first === key)
        const isUnsure = its !== undefined && mayBeDone(its)
        wasUnsure ||= isUnsure
        if (isUnsure || (its && !its.needsYou)) return
        end()
        // Somebody has let go of it, or the server has it after all.
        if (!its && wasUnsure) ends('over')
        // It belongs to other data now, and nobody knows whether it was done there. That list asks.
        else if (its?.mayBeDone) ends('over')
        else if (its?.state === 'changed') ends('others')
        // A yes that is too old to say what was done breaks the answer as well, and comes right after.
        else queueMicrotask(() => { breaks(new Error(its?.says ?? wordsOf(why))) })
        if (!its?.mayBeDone) its?.drop()
      }
      const end = store.subscribe(look)
      look()
    })
  })
  const before = queues.get(issue)
  const doIt = async () => {
    const file = change.do === 'show' && change.file ? await attach(change.file) : null
    // The first one is made from what the page shows, so that it is there at once. A line that
    // the server hasn't numbered yet can't be named.
    let lines = before === undefined && shown.length > 0 && shown.every(({ id }) => id > 0) ? shown : await linesNow()
    for (let tries = 0; tries < TRIES; tries++) {
      if ((await send(listWith(lines, change, seen, file))) === 'over') return
      note({ is: 'before' })
      lines = await linesNow()
    }
    throw new Error('The lines changed again and again meanwhile.')
  }
  // Nobody can say what the lines are as long as that isn't known of the one before.
  if (before) for (const one of store.unsaved()) if (mayBeDone(one) && isOfMeans(one.op, issue)) one.again()
  const mine = (before ?? Promise.resolve()).then(doIt).catch((why: unknown) => {
    if (why instanceof Outdated) known = why.now
    // The words stay a draft, and saving that asks what has to be asked.
    if (why instanceof Outdated && why.asks) note(null)
    else note({ is: 'refused', says: wordsOf(why) })
  })
  queues.set(issue, mine)
  const isLast = () => queues.get(issue) === mine
  mine.then(() => isLast() && queues.delete(issue), () => isLast() && queues.delete(issue))
}
