// One random course: a few windows on one server, agents beside them, answers that come late,
// get lost or come the wrong way round, streams that are cut, a server that stops and comes back
// with the same data, with older data, or with another key. After it, a handful of rules is held.
//
// A course is made of a tape of numbers, so the same seed gives the same course, and a course
// can be made smaller by leaving steps out.

import { advance, clock, jump, settle } from './clock.ts'
import { addressOfTab, begin, change, current, type Row } from '../../src/screens/tabs/history.ts'
import { Refused } from '../../src/store/carrier.ts'
import { callName, kindOf } from '../../src/store/calls.ts'
import { changesOf, draftPlace, hadOf, prefOf, textOf } from '../../src/store/ops.ts'
import { same } from '../../src/store/shown.ts'
import { Store, type Unsaved } from '../../src/store/store.ts'
import { words } from '../../src/store/words.ts'
import type { Change } from '../../src/wire/Change.ts'
import type { IssueView } from '../../src/wire/IssueView.ts'
import { LONGEST_TITLE, World, type Flight, type Net } from './world.ts'

export type Tape = number[][]

/** How a course is run. */
export interface How {
  /** Windows may be closed. The app asks the page first, waits two seconds at most, and only
      closes a window in which nothing is unsaved. */
  closes: boolean
  /** A window is thrown away without being asked, as when its page crashes: whatever is on its
      way goes once more, and nobody hears what becomes of it. */
  thrownAway: boolean
  /** The server may come back with the data of an older day. */
  backups: boolean
  /** The server may come back with another key, as the app does it. */
  newKeys: boolean
  /** A comment's draft is put away in `then` as AGENTS.md says it, without a look at what it
      says by then. */
  plainThen: boolean
  /** Each start of the server has another key, as in the app. */
  alwaysNewKey: boolean
  /** Cards are dragged to another status too, by the window and by agents. */
  places: boolean
  /** Say each step. */
  trace: boolean
}

/** How often a window met a server that was started anew with the same key, and what it made of
    it. Counted only if somebody asks for it. */
export interface Tally {
  /** Starts that a window lived through with something on its way. */
  met: number
  /** How often a window said after a start that Nonlinear has other data. */
  held: number
  /** Of those, how often the data had every event that the window was ever told of: said for
      nothing. */
  forNothing: number
}

export const usual: How = {
  closes: true, thrownAway: false, backups: true, newKeys: true, plainThen: false, alwaysNewKey: false, places: false, trace: false,
}

export function tapeOf(seed: number, steps: number): Tape {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return Array.from({ length: steps }, () => Array.from({ length: 8 }, next))
}

/** A text that somebody typed into a window. */
interface Typed {
  token: string
  win: string
  /** `field`: typed into the field of a title or an area, and saved from there. */
  how: 'title' | 'description' | 'comment' | 'draft' | 'field'
  /** A later text of the same window in the same place replaces it. Nothing for a comment. */
  place: string
  step: number
  /** How often the window had lost what it showed when this was typed, see `Win.lost`. */
  losses: number
  /** Why whoever typed it knows that it is gone. */
  letGo?: string
  /** They sent it once more after the window had said that it needs them. */
  again?: boolean
  /** They sent it anew into what the window showed by then, such as a draft as a comment. */
  anew?: boolean
  promise?: 'waits' | 'kept' | 'broken'
}

interface Win {
  tabs: Row
  leaveTab?: () => void
  name: string
  net: Net
  store: Store
  isOpen: boolean
  /** A screen only asks once the window is there: <StoreProvider> draws nothing before. */
  watches: boolean
  /** Each text that it said it put away, because its owner chose to keep what was there. */
  putAway: string[]
  /** What it said of each text that wasn't saved when it closed: `saving`, or that it needs somebody. */
  shownAtClose: Map<string, string>
  /** Whether Nonlinear answered when it closed, and when that was. */
  closedHere: boolean
  closedAt: number
  /** The texts that it has held back because Nonlinear had other data. */
  heldBack: Set<string>
  /** Letting go removes a text from the list, but still doesn't let it go to the server. */
  notTaken: Set<string>
  checked: number
  /** What it has held back for that, each by its key in the window, and after which starts. */
  held: Set<string>
  saidAfter: Set<number>
  /** All that it had been told of when the server last started, and what waited in it then. */
  toldBefore: readonly object[]
  waitedBefore: Set<string>
  /** Each start of the server with data that lacks the newest event of which this window had got
      rows: the number of that start, the event that its stream had told it of, where the older
      data ends, the event that it had rows of, and who did what is missing. Not by counting: older data can have grown
      again to the same number, and a later start can bring the event back. */
  lost: { start: number; heard: number; ends: number; shown: readonly object[]; by: string[] }[]
}

export interface Broken {
  rule: 'lost' | 'twice' | 'kept but never there' | 'other data' | 'sent before asking' | 'held back and sent all the same' | 'shown is not what is there' | 'waits' | 'grows' | 'lost at closing' | 'refused at closing' | 'threw' | 'gone from a draft'
    | 'put away and still in its field' | 'written under an ID of before' | 'posted and still a draft' | 'saved over the wrong text' | 'saved another window’s draft' | 'left without saving' | 'wrong issue in the question'
    | 'old value in the question' | 'old list on retry' | 'replaced choice' | 'wrong answer'
  what: string
}

const tokensIn = (value: unknown): string[] => (value === undefined ? [] : (JSON.stringify(value).match(/tok\d+x/g) ?? []))
const without = (value: unknown, names: readonly string[]): unknown =>
  value === undefined ? undefined : JSON.parse(JSON.stringify(value, (key, inside: unknown) => (names.includes(key) ? null : inside)))
/** The texts in a call, except what a draft expects to find under either key. */
const tokensOf = (op: unknown): string[] => tokensIn(without(op, ['there', 'copied_to']))
/** The texts that a call wants to put somewhere. Not what it expects to find or believes is
    there: that is what the window showed, whoever typed it. */
const writtenBy = (op: unknown): string[] => tokensIn(without(op, ['from', 'there', 'copied_to']))

