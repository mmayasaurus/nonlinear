import { restAfter } from '../../parts/drafts.ts'
import { askOfDraft } from '../../parts/question.tsx'
import { checkOfDraft } from '../../parts/verdict.tsx'
import { Lost } from '../../store/carrier.ts'
import type { Store } from '../../store/store.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { newLineOf, type Place } from './props.ts'

// Words that were sent are a draft until the server has said yes. If the page is loaded again in
// between, nobody hears that yes, and the words would stand in their field again, although they
// are saved: a second press would make a second comment. So the window notes what is on its way,
// and the page that comes next looks whether it got there.

interface Noted {
  /** The ID that the issue had then. */
  issue: string
  place: Place
  words: string
  /** When it was sent. */
  at: number
  /** The comments or lines of "Done means" that said the same already. */
  had?: readonly number[]
}

const KEY = 'nonlinear.sent'
/** In milliseconds. The last call of a page that goes can still be on its way to the server while
    the next page looks. */
const LAST_CALL = 2_000

/** Everything else is kept by the server. This is only about the one page that a reload ends, and
    goes with its window. */
// eslint-disable-next-line no-restricted-globals -- the one thing that only the browser can know
const notes = () => sessionStorage

const isNoted = (one: unknown): one is Noted => {
  if (typeof one !== 'object' || one === null) return false
  const { issue, place, words, at, had } = one as Partial<Record<keyof Noted, unknown>>
  return typeof issue === 'string' && typeof place === 'string' && typeof words === 'string' && typeof at === 'number' && (had === undefined || Array.isArray(had))
}

function read(): readonly Noted[] {
  try {
    const all: unknown = JSON.parse(notes().getItem(KEY) ?? '[]')
    return Array.isArray(all) ? all.filter(isNoted) : []
  } catch {
    // The browser keeps nothing for this page.
    return []
  }
}

/** From the page before this one. */
let before = read()
let mine: readonly Noted[] = []

function write() {
  try {
    const all = [...before, ...mine]
    if (all.length === 0) notes().removeItem(KEY)
    else notes().setItem(KEY, JSON.stringify(all))
  } catch {
    // Then the words only stand there again after a reload, as a draft.
  }
}

/** Notes words that are on their way, until what this gives back is called. */
export function noteWords(issue: string, place: Place, words: string | null, had?: readonly number[]): () => void {
  if (words === null || words.trim() === '') return () => undefined
  const one: Noted = { issue, place, words, at: Date.now(), ...(had && had.length > 0 && { had }) }
  mine = [...mine, one]
  write()
  return () => {
    if (!mine.includes(one)) return
    mine = mine.filter((other) => other !== one)
    write()
  }
}

/** Descriptions and edits to existing comments keep their indentation and line breaks. */
function sameWords({ place, words }: Pick<Noted, 'place' | 'words'>, text: string | null | undefined) {
  return place === 'description' || place.startsWith('comment ') ? text === words : text?.trim() === words.trim()
}

/** Whether an issue has words that were sent from a place of its page. */
export function hasWords(issue: Pick<IssueView, 'title' | 'description' | 'done_means' | 'comments' | 'asks'>, { place, words, at, had = [] }: Omit<Noted, 'issue'>): boolean {
  const isIt = (text: string | null | undefined) => sameWords({ place, words }, text)
  if (place === 'title' || place === 'description') return isIt(issue[place])
  // Somebody may write the same words twice on purpose, so an older one doesn't count.
  if (place === 'comment' || checkOfDraft(place)) return issue.comments.some((one) => one.author === 'owner' && one.at >= at - 1_000 && isIt(one.body) && !had.includes(one.id))
  if (newLineOf(place) !== null) return issue.done_means.some(({ id, text }) => !had.includes(id) && isIt(text))
  const ask = askOfDraft(place)
  if (ask !== null) return issue.asks.some(({ id, answer }) => id === ask && isIt(answer))
  const [, kind, number] = /^(line|tick|comment) (\d+)$/.exec(place) ?? []
  const id = Number(number)
  if (kind === 'comment') return issue.comments.some((one) => one.id === id && isIt(one.body))
  const line = issue.done_means.find((one) => one.id === id)
  return kind === 'line' ? isIt(line?.text) : kind === 'tick' && line?.met_at != null && isIt(line.proof)
}

/** Calls `then` once Nonlinear answers. If it does already, and only one call broke, in a moment. */
function onceHere(store: Store, then: () => void) {
  if (store.standing().is === 'here') {
    setTimeout(then, LAST_CALL)
    return
  }
  const end = store.subscribe(() => {
    if (store.standing().is !== 'here') return
    end()
    then()
  })
}

/** Takes the words out of their fields that the page before this one sent, and that are saved. They
    stay noted until the server has said whether they are: else a second press after the next load
    would send them again. Those of every issue: one can have gone to another team since, and only
    the server knows which page it has now. */
export function takeOutSaved(store: Store) {
  for (const issue of new Set(before.map((one) => one.issue))) takeOut(store, issue)
}

/** Those that were sent from the page of one issue. `issue`: the ID that it had then. */
function takeOut(store: Store, issue: string) {
  const look = async (isLast: boolean) => {
    const its = before.filter((one) => one.issue === issue)
    if (its.length === 0) return
    const view = await store.call({ view: { id: issue } })
    const now = view.id
    for (const one of its) {
      // Another look can have been quicker.
      if (!before.includes(one)) continue
      const isSaved = hasWords(view, one)
      if (isSaved) {
        const draft = store.drafts(now).drafts[one.place]
        if (sameWords(one, draft?.text)) store.write(now, one.place, null)
        // Somebody has gone on writing. Only for something new is that a thing of its own.
        else if (one.place === 'comment' || newLineOf(one.place) !== null) store.write(now, one.place, restAfter(draft, one.words)?.text ?? null)
      }
      if (isSaved || isLast) before = before.filter((other) => other !== one)
    }
    write()
    if (its.some((one) => before.includes(one))) setTimeout(() => { go(true) }, LAST_CALL)
  }
  const go = (isLast: boolean) => {
    look(isLast).catch((why: unknown) => {
      // Of an issue in the trash nobody can say it now. The next page of it asks again.
      if (why instanceof Lost) onceHere(store, () => { go(isLast) })
    })
  }
  go(false)
}