export async function run(tape: Tape, how: How = usual, tally: Tally = { met: 0, held: 0, forNothing: 0 }): Promise<Broken[]> {
  const world = new World(4)
  const wins: Win[] = []
  const typed = new Map<string, Typed>()
  const broken: Broken[] = []
  /** Each draft that somebody sent as a comment, by its text: from which window, for which
      issue as that window called it, and at which step. */
  const sentAsComment = new Map<string, { win: Win; about: string; step: number; kept: boolean }>()
  let tokens = 0
  let step = 0
  /** The last step at which the server came back with older data. */
  let olderAt = 0
  let restored = new Set<string>()
  const say = (text: string) => {
    if (how.trace) console.log(`${String(step).padStart(4)} ${String(clock.now() % 10_000_000).padStart(8)} ${text}`)
  }
  const breaks = (rule: Broken['rule'], what: string) => {
    if (!broken.some((one) => one.rule === rule && one.what === what)) broken.push({ rule, what })
  }

  const open = () => {
    const name = `w${String(wins.length + 1)}`
    const net = world.net(name)
    const store = new Store(net)
    store.start()
    const putAway: string[] = []
    store.onPutAway(({ text }) => putAway.push(text))
    const win: Win = { tabs: begin('/waiting'), name, net, store, isOpen: true, watches: false, putAway, shownAtClose: new Map(), closedHere: false, closedAt: 0, heldBack: new Set(), notTaken: new Set(), checked: 0, held: new Set(), saidAfter: new Set(), toldBefore: [], waitedBefore: new Set(), lost: [] }
    wins.push(win)
    say(`${name} opens`)
    return win
  }

  /** Whether a window says of a text that it isn't saved. */
  const shows = (win: Win, token: string): boolean => {
    if (win.store.unsaved().some((one) => tokensOf(one.op).includes(token))) return true
    return win.store.allDrafts().some(({ about, name, text }) => {
      const state = win.store.drafts(about).states[name]?.state
      return text.includes(token) && state !== undefined && state !== 'saved'
    })
  }
  /** What a window says of a text that isn't saved, if it says anything. */
  const saysOf = (win: Win, token: string): string | undefined => {
    const one = win.store.unsaved().find(({ op }) => tokensOf(op).includes(token))
    if (one) return one.needsYou ? `needs you (${one.state})` : one.state
    for (const { about, name, text } of win.store.allDrafts()) {
      const state = win.store.drafts(about).states[name]?.state
      if (text.includes(token) && state !== undefined && state !== 'saved') return state
    }
    return undefined
  }
  const hasDraft = (win: Win, token: string) => win.store.allDrafts().some(({ text }) => text.includes(token))

  /** `replaces`: it takes the place of what the same window typed there before. Not if somebody
      writes on in what is there. */
  const type = (win: Win, kind: Typed['how'], place: string, replaces = true): string => {
    const token = `tok${String(++tokens)}x`
    for (const old of typed.values()) {
      if (replaces && place !== '' && old.win === win.name && old.place === place && old.letGo === undefined) old.letGo = `replaced by ${token}`
    }
    typed.set(token, { token, win: win.name, how: kind, place, step, losses: win.lost.length })
    return token
  }
  const follow = (token: string, promise: Promise<unknown>) => {
    const one = typed.get(token)
    if (!one) return
    one.promise = 'waits'
    promise.then(
      () => (one.promise = 'kept'),
      () => (one.promise = 'broken'),
    )
  }

  world.onDone = ({ net, op, request, life, sent, before }) => {
    const win = wins.find(({ name }) => name === net)
    say(`  the server of start ${String(life)} does for ${net}: ${JSON.stringify(op).slice(0, 110)} (request ${request.slice(-4)})`)
    // A move can have taken the draft along already. Writing that same draft again
    // changes nothing and puts no words into the backup that it didn't have.
    if (typeof op === 'object' && 'window' in op && typeof op.window === 'object' && 'set_draft' in op.window) {
      if (before === world.at) return
      // The server checked `there`. Updating only the starting field of a draft
      // whose words were already in the backup brings no old words into it.
      const { there, value } = op.window.set_draft
      if (there !== null && textOf(value) === there) return
    }
    // Not what an edit expects to find: that is what the window showed, whoever typed it.
    for (const token of writtenBy(op)) {
      const one = typed.get(token)
      // What the window lost after this was typed, and what the data that it goes to still lacks.
      const lost = win && one ? win.lost.slice(one.losses).filter((loss) => loss.start <= life && !world.has(loss)) : []
      // Whoever answered "theirs" to a question has decided too: their text is put away, and the
      // window says so.
      const hasDecided = one?.again === true || one?.anew === true || one?.letGo?.startsWith('theirs') === true
      if (win && one && one.win === win.name && lost.length > 0 && !hasDecided) {
        const where = win.isOpen ? `the window is open and ${win.store.standing().is}` : 'at the last moment of a window that closed'
        const about = `${token}, typed in ${win.name} at step ${String(one.step)}`
        // Two things that look the same from the server. Either the window never noticed, and
        // took the data for what it had seen. Or it had noticed, said so, and sent it anyway.
        if (win.heldBack.has(token)) breaks('held back and sent all the same', `${about}: the window had said that Nonlinear has other data, and it went there by itself (${where})`)
        else {
          // The first start that took something away from this window which is still missing.
          const { start: took = 0, heard = 0, ends = 0, shown: { length: shown } = [], by = [] } = lost[0] ?? {}
          const own = by.filter((who) => who === win.name).length
          const whose = `${String(own)} of the ${String(by.length)} events that it lacks were the window's own`
          // What it can't tell from: all that is missing in the older data is what it did itself
          // last. Its stream may have been given word of that already. Whether the store had
          // taken that in before the stream ended can't be seen from here.
          const numbers = `its stream had been given event ${String(heard)}, the older data ends at ${String(ends)}, and it had rows of event ${String(shown)}: ${whose}`
          // What the store itself knew of is what it asked for when it first found the older data.
          const asked = win.net.follows.find((one) => one.life >= took && one.life <= life && one.there !== undefined)
          const isBefore = !asked || sent <= (asked.calls ?? 0)
          const knew = isBefore
            ? 'It was sent before any start with the older data had told the window of the changes, so on the word of the start before'
            : `It first asked the older data for the changes since event ${String(asked.from)} (start ${String(asked.life)}, which had ${String(asked.there)} events then): ${
                asked.from <= ends ? 'it knew of nothing that the older data lacks' : 'it knew of more than the older data has, which had grown past that again'
              }`
          // A window that is open has no reason to send before it has asked. One that is thrown
          // away sends once more what is on its way, and can't ask.
          const rule = isBefore && win.isOpen ? 'sent before asking' : 'other data'
          breaks(rule, `${about}, went by itself to data without events of which the window had got rows. The window never took it for other data: ${numbers}. ${knew} (${where})`)
        }
      }
    }
  }

  /** What is not saved in a window, each by a name of its own: a change by its key, a draft by
      where it is and what it says. */
  const waitingIn = (win: Win, which: (says: string) => boolean = () => true): string[] => {
    const drafts = win.store.allDrafts().flatMap(({ about, name: part, text }) => {
      const state = win.store.drafts(about).states[part]
      const says = state && 'says' in state ? state.says : ''
      return state && state.state !== 'saved' && which(says) ? [`${about} ${part} ${text}`] : []
    })
    return [...win.store.unsaved().filter(({ says }) => which(says)).map(({ key }) => String(key)), ...drafts]
  }

  /** Notes what each window holds back because Nonlinear has other data. */
  const noteHeld = () => {
    for (const win of wins) {
      // Check requests too, even ones the server never heard or refused.
      const earlier = win.store.unsaved().filter(({ before }) => before !== undefined)
      for (const { op, key } of earlier) {
        if (!win.held.has(String(key))) for (const token of writtenBy(op)) win.notTaken.add(token)
      }
      const here = new Set(earlier.flatMap(({ op }) => writtenBy(op)))
      for (const token of win.heldBack) {
        if (!here.has(token)) breaks('lost', `${win.name}: ${token} disappeared from Not saved`)
      }
      win.heldBack = here
      if (win.notTaken.size) for (const { op } of win.net.sent.slice(win.checked)) {
        for (const token of writtenBy(op)) {
          if (win.notTaken.has(token) && !restored.has(token)) breaks('held back and sent all the same', `${win.name}: ${token} went without a decision`)
        }
      }
      win.checked = win.net.sent.length
      if (!win.isOpen) continue
      // What it took for other data at this start is what waited in it before the start. What
      // somebody types later into what the window still shows is held back too, and is no
      // judgement of its own. Once for each start, however much it is.
      const fresh = waitingIn(win, (says) => says === words.otherData).filter((name) => !win.held.has(name))
      for (const name of fresh) win.held.add(name)
      if (!fresh.some((name) => win.waitedBefore.has(name)) || win.saidAfter.has(world.life)) continue
      win.saidAfter.add(world.life)
      tally.held += 1
      if (world.hasAll(win.toldBefore)) tally.forNothing += 1
      else world.knowsAnew(win.net)
    }
  }

  const isWrite = ({ call }: Flight) => kindOf(call.op) === 'changes'
  const deliverReads = (r: number) => {
    for (const flight of world.flights.filter((one) => !isWrite(one) && !one.net.stalled)) {
      // Now and then one is answered at once and arrives some steps later, after others that
      // were asked later: answers come in any order.
      const own = (r * 89 + flight.n * 0.618) % 1
      const isLate = flight.said === undefined && r >= 0.03 && own < 0.12
      if (how.trace && process.env['READS'] !== undefined) say(`    ${r < 0.03 ? 'lost' : isLate ? 'answered, and on its way' : 'answered'}: ${flight.net.name} ${JSON.stringify(flight.call.op).slice(0, 80)} (sent to start ${String(flight.life)})`)
      if (r < 0.03) world.lose(flight, false)
      else if (isLate) world.answerNow(flight)
      else world.deliver(flight)
    }
  }

  const check = () => {
    for (const [body, count] of countBy(world.data.comments.map(({ body }) => body))) {
      if (count > 1) breaks('twice', `the comment ${body} is there ${String(count)} times`)
    }
    for (const one of typed.values()) {
      if (one.promise === 'kept' && one.how !== 'draft' && !world.had.has(one.token) && ![...world.had.keys()].some((text) => text.includes(one.token))) {
        breaks('kept but never there', `${one.token} (${one.how}, ${one.win}, step ${String(one.step)})`)
      }
    }
  }

  const act = async (r: number[]) => {
    const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = r
    const live = wins.filter(({ isOpen }) => isOpen)
    // Nobody types into a window before it shows anything: <StoreProvider> draws nothing until then.
    const there = live.filter(({ watches }) => watches)
    const win = a < 0.58 ? there[Math.floor(b * there.length)] : live[Math.floor(b * live.length)]
    const ids = win ? win.store.rows().map(({ id }) => id) : []
    const id = ids[Math.floor(c * ids.length)]
    // Keep the same tape for edits. Only the front tab watches its issue.
    if (win?.watches && e < 0.15 && id) {
      const was = win.tabs
      const to = was.tabs[Math.floor(d * was.tabs.length)] ?? current(was)
      win.tabs = change(was, f < 0.35 ? { open: `/issue/${id}` } : f < 0.65 ? { select: to.id } : { close: to.id })
      if (win.tabs.active !== was.active) {
        win.leaveTab?.()
        const href = addressOfTab(current(win.tabs))
        say(`${win.name} shows tab ${String(win.tabs.active)} at ${href}`)
        const issue = href.split('/')[2]
        win.leaveTab = issue ? win.store.watch({ view: { id: issue } }, { issues: [issue] }) : undefined
      }
    }
    if (a < 0.14 && f > 0.7) {
      // Typed into the field of a title or of an area, and saved from there or left for later.
      if (!win || id === undefined) return
      const field = d < 0.5 ? 'title' : 'area'
      const row = win.store.row(id)
      const what = { issue: id }
      const shown = row?.[field] ?? ''
      if (f > 0.94) {
        const draft = win.store.drafts(id).drafts[field]
        if (!draft) return
        say(`${win.name} leaves the ${field} of ${id}`)
        const sent = win.store.saveField(what, field, 'typed')
        const mine = typed.get(draft.text)
        if (mine?.win === win.name && mine.how === 'field' && !mine.promise && !mine.letGo) {
          if (sent) follow(mine.token, sent)
          else if (mine.losses === win.lost.length && draft.text !== draft.from && !win.store.unsaved().some((one) => one.needsYou && writtenBy(one.op).includes(mine.token))) {
            breaks('left without saving', `${win.name} left ${id}.${field} with ${mine.token} and nothing was sent or said`)
          }
        } else sent?.catch(() => undefined)
        // Leaving submits the words in the field over an intervening title choice.
        if (sent) for (const old of typed.values()) {
          if (old.win === win.name && old.place === `${id} ${field}` && old.how === 'title' && !old.letGo) old.letGo = 'the field was submitted'
        }
        if (sent && tokensIn(draft.text).some((token) => typed.get(token)?.win !== win.name)) {
          breaks('saved another window’s draft', `${win.name} sent ${draft.text} on leaving ${id}.${field}`)
        }
        return
      }
      const place = `${id} ${field}`
      // Replacing what this window sees also replaces a draft written in another window.
      for (const old of tokensIn(win.store.drafts(id).drafts[field]?.text)) {
        const previous = typed.get(old)
        if (previous?.how === 'field' && previous.promise === undefined) previous.letGo = 'typed over'
      }
      const token = type(win, 'field', place)
      const saves = e < 0.4 ? 'typed' : e < 0.85 ? 'shown' : undefined
      say(`${win.name} types into the ${field} of ${id}: ${token}, ${saves === undefined ? 'and leaves it there' : saves === 'typed' ? 'and leaves the field' : 'and presses Enter'}`)
      const first = win.store.drafts(id).drafts[field]?.from ?? shown
      win.store.write(id, field, token, shown)
      const sent = saves && win.store.saveField({ issue: id }, field, saves)
      if (!sent) return
      follow(token, sent)
      if (f < 0.82 || !win.store.unsaved().some((one) => !one.needsYou && writtenBy(one.op).includes(token))) return
      // A second save before the first answer, sometimes back to the starting text.
      const back = f < 0.88
      const next = back ? first : type(win, 'field', place)
      if (back) Object.assign(typed.get(token) ?? {}, { letGo: 'typed back' })
      say(`${win.name} saves ${id}.${field} again: ${next}`)
      win.store.write(id, field, next, token)
      const again = win.store.saveField(what, field, 'shown')
      if (again && !back) follow(next, again)
      else again?.catch(() => undefined)
      const last = win.store.unsaved().filter(({ before }) => before === undefined).flatMap(({ op }) => changesOf(op)).findLast((one) => same(one.what, what) && one.change.field === field)
      if (last?.change.from !== token || last.change.to !== next) breaks('saved over the wrong text', `${id}.${field} should go from ${token} to ${next}`)
    } else if (a < 0.14 && f < 0.3 && ids.length > 1) {
      // The titles of two issues in one call. Either can be the one that somebody else changed.
      if (!win || id === undefined) return
      const other = ids[(ids.indexOf(id) + 1 + Math.floor(d * (ids.length - 1))) % ids.length] ?? id
      const edits = [id, other].map((one) => {
        const to = type(win, 'title', `${one} title`)
        return { what: { issue: one }, changes: [{ field: 'title' as const, from: win.store.row(one)?.title ?? '', to }] }
      })
      say(`${win.name} titles of ${id} and ${other} at once: ${edits.map(({ changes: [change] }) => String(change?.to)).join(', ')}`)
      const sent = win.store.edit(edits)
      for (const token of writtenBy(edits)) follow(token, sent)
    } else if (a < 0.14) {
      if (!win || id === undefined) return
      const from = win.store.row(id)?.title ?? ''
      let to = type(win, 'title', `${id} title`)
      if (d < 0.12) to = to.padEnd(LONGEST_TITLE + 5, '!')
      say(`${win.name} title of ${id}: ${JSON.stringify(from)} -> ${to.slice(0, 20)}`)
      follow(tokensIn(to)[0] ?? '', win.store.edit([{ what: { issue: id }, changes: [{ field: 'title', from, to }] }]))
    } else if (a < 0.2 && f < 0.3) {
      if (!win || id === undefined) return
      const team = id.startsWith('TST-') ? 'OTH' : 'TST'
      say(`${win.name} moves ${id} to the team ${team}`)
      const had = hadOf(win.store.row(id)?.claim)
      win.store.call({ owner: { move_to_team: { ids: [id], team, had: had ? { [id]: had } : {} } } }).catch(() => undefined)
    } else if (a < 0.2) {
      if (!win || id === undefined) return
      if (how.places && d > 0.5) {
        const row = win.store.row(id)
        const status = row?.status ?? 1
        say(`${win.name} drags ${id} from status ${String(status)} to ${String((status % 3) + 1)}`)
        win.store.place({ id, from: status, status: (status % 3) + 1, after: null, had: hadOf(row?.claim) }).catch(() => undefined)
        return
      }
      const from = win.store.row(id)?.priority ?? 0
      say(`${win.name} priority of ${id}: ${String(from)} -> ${String((from + 1) % 5)}`)
      win.store.edit([{ what: { issue: id }, changes: [{ field: 'priority', from, to: (from + 1) % 5 }] }]).catch(() => undefined)
    } else if (a < 0.26) {
      if (!win) return
      const about = c < 0.5 ? 'TST-1' : 'TST-2'
      const view = win.store.answered({ view: { id: about } }).answer as unknown as IssueView | undefined
      if (!view) return
      // Whoever changes a field sees the draft that the window keeps for it, and goes on from
      // what stands there now. The window moves that draft on to stand on the new text.
      for (const token of tokensIn(win.store.drafts(about).drafts['description']?.text ?? '')) {
        Object.assign(typed.get(token) ?? {}, { anew: true })
      }
      const to = type(win, 'description', `${about} description`)
      say(`${win.name} description of ${about}: ${JSON.stringify(view.description)} -> ${to}`)
      follow(to, win.store.edit([{ what: { issue: about }, changes: [{ field: 'description', from: view.description, to }] }]))
    } else if (a < 0.34) {
      if (!win || id === undefined) return
      const body = type(win, 'comment', '')
      say(`${win.name} comment on ${id}: ${body}`)
      follow(body, win.store.call({ comment: { id, body } }))
    } else if (a < 0.44) {
      if (!win) return
      // Now and then on one of the two pages that are open, under the ID that the page was
      // opened with: its issue can be in another team by now.
      const open = c < 0.5 ? 'TST-1' : 'TST-2'
      const id = f < 0.35 && win.watches && win.net.heardOf.get(open) === true ? open : ids[Math.floor(c * ids.length)]
      if (id === undefined) return
      const name = d < 0.7 ? 'comment' : 'description'
      // Half of the time somebody writes on in what the field shows, whichever window wrote
      // that. Else they begin anew, and see what they take out of the field.
      const shown = win.store.drafts(id).drafts[name]?.text ?? ''
      const writesOn = e < 0.5 && shown !== ''
      for (const old of tokensIn(shown).map((token) => typed.get(token))) {
        if (!old) continue
        // Whoever writes on sees what the window shows now, and sends the older words into that.
        if (writesOn) old.anew = true
        else if (old.letGo === undefined) old.letGo = `taken out of its field by ${win.name}`
      }
      // Only the words the window actually showed were taken out, including in a backup.
      const token = type(win, 'draft', `draft.${id}.${name}`, false)
      const text = writesOn ? `${shown} ${token}` : token
      say(`${win.name} ${writesOn ? 'writes on in' : 'writes'} the draft ${id}.${name}: ${text}`)
      // Whether the window has heard all that there is to hear about what this issue is called.
      const asks = world.flights.some((one) => one.net === win.net && (!isWrite(one) || JSON.stringify(one.call.op).includes('move_to_team')))
      const movedHere = win.net.lateAfterMove.get(id) === world.idNow(id) && win.net.lateAfterMove.has(id)
      const knows = world.alive && !win.net.stalled && win.store.standing().is === 'here' && win.net.heardAt === world.at && (!asks || (movedHere && win.net.heardOf.get(id) === true)) && win.net.heardOf.get(id) !== false
      win.store.write(id, name, text)
      const [now, kept] = [world.idNow(id), win.store.allDrafts().find((one) => one.text.includes(token))?.about]
      if (knows && now !== undefined && kept !== now) {
        breaks('written under an ID of before', `${token}: ${win.name} wrote it for ${id}, which is ${now}, and keeps it for ${String(kept)}, though it had heard all about that`)
      }
    } else if (a < 0.48) {
      if (!win) return
      // Nobody presses "Comment" twice for the same words: the form says that it is saving.
      const line = win.store.allDrafts().find(({ name, text }) => name === 'comment' && !sentAsComment.has(text))
      if (!line) return
      const form = { win, about: line.about, step, kept: false }
      sentAsComment.set(line.text, form)
      // They see what the window shows now, and send it into that.
      for (const token of tokensIn(line.text)) Object.assign(typed.get(token) ?? {}, { anew: true })
      const { about, text } = line
      say(`${win.name} sends the draft ${about}.comment as a comment: ${text}`)
      const { store } = win
      // As a form does it with `useSend`: what is to happen once the comment is posted goes
      // with the change. The form itself may be long gone by then.
      const sent = store.send({ comment: { id: about, body: text } }, () => {
        form.kept = true
        // As AGENTS.md says it: with the text that was sent, and without looking.
        if (how.plainThen || store.drafts(about).drafts['comment']?.text === text) store.putAway(about, 'comment', text)
      })
      sent.answer.catch(() => undefined)
    } else if (a < 0.5) {
      if (!win) return
      say(`${win.name} chooses list.height`)
      win.store.setPref('list.height', `h${String(Math.floor(c * 5))}`)
    } else if (a < 0.58) {
      if (!win) return
      const waiting = win.store.unsaved().filter(({ needsYou }) => needsYou)
      const one = waiting[Math.floor(c * waiting.length)]
      if (!one) return
      decide(win, one, d, e)
    } else if (a < 0.66) {
      const all = [...world.data.rows.keys()]
      const about = all[Math.floor(c * all.length)]
      if (!world.alive) return
      if (d < 0.35 && about !== undefined) {
        say(`an agent retitles ${about}`)
        world.agentEdits(about, 'title', `by an agent at ${String(world.at)}`)
      } else if (d < 0.5 && about !== undefined) {
        if (how.places && e > 0.75) {
          const crew = f < 0.5 ? 'agent-a' : 'agent-b'
          const drop = world.data.rows.get(about)?.claim && f < 0.4
          say(drop ? `an agent lets go of ${about}` : `${crew} claims ${about}`)
          world.agentEdits(about, 'claim', drop ? null : { crew, since: clock.now(), kind: 'work', last_heard: clock.now(), running_quiet: false })
          return
        }
        if (how.places && e > 0.5) {
          say(`an agent moves ${about} to status ${String(1 + Math.floor(e * 6) % 3)}`)
          world.agentEdits(about, 'status', 1 + (Math.floor(e * 6) % 3))
          return
        }
        say(`an agent sets the priority of ${about}`)
        world.agentEdits(about, 'priority', Math.floor(e * 5))
      } else if (d < 0.65 && f < 0.4 && about !== undefined) {
        say(`an agent sets the area of ${about}`)
        world.agentEdits(about, 'area', e < 0.3 ? null : `area ${String(world.at)}`)
      } else if (d < 0.65) {
        const described = world.idNow(e < 0.5 ? 'TST-1' : 'TST-2')
        if (described === undefined) return
        say(`an agent describes ${described}`)
        world.agentDescribes(described, `described by an agent at ${String(world.at)}`)
      } else if (d < 0.85) {
        if (world.data.rows.size < 9) say(`an agent creates ${world.agentCreates()}`)
      } else if (about !== undefined && world.data.rows.size > 2) {
        say(`an agent puts ${about} into the trash`)
        world.agentTrashes(about)
      }
    } else if (a < 0.8) {
      const writes = world.flights.filter((one) => isWrite(one) && !one.net.stalled)
      const flight = writes[Math.floor(c * writes.length)]
      if (!flight) return
      if (d < 0.75) {
        say(`arrives and is answered: ${flight.net.name} ${JSON.stringify(flight.call.op).slice(0, 90)}`)
        world.deliver(flight)
      } else if (f < 0.3) {
        say(`the server runs into a fault${e < 0.5 ? ', and has done it all the same' : ''}: ${flight.net.name} ${JSON.stringify(flight.call.op).slice(0, 90)}`)
        world.fault(flight, e < 0.5)
      } else {
        say(`${e < 0.5 ? 'is done, and its answer is lost' : 'never arrives'}: ${flight.net.name} ${JSON.stringify(flight.call.op).slice(0, 90)}`)
        world.lose(flight, e < 0.5)
      }
    } else if (a < 0.84) {
      if (!win) return
      if (d < 0.5) {
        say(`the stream of ${win.name} is cut`)
        world.cut(win.net, e < 0.5 ? 'ends' : 'breaks')
      } else {
        win.net.stalled = !win.net.stalled
        say(`the way of ${win.name} ${win.net.stalled ? 'goes silent' : 'works again'}`)
      }
    } else if (a < 0.88) {
      if (world.alive) {
        if (d < 0.6) {
          say('the server is killed')
          world.kill(() => e < 0.5)
        } else {
          say('the server stops')
          world.stop()
        }
        return
      }
      const backup = how.backups && d < 0.35 && world.backups.length > 0 ? Math.floor(e * world.backups.length) : undefined
      const newKey = how.alwaysNewKey || (how.newKeys && d > 0.85)
      const before = backup === undefined ? undefined : world.backups[backup]?.events.length
      for (const one of wins) {
        one.toldBefore = one.net.told
        one.waitedBefore = new Set(waitingIn(one))
      }
      for (const one of wins) {
        if (before === undefined || world.has(one.net, backup)) continue
        one.lost.push({ start: world.life + 1, heard: one.net.heardAt, ends: before, shown: one.net.shown, by: world.lacking(one.net, backup) })
      }
      // Nobody puts a backup back within a millisecond.
      await advance(1_500)
      world.start({ ...(backup !== undefined && { backup }), newKey })
      if (backup !== undefined) {
        olderAt = step
        // Include drafts in the backup. A change that the owner made over a
        // draft they saw can still go through if the backup has that same draft.
        restored = new Set(writtenBy([...world.data.drafts.values()]))
      }
      for (const one of wins) {
        const waits = (about: string, name: string) => {
          const state = one.store.drafts(about).states[name]
          return state?.state === 'saving' || (state?.state === 'only_here' && state.says !== words.otherData)
        }
        const hasSome = one.store.unsaved().some(({ needsYou }) => !needsYou) || one.store.allDrafts().some(({ about, name }) => waits(about, name))
        if (!newKey && one.isOpen && hasSome) tally.met += 1
      }
      say(`the server starts${before === undefined ? '' : ` with a backup of event ${String(before)}`}${newKey ? ', with another key' : ''}`)
    } else if (a < 0.89) {
      if (world.alive) {
        world.backUp()
        say(`a backup at event ${String(world.at)}`)
      }
    } else if (a < 0.92) {
      if (live.length < 3 && (d < 0.6 || !how.closes)) open()
      else if (win && how.closes && live.length > 1) {
        if (!how.thrownAway && !(await mayGo(win, e))) return
        for (const one of typed.values()) {
          const says = one.win === win.name ? saysOf(win, one.token) : undefined
          if (says !== undefined) win.shownAtClose.set(one.token, says)
        }
        win.closedHere = win.store.standing().is === 'here'
        win.closedAt = clock.passed()
        say(`${win.name} closes, ${win.store.standing().is}, with ${String(win.store.unsaved().length)} not saved`)
        win.store.close()
        win.isOpen = false
      }
    } else if (c > 0.85) {
      // The Mac's clock is set to another time: by the owner, or by the net after a long sleep.
      const by = (b < 0.5 ? -1 : 1) * (e < 0.5 ? 3_600_000 : 90_000)
      say(`the clock is set ${by < 0 ? 'back' : 'on'} by ${String(Math.abs(by) / 1_000)} s`)
      jump(by)
    } else {
      const ms = d < 0.5 ? 1 + Math.floor(e * 60) : d < 0.9 ? 300 + Math.floor(e * 3_000) : 50_000 + Math.floor(e * 80_000)
      say(`${String(ms)} ms pass`)
      await advance(ms)
    }
  }

  /** What the app does before it closes a window: it asks, and asks again for two seconds while
      the calls of that window arrive, or don't. Only a window that is done goes. */
  const mayGo = async (win: Win, e: number): Promise<boolean> => {
    let said = win.store.leave()
    say(`somebody wants to close ${win.name}: ${said}`)
    for (let i = 0; i < 8 && said === 'saving'; i++) {
      world.pump()
      // Now and then Nonlinear is too slow for it.
      if (e > 0.2) for (const flight of world.flights.filter(({ net }) => net === win.net && !net.stalled)) world.deliver(flight)
      await advance(250)
      said = win.store.leave('ask')
    }
    if (said === 'done') return true
    if (said === 'saving') win.store.leave('stayed')
    say(`${win.name} stays: ${said}`)
    return false
  }

  const decide = (win: Win, one: Unsaved, d: number, e: number) => {
    // What it wants to put there, not what it expects to find.
    const inIt = writtenBy(one.op)
    const stillThere = () => win.store.unsaved().some(({ key }) => key === one.key)
    if (one.state === 'changed' && d < 0.6) {
      const which = e < 0.4 ? 'mine' : e < 0.8 ? 'theirs' : 'both'
      say(`${win.name} answers ${which} for ${JSON.stringify(one.both)}`)
      // The question is about one field of one thing. What else the call changes goes on.
      const { both } = one
      const asked = changesOf(one.op).find(({ what, change }) => change.field === both?.field && same(what, both.what))
      if (both && (!asked || both.mine !== asked.change.to)) {
        breaks('wrong issue in the question', JSON.stringify(both))
      }
      one.answer(which)
      if (stillThere()) return
      for (const token of which === 'theirs' && asked ? writtenBy(asked.change) : inIt) {
        const text = typed.get(token)
        if (!text) continue
        if (which === 'theirs') text.letGo = 'theirs'
        else text.again = true
        if (which !== 'theirs' || text.how !== 'field' || !asked) continue
        // What was typed into a field and lost is out of that field, and Enter doesn't send it
        // once more over what was just chosen to stay.
        const about = `${token} (${win.name}, step ${String(text.step)}, the ${asked.change.field} of ${JSON.stringify(asked.what)})`
        if (hasDraft(win, token)) breaks('put away and still in its field', `${about}: its owner kept what was there, and it still stands in the field`)
        const before = new Set(win.store.unsaved().map(({ key }) => key))
        win.store.saveField(asked.what, asked.change.field, 'shown')?.catch(() => undefined)
        if (win.store.unsaved().some(({ key, op }) => !before.has(key) && writtenBy(op).includes(token))) {
          breaks('put away and still in its field', `${about}: its owner kept what was there, and Enter sends it again`)
        }
      }
    } else if (d < 0.8) {
      say(`${win.name} sends again: ${one.state}, ${one.says.slice(0, 60)}`)
      one.again()
      // A shorter version with some of the same words can still be in the list.
      if (one.before !== undefined && !stillThere()) for (const token of inIt) win.notTaken.delete(token)
      // After a fault the same request stays in line, now on its way again.
      if (!win.store.unsaved().some((now) => now.key === one.key && now.needsYou)) {
        for (const token of inIt) Object.assign(typed.get(token) ?? {}, { again: true })
      }
    } else {
      say(`${win.name} lets go: ${one.state}, ${one.says.slice(0, 60)}`)
      one.drop()
      if (!stillThere()) for (const token of inIt) Object.assign(typed.get(token) ?? {}, { letGo: 'let go' })
    }
    if (one.before !== undefined && !stillThere()) for (const token of inIt) win.heldBack.delete(token)
  }

  // ---- The course ----

  try {
    open()
    for (const r of tape) {
      step += 1
      await act(r)
      world.pump()
      if ((r[6] ?? 0) > 0.12) deliverReads(r[7] ?? 1)
      await settle()
      for (const win of wins) {
        if (win.watches || !win.isOpen || win.store.standing().is !== 'here') continue
        win.watches = true
        for (const id of ['TST-1', 'TST-2']) win.store.watch({ view: { id } }, { issues: [id] })
      }
      check()
      noteHeld()
      // Whoever answered "theirs" for a text was told that it was put away, with the way back.
      // Or it is still in the field, as a part of what they wrote there since.
      for (const one of typed.values()) {
        if (one.letGo !== 'theirs' || one.how === 'comment') continue
        const win = wins.find(({ name }) => name === one.win)
        const wasSaid = win?.putAway.some((text) => text.includes(one.token)) === true
        if (win?.isOpen === true && !wasSaid && !hasDraft(win, one.token) && !heldBy(world, one.token)) {
          breaks('lost', `${one.token} lost to what was there, and the window didn't say that it was put away (${one.win}, step ${String(one.step)})`)
        }
        one.letGo = 'theirs, and it was said'
      }
    }

    // ---- Everything works again. Nobody decides anything. ----
    step = -1
    say('--- all is well again ---')
    for (const win of wins) win.net.stalled = false
    if (!world.alive) {
      await advance(1_500)
      world.start()
    }
    const calm = async (rounds: number, ms: number) => {
      for (let i = 0; i < rounds; i++) {
        world.pump()
        for (const flight of [...world.flights]) world.deliver(flight)
        await advance(ms)
      }
    }
    await calm(60, 250)
    await calm(16, 10_000)
    await calm(10, 250)
    check()
    noteHeld()

    for (const one of typed.values()) {
      const win = wins.find(({ name }) => name === one.win)
      if (!win || heldBy(world, one.token) || one.letGo !== undefined) continue
      const about = `${one.token} (${one.how}, ${one.win}, step ${String(one.step)}, promise ${one.promise ?? 'none'})`
      if (win.isOpen) {
        if (!shows(win, one.token)) breaks('lost', `${about}: not on the server, and the window doesn't say that it isn't saved`)
      } else {
        // Whoever closes a window that says "this needs you" or "kept only in this window" was told.
        const said = win.shownAtClose.get(one.token)
        const fates = world.fates.filter(({ net, op, at }) => net === win.name && at >= win.closedAt && tokensOf(op).includes(one.token))
        const refused = fates.find(({ fate }) => fate === 'refused')
        if (said === undefined) breaks('lost at closing', `${about}: the window closed without a word about it`)
        else if (said === 'saving' && win.closedHere && fates.length === 0) breaks('lost at closing', `${about}: it was "saving" when the window closed, and nothing was sent for it`)
        else if (said === 'saving' && win.closedHere && refused) breaks('refused at closing', `${about}: it was "saving" when the window closed, was sent, and was refused with nobody there to hear: ${refused.says ?? ''}`)
      }
    }

    // What somebody wrote into a draft is still in a draft, or was sent as a comment, or a window
    // says that it isn't saved. That the server had it once is not enough: another window may
    // have saved its own text over it since, and nobody took this one out of a field.
    const kept = JSON.stringify([[...world.data.drafts.values()], world.data.comments])
    for (const one of typed.values()) {
      // What older data doesn't have went with the backup, and whoever went back knows that.
      if (one.how !== 'draft' || one.letGo !== undefined || (one.step <= olderAt && !restored.has(one.token)) || kept.includes(one.token)) continue
      if (wins.some((win) => win.isOpen && shows(win, one.token))) continue
      // Of a window that is gone and never got it to the server, the rules about closing judge.
      if (!heldBy(world, one.token) && wins.find(({ name }) => name === one.win)?.isOpen !== true) continue
      breaks('gone from a draft', `${one.token} (${one.win}, step ${String(one.step)}, ${one.place}): in no draft, in no comment, and no window says so`)
    }

    // A posted comment must run the form’s callback, however long it took
    // and whatever was said in between. Not if its owner let the change go, or still has it in
    // the list, or went back to older data since.
    for (const [text, { win, about, step: sentAt, kept: wasKept }] of sentAsComment) {
      if (!win.isOpen || win.store.standing().is !== 'here' || sentAt <= olderAt) continue
      if (!world.data.comments.some(({ body }) => body === text)) continue
      const letGo = tokensIn(text).some((token) => typed.get(token)?.letGo === 'let go')
      const isListed = win.store.unsaved().some(({ op }) => JSON.stringify(op).includes(JSON.stringify(text)))
      const { drafts, states } = win.store.drafts(about)
      if (!wasKept && !letGo && !isListed && drafts['comment']?.text === text && states['comment']?.state === 'saved') {
        breaks('posted and still a draft', `${JSON.stringify(text)} (${win.name}, step ${String(sentAt)}, ${about}): it is a comment, and the field still has it as a draft`)
      }
    }

    for (const win of wins.filter(({ isOpen }) => isOpen)) {
      const { store, name } = win
      const standing = store.standing().is
      if (standing === 'starting' || standing === 'away') breaks('waits', `${name} is still ${standing}`)
      for (const one of store.unsaved()) {
        if (!one.needsYou && !(one.state === 'saving' && world.flights.length > 0)) breaks('waits', `${name}: ${one.state} for good: ${JSON.stringify(one.op).slice(0, 80)}`)
      }
      for (const one of typed.values()) {
        if (one.win === name && one.promise === 'waits' && one.how !== 'draft') {
          const isListed = store.unsaved().some(({ op }) => tokensOf(op).includes(one.token))
          if (!isListed) breaks('waits', `${name}: the promise of ${one.token} (${one.how}) never ended, and nothing is listed`)
        }
      }
      if (standing !== 'here') continue
      const mine = new Set(store.unsaved().filter(({ before }) => before === undefined).flatMap(({ op }) => tokensOf(op)))
      // What it shows is what is there, but for what it says isn't saved.
      const there = [...world.data.rows.values()]
      const shown = store.rows()
      if (shown.length !== there.length) breaks('shown is not what is there', `${name} shows ${String(shown.length)} issues, there are ${String(there.length)}`)
      for (const row of there) {
        const seen = store.row(row.id)
        if (!seen) breaks('shown is not what is there', `${name} doesn't show ${row.id}`)
        else if (!same(seen.claim, row.claim)) breaks('shown is not what is there', `${name} shows another claim on ${row.id}`)
        else if (seen.title !== row.title || seen.priority !== row.priority || seen.comments !== row.comments || seen.status !== row.status) {
          breaks('shown is not what is there', `${name} shows ${row.id} as ${JSON.stringify([seen.title, seen.priority, seen.comments, seen.status])}, there is ${JSON.stringify([row.title, row.priority, row.comments, row.status])}`)
        }
      }
      for (const id of ['TST-1', 'TST-2']) {
        const view = store.answered({ view: { id } }).answer as unknown as IssueView | undefined
        const expected = world.view(id)
        if (win.watches && !same(view, expected)) {
          breaks('shown is not what is there', `${name} shows ${id} as ${JSON.stringify(view)}, there is ${JSON.stringify(expected)}`)
        }
      }
      for (const [key, { value }] of world.data.drafts) {
        const text = (value as { text?: string } | null)?.text ?? ''
        const { about, name: part } = draftPlace(key)
        const seen = store.allDrafts().find((line) => line.about === about && line.name === part)?.text
        // Not if the window says that something about this draft isn't saved, such as putting it away.
        const isListed = store.unsaved().some(({ op, before }) => before === undefined && JSON.stringify(op).includes(JSON.stringify(key)))
        if (seen !== text && !isListed && !tokensIn(seen).some((token) => !win.heldBack.has(token) && shows(win, token))) {
          breaks('shown is not what is there', `${name} shows the draft ${key} as ${JSON.stringify(seen)}, there is ${JSON.stringify(text)}`)
        }
      }
      for (const { about, name: part, text, at } of store.allDrafts()) {
        const there = (world.data.drafts.get(`draft.${about}.${part}`)?.value as { text?: string } | undefined)?.text
        // allDrafts names the actual key. The field follows the issue to its current ID.
        if (at !== null && there !== text) breaks('shown is not what is there', `${name} has a saved time for ${about}.${part} but the words differ`)
        const shown = store.drafts(about)
        const id = world.idNow(about) ?? about
        const current = world.data.drafts.get(`draft.${id}.${part}`)?.value
        // A window opened after a move may know the draft by its own key only.
        const words = shown.drafts[part]?.text
        if (shown.states[part]?.state === 'saved' && words !== there && words !== textOf(current)) {
          breaks('shown is not what is there', `${name} says that the draft ${id}.${part} is saved as ${JSON.stringify(shown.drafts[part])}, there is ${JSON.stringify(current)}`)
        }
      }
      if (mine.size === 0 && store.pref('list.height') !== world.data.prefs['list.height']) {
        breaks('shown is not what is there', `${name} shows list.height as ${JSON.stringify(store.pref('list.height'))}, there is ${JSON.stringify(world.data.prefs['list.height'])}`)
      }
    }

    // ---- An hour in which nothing happens. ----
    // Answer the last tick’s claim refreshes before counting their timeouts at either end.
    await calm(1, 0)
    const sent = wins.map(({ net }) => net.sent.length)
    const timers = clock.timers()
    await calm(360, 10_000)
    await calm(1, 0)
    wins.forEach(({ net, name, isOpen }, i) => {
      const more = net.sent.length - (sent[i] ?? 0)
      if (more > (isOpen ? 400 : 0)) breaks('grows', `${name} sent ${String(more)} calls in an hour in which nothing happened${isOpen ? '' : ', and it is closed'}`)
    })
    if (clock.timers() > timers + 4) breaks('grows', `${String(clock.timers() - timers)} more timers after an hour in which nothing happened`)
    if (world.streams.size > wins.filter(({ isOpen }) => isOpen).length) breaks('grows', `${String(world.streams.size)} streams for ${String(wins.filter(({ isOpen }) => isOpen).length)} windows`)

    // ---- Then whoever sits there lets go of everything. ----
    for (const win of wins.filter(({ isOpen }) => isOpen)) {
      for (let i = 0; i < 5; i++) {
        for (const one of win.store.unsaved()) one.drop()
        await calm(4, 250)
      }
      const left = win.store.unsaved()
      if (left.length > 0 && win.store.standing().is === 'here') {
        breaks('grows', `${win.name}: ${String(left.length)} can't be let go: ${left.map(({ state, says }) => `${state}: ${says}`).join(' | ').slice(0, 200)}`)
      }
    }

    // Let the network settle so a lost answer cannot hide a second refusal.
    // Pick a surviving issue and window, or open another if the key has changed.
    const [pick = 0, which = 0, choice = 0] = tape[0] ?? []
    const ids = [...world.data.rows.keys()]
    const id = ids[Math.floor(pick * ids.length)]
    if (id && tape.length > 0) {
      const { store, net, name } = wins.find((win) => win.isOpen && win.store.standing().is === 'here') ?? open()
      await calm(5, 250)
      const what = { issue: id }
      if (which < 0.5) {
        const field = 'proof_level'
        const now = choice < 0.5 ? null : 'checks'
        say(`${name} sees the level of ${id} change again to ${String(now)}`)
        const op = { view: { id } }
        store.watch(op, { issues: [id] })
        world.edit([{ what, changes: [{ field, from: null, to: 'agent' }] }])
        store.edit([{ what, changes: [{ field, from: null, to: 'owner' }] }]).catch(() => undefined)
        await calm(5, 250)
        const [one] = store.unsaved()
        const first = store.said(op).answer as IssueView | undefined
        if (!first || store.issueValue(field, first) !== 'agent') breaks('old value in the question', `${id}: the first level was agent`)
        world.edit([{ what, changes: [{ field, from: 'agent', to: now }] }])
        await calm(5, 250)
        const view = store.said(op).answer as IssueView | undefined
        const shown = view && store.issueValue(field, view)
        one?.answer('mine', shown)
        await calm(5, 250)
        if (one?.both?.now !== 'agent' || shown !== now || world.view(id)?.own_proof_level !== 'owner') {
          breaks('old value in the question', `${id}: showed ${JSON.stringify(shown)}, expected ${String(now)}`)
        }
      } else {
        const changes: Change[] = [
          { field: 'touches', from: [], to: ['mine.rs'] },
          { field: 'done_means', from: [], to: [{ text: 'It runs' }] },
        ]
        if (choice < 0.5) changes.reverse()
        say(`${name} saves the lists of ${id} again after another window changes them`)
        store.call({ edit_issue: { id, changes, blocked_by: [], not_blocked_by: [] } }).catch(() => undefined)
        const first = world.flights.find(({ net: from, call: { op } }) => from === net && typeof op === 'object' && 'edit_issue' in op)
        if (first) first.said = new Refused(400, { message: 'Try again.', detail: null, life: null })
        await calm(5, 250)
        const [one] = store.unsaved()
        world.edit([{ what, changes: [
          { field: 'touches', from: [], to: ['other.rs'] },
          { field: 'done_means', from: [], to: [{ text: 'It holds' }] },
        ] }])
        one?.again()
        await calm(5, 250)
        const saved = world.view(id)
        if (one?.state !== 'refused' || !same(saved?.touches, ['mine.rs']) || saved?.done_means[0]?.text !== 'It runs') {
          breaks('old list on retry', `${id}: the retry did not save both lists`)
        }
      }
    }
    // Two boxes in one window, then a box in another. The other window answers
    // between the two saves or after them. Only the server can order different windows.
    if (id && tape.length > 0) {
      const [a = 0, b = 0, c = 0, d = 0, e = 0] = tape.at(-1) ?? []
      const first = wins.find((win) => win.isOpen && win.store.standing().is === 'here') ?? open()
      const other = wins.find((win) => win !== first && win.isOpen && win.store.standing().is === 'here') ?? open()
      await calm(6, 250)
      const backup = world.backups.length
      if (how.backups) world.backUp()
      const ask = 1 + Math.floor(a * 10)
      const answer = (text: string) => ({ owner: { answer: { ask, answer: text } } })
      const pass = b < 0.5
      const check = (yes: boolean) => ({ check: { id, pass: yes, text: yes ? 'It works' : 'Try again' } })
      const send = (win: Win, op: ReturnType<typeof answer | typeof check>) => {
        say(`${win.name} sends ${JSON.stringify(op)}`)
        return win.store.send(op).answer.then(() => true, () => false)
      }
      const flight = (win: Win) => world.flights.find((one) => one.net === win.net && isWrite(one))
      // Only a question the owner can settle should offer a yes.
      const join = { from: 1, into: 2, seen: null }
      const line = { id: 1, text: 'It works' }
      const labels = a < 0.5
      const mark = b < 0.5 ? 'shown' : null
      const change: Change = { field: 'done_means', from: [{ ...line, met: null }], to: [{ ...line, met: { proof: 'Mine' } }] }
      const op = labels ? { owner: { join_labels: join } } : { edit: [{ what: { issue: id }, changes: [change] }] }
      const detail = labels ? { field: 'labels', what: 'Size', now: { issues: 1, projects: 0, mark } }
        : { field: 'done_means', what: id, now: [{ ...line, met: { proof: 'Theirs' } }] }
      const result = first.store.call(op).catch(() => undefined)
      const pending = flight(first)
      if (!pending) throw new Error('The change never went.')
      pending.said = new Refused(409, { message: 'Look again.', detail })
      world.deliver(pending)
      await result
      const conflict = first.store.unsaved().find((one) => same(one.op, op))
      if (labels && mark) {
        conflict?.answer('mine')
        if (!same(flight(first)?.call.op, { owner: { join_labels: { ...join, seen: mark } } })) breaks('wrong answer', 'The join lost the mark of the losses shown.')
      } else {
        if (conflict?.state !== 'refused' || conflict.both) breaks('wrong answer', 'A yes cannot settle this conflict: ' + detail.field)
        conflict?.drop()
      }
      await calm(5, 250)
      for (const checking of [false, true]) {
        const old = checking ? check(!pass) : answer('First')
        const last = checking ? check(pass) : answer('Last')
        const before = send(first, old)
        const sent = flight(first)
        if (!sent) throw new Error('The first choice never went.')
        // A check can only succeed once. A question can be answered again.
        const refused = checking || c < 0.5
        if (refused) sent.said = new Refused(400, { message: 'Try again.', detail: null, life: null })
        if (d < 0.5) world.deliver(sent)
        await settle()
        const stale = first.store.unsaved().find(({ op }) => same(op, old))
        const latest = send(first, last)
        if (d >= 0.5) {
          if (flight(first) !== sent || world.flights.some(({ call }) => same(call.op, last))) breaks('replaced choice', 'The second went before the first reply.')
          if (refused) world.deliver(sent)
          else world.lose(sent, true)
        }
        await settle()
        if (first.store.unsaved().some(({ op }) => same(op, old))) breaks('replaced choice', JSON.stringify(old))
        const elsewhere = async () => {
          const saved = send(other, answer('Elsewhere'))
          const there = flight(other)
          if (!there) throw new Error('The other window never sent its answer.')
          world.deliver(there)
          await settle()
          if (!(await saved)) breaks('wrong answer', 'The other window heard no yes.')
        }
        if (!checking && e < 0.5) await elsewhere()
        // A draft of the first reason can go ahead of the check.
        const next = world.flights.find(({ net, call }) => net === first.net && same(call.op, last))
        if (next) world.lose(next, true)
        else if (checking) breaks('wrong answer', 'The course missed the reply to the last check.')
        await calm(20, 500)
        if (!checking && e >= 0.5) await elsewhere()
        stale?.again()
        await calm(6, 250)
        const expected = checking ? pass : e < 0.5 ? 'Last' : 'Elsewhere'
        const actual = checking ? world.data.checks.get(id) : world.data.answers.get(ask)
        if (!(await latest) || (await before) === refused || actual !== expected) {
          breaks('wrong answer', `Expected ${String(expected)}, found ${String(actual)} for ${JSON.stringify(last)}`)
        }
        if (first.store.unsaved().some(({ op }) => same(op, old))) breaks('replaced choice', JSON.stringify(old))
      }

      const [drop = 0, undo = 0, restart = 0, done = 0, late = 0, proof = 0, after = 0] = tape[0] ?? []
      if (late < 0.2) {
        // The move takes my draft. Another window still writes under the old ID.
        const issue = world.agentCreates()
        const shown = world.view(issue)?.title ?? ''
        first.store.watch({ view: { id: issue } }, { issues: [issue] })
        await calm(4, 250)
        first.store.write(issue, 'title', 'Mine', shown)
        world.agentEdits(issue, 'title', 'Theirs')
        first.store.saveField({ issue }, 'title', 'shown')?.catch(() => undefined)
        first.store.saveDrafts()
        await calm(6, 250)
        const question = first.store.unsaved().find(({ both }) => both?.mine === 'Mine')
        first.store.call({ owner: { move_to_team: { ids: [issue], team: 'OTH', had: {} } } }).catch(() => undefined)
        await calm(8, 250)
        const text = late < 0.1 ? 'Other' : 'Theirs'
        other.store.write(issue, 'title', text)
        other.store.saveDrafts()
        await calm(10, 250)
        const now = world.idNow(issue) ?? issue
        if (!question || now === issue || first.store.drafts(now).drafts['title']?.text !== `Mine ${text}`) breaks('threw', 'The late draft never joined mine.')
        question?.answer('theirs', 'Theirs')
        await calm(8, 250)
        if (first.store.drafts(now).drafts['title']?.text !== (text === 'Other' ? text : undefined) || !first.putAway.includes('Mine')) {
          breaks('put away and still in its field', 'The title joined after a move was not put away.')
        }
      }

      // A further pair meets a fault, a lost reply or a page thrown away.
      const old = answer('Before the break')
      const last = answer('After the break')
      first.store.call(old).catch(() => undefined)
      const sent = flight(first)
      if (!sent) throw new Error('The answer never went.')
      if (drop < 0.2) {
        world.fault(sent, done < 0.5)
        await settle()
        const back = first.store.unsaved().find(({ op }) => same(op, old))?.drop()
        first.store.call(last).catch(() => undefined)
        const newer = flight(first)
        if (!newer) throw new Error('The second answer never went.')
        world.fault(newer, false)
        await settle()
        first.store.unsaved().find(({ op }) => same(op, last))?.drop()
        if (!back || back() || !first.store.unsaved().some(({ op }) => same(op, old))) breaks('replaced choice', 'Undo refused after both answers were let go.')
      } else if (how.closes && drop < 0.4) {
        first.store.call(last).catch(() => undefined)
        const before = first.net.sent.length
        first.store.close()
        first.isOpen = false
        const sentAtClose = first.net.sent.slice(before).map(({ op }) => op)
        if (!same(sentAtClose, [last])) breaks('wrong answer', 'The page did not send just the last answer at closing.')
      } else {
        first.store.call(last).catch(() => undefined)
        const newKey = how.alwaysNewKey || (how.newKeys && restart < 0.2)
        const older = how.backups && restart > 0.7
        const restore = undo < 0.5
        const between = (newKey || older) && after < 0.5
        const name = proof < 0.5 ? 'prove' : 'check'
        const reason = name === 'prove' ? 'My proof' : 'My reason'
        const choiceWith = (text: string) => name === 'prove'
          ? { prove: { id, line: 1, text, attachment: null } }
          : { check: { id, pass: !text, text } }
        const replacement = choiceWith(name === 'prove' ? 'Another proof' : '')
        if (newKey || older) {
          other.store.call(choiceWith(reason)).catch(() => undefined)
          other.store.call(replacement).catch(() => undefined)
        }
        world.kill((one) => one === sent && done < 0.5)
        await settle()
        await advance(2500)
        const back = first.store.unsaved().find(({ op }) => same(op, last))?.drop()
        if (!back || !first.store.unsaved().some(({ op }) => same(op, old))) breaks('replaced choice', 'The earlier answer is hidden after letting go.')
        const third = answer('Third')
        const twice = newKey && restore && between
        if (twice) first.store.call(third).catch(() => undefined)
        const undoThird = twice ? first.store.unsaved().find(({ op }) => same(op, third))?.drop() : undefined
        const again = between ? other.store.unsaved().find(({ op }) => same(op, replacement))?.drop() : undefined
        if (restore && !between && back?.()) breaks('replaced choice', 'Undo failed while away.')
        world.start({ newKey, ...(older && { backup }) })
        await calm(22, 500)
        if (between) {
          if (restore && back?.()) breaks('replaced choice', 'Undo failed after the restart.')
          if (twice && (!undoThird || undoThird())) breaks('replaced choice', 'The third answer could not be restored.')
          if (!again || again()) breaks('replaced choice', 'The choice with words could not be restored.')
          await calm(6, 500)
        }
        const expected = twice ? third : restore ? last : old
        const left = first.store.unsaved()
        if (newKey || older) {
          const held = left.find(({ op }) => same(op, expected))
          if (!held?.needsYou) breaks('replaced choice', 'The held answer is missing.')
          if (restore && left.some(({ op }) => same(op, old))) breaks('replaced choice', 'The earlier answer stayed after Undo.')
          if (restore && newKey && held?.says !== words.overOlder) breaks('replaced choice', 'The earlier answer may have been saved.')
          if (restore) {
            held?.drop()
            if (first.store.unsaved().some(({ op }) => same(op, old))) breaks('replaced choice', 'The earlier answer was only hidden.')
          }
          // An older draft can sit in Not saved beside the current one.
          const kept = other.store.unsaved().some(({ op, needsYou, says }) => {
            const draft = prefOf(op)
            return needsYou && says === words.otherData && draft?.key === `draft.${id}.${name}` && textOf(draft.value) === reason
          })
          if (newKey ? !hasDraft(other, reason) : !kept) breaks('lost', reason)
          if (textOf(world.data.drafts.get(`draft.${id}.${name}`)?.value)?.includes(reason)) breaks('other data', reason)
        } else if (world.data.answers.get(ask) !== expected.owner.answer.answer || left.some(({ op }) => same(op, last) || same(op, old))) {
          breaks('wrong answer', 'The surviving answer was not saved after a restart.')
        }
      }
    }

    // The same names in a backup can belong to a different issue.
    if (how.backups && !how.alwaysNewKey && how.closes && pick < 0.25) {
      const issue = world.agentCreates()
      const win = open()
      const retry = open()
      const past = open()
      const { store, net } = win
      await calm(6, 250)
      store.write(issue, 'comment', 'Backup draft')
      store.write(issue, 'description', 'Backup description')
      store.saveDrafts()
      await calm(6, 250)
      const once = { comment: { id: issue, body: 'Before the backup' } }
      retry.store.call(once).catch(() => undefined)
      const lost = world.flights.find((one) => one.net === retry.net && same(one.call.op, once))
      if (!lost) throw new Error('The comment never went.')
      world.fault(lost, true)
      const backup = world.backups.length
      world.backUp()
      world.agentEdits(issue, 'title', 'Different title')
      await calm(6, 250)
      const refuse = async () => {
        const sent = world.flights.find((one) => one.net === net && isWrite(one))
        if (!sent) throw new Error('The expected change never went.')
        sent.said = new Refused(400, { message: 'Try again.', detail: null })
        world.deliver(sent)
        await settle()
      }
      const comment = (body: string) => store.call({ comment: { id: issue, body } }).catch(() => undefined)
      const check = (text: string) => store.call({ check: { id: issue, pass: !text, text } }).catch(() => undefined)
      const title = (from: string, to: string) => store.edit([{ what: { issue }, changes: [{ field: 'title', from, to }] }]).catch(() => undefined)
      const refused = comment('Try twice')
      await refuse()
      await refused
      const undo = store.unsaved()[0]?.drop()
      undo?.()
      store.unsaved()[0]?.again()
      await calm(6, 250)
      undo?.()
      if (store.unsaved().length) breaks('twice', 'A saved comment returned after a second Undo.')

      const earlier = check('Old reason')
      await refuse()
      await earlier
      const changed = title('Before', 'Old title')
      await calm(6, 250)
      await changed
      if (!store.unsaved().some(({ state }) => state === 'changed')) breaks('threw', 'No title conflict before the backup.')
      // The middle answer carries the first one's words until the last one comes back.
      const answer = (text: string) => ({ owner: { answer: { ask: 1, answer: text } } })
      const dropped = (name: string) => past.store.unsaved().find(({ op }) => callName(op) === name)?.drop()
      past.store.call(answer('My words')).catch(() => undefined)
      const sentAnswer = world.flights.find((one) => one.net === past.net && isWrite(one))
      if (!sentAnswer) throw new Error('The answer never went.')
      world.fault(sentAnswer, false)
      await settle()
      const oldest = dropped('answer')
      past.store.call(answer('My words, updated')).catch(() => undefined)
      past.store.call(answer('Yes')).catch(() => undefined)
      world.kill(() => false)
      await advance(2500)
      const newest = dropped('answer')
      const what = { issue }
      past.store.edit([{ what, changes: [{ field: 'priority', from: 0, to: 2 }] }]).catch(() => undefined)
      const single = dropped('edit')
      const changes: Change[] = [{ field: 'priority', from: 0, to: 3 }, { field: 'title', from: 'Before', to: 'My new title' }]
      past.store.edit([{ what, changes }]).catch(() => undefined)
      const choose = (pass: boolean) => ({ check: { id: issue, pass, text: '' } })
      retry.store.call(choose(false)).catch(() => undefined)
      const backFirst = retry.store.unsaved().find(({ op }) => callName(op) === 'check')?.drop()
      retry.store.call(choose(true)).catch(() => undefined)
      store.write(issue, 'comment', 'Old comment')
      store.write(issue, 'description', null)
      store.saveDrafts()
      const priority = (to: number) => store.edit([{ what: { issue }, changes: [{ field: 'priority', from: 0, to }] }]).catch(() => undefined)
      const earlierPriority = priority(3)
      const before = net.sent.length
      world.start({ backup })
      await calm(22, 500)
      await earlierPriority
      if (which < 0.5) newest?.()
      oldest?.()
      if (which >= 0.5) newest?.()
      const both = choice < 0.5 ? dropped('edit') : undefined
      single?.()
      both?.()
      const left = past.store.unsaved().map(({ op }) => op)
      if (!same(left.filter((op) => callName(op) === 'answer'), [answer('Yes')]) || !left.some((op) => textOf(prefOf(op)?.value)?.includes('My words'))) {
        breaks('lost', 'Undo lost the last answer or the words of the first.')
      }
      const edits = left.filter((op) => callName(op) === 'edit')
      if (!same(edits, [{ edit: [{ what, changes }] }])) breaks('replaced choice', 'Undo must keep only the two-field edit and its title.')
      retry.store.unsaved().find(({ op }) => same(op, once))?.again()
      await calm(5, 250)
      if (world.data.comments.filter(({ body }) => body === once.comment.body).length !== 1 || retry.store.unsaved().some(({ op }) => same(op, once))) {
        breaks('twice', 'The backup must have the comment once after retry.')
      }
      if (retry.store.leave() !== 'needs_you') breaks('lost at closing', 'An earlier check still needs an answer.')
      const backLast = choice < 0.5 ? retry.store.unsaved()[0]?.drop() : undefined
      const why = backFirst?.()
      backLast?.()
      const checks = retry.store.unsaved().filter(({ op }) => callName(op) === 'check')
      if (why !== (backLast ? undefined : words.newerChoice) || checks.length !== 1 || !same(checks[0]?.op, choose(true))) {
        breaks('replaced choice', 'Undo left the wrong checks from before the backup.')
      }
      const draft = () => store.drafts(issue).drafts['comment']?.text
      if (draft() !== 'Backup draft') breaks('shown is not what is there', 'The earlier draft hid the backup draft.')
      const earlierDraft = store.unsaved().find(({ op }) => textOf(prefOf(op)?.value) === 'Old comment')
      const back = earlierDraft?.drop()
      if (!back || back() || draft() !== 'Backup draft') breaks('lost', 'Undo of the earlier comment draft.')
      const removal = store.unsaved().find(({ op }) => prefOf(op)?.key === `draft.${issue}.description`)
      removal?.again()
      await calm(5, 250)
      if (removal || store.drafts(issue).drafts['description']?.text !== 'Backup description') breaks('other data', 'An earlier removal could clear the backup draft.')
      const refusedPriority = priority(2)
      await refuse()
      await refusedPriority
      store.unsaved().find(({ before, op }) => before !== undefined && changesOf(op).some(({ change }) => change.field === 'priority'))?.again()
      await calm(5, 250)
      if (world.view(issue)?.priority !== 3 || store.unsaved().some(({ op }) => changesOf(op).some(({ change }) => change.field === 'priority'))) {
        breaks('replaced choice', 'Taking the earlier priority along left the refused priority in the list.')
      }
      const newTitle = title(world.view(issue)?.title ?? '', 'New title')
      const newCheck = check('New reason')
      await calm(8, 250)
      await Promise.all([newTitle, newCheck])
      const newComment = comment('New comment')
      await refuse()
      await newComment
      store.leave('last')
      await calm(8, 250)
      store.close()
      win.isOpen = false
      const sent = JSON.stringify(net.sent.slice(before))
      const kept = JSON.stringify(store.unsaved().filter(({ says }) => says === words.otherData).map(({ op }) => op))
      for (const text of ['Old title', 'Old reason', 'Old comment']) {
        if (sent.includes(text)) breaks('other data', text)
        if (!kept.includes(text)) breaks('lost', text)
      }
      if (textOf(world.data.drafts.get(`draft.${issue}.comment`)?.value) !== 'Backup draft\n\nNew comment' ||
          world.view(issue)?.title !== 'New title' || world.data.checks.get(issue) !== false || !sent.includes('New reason')) breaks('lost', 'The new words did not reach the backup.')

      if (how.newKeys) {
        // Lose the key after the window recognises the backup, before the rows arrive.
        const loading = open()
        await calm(6, 250)
        world.kill(() => false)
        await advance(2500)
        world.start({ backup })
        const rows = () => world.flights.find((one) => one.net === loading.net && callName(one.call.op) === 'rows')
        for (let n = 0; n < 22 && !rows(); n++) {
          world.pump()
          await advance(500)
        }
        const read = rows()
        if (!read) throw new Error('The backup was never asked for.')
        loading.store.write(issue, 'comment', 'While loading')
        read.said = new Refused(401, { message: 'Open a new window.', detail: null })
        world.deliver(read)
        await settle()
        const kept = loading.store.unshown().find(({ op }) => textOf(prefOf(op)?.value) === 'While loading')
        if (loading.store.standing().is !== 'over' || kept?.says !== words.over) breaks('lost', 'Words typed while the backup loaded were not kept for copying.')
      }
    }
  } catch (why) {
    breaks('threw', why instanceof Error ? `${why.message}\n${why.stack ?? ''}` : String(why))
  }
  for (const win of wins) if (win.isOpen) win.store.close()
  await settle()
  return broken
}

/** Whether the server ever had a text, in a field, a comment or a draft. */
function heldBy(world: World, token: string): boolean {
  if (world.had.has(token)) return true
  for (const text of world.had.keys()) if (text.includes(token)) return true
  return false
}

function countBy(all: string[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const one of all) counts.set(one, (counts.get(one) ?? 0) + 1)
  return counts
}
