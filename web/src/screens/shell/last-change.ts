import { few } from '../../parts/listed.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import type { LastChange } from '../command/commands.tsx'
import { hasValues, knownInWords } from '../history/past.ts'

// Which change "Undo the last change" takes back, by ⌘Z and from the command menu.

/** What was changed in this window: the first event of the call, and which issues it changed.
    `text`: what was said of it, for what is no issue. */
export interface Made {
  event: number
  issues: readonly string[]
  text?: string | undefined
}

export interface Last extends LastChange {
  /** How many issues go back with it, besides the first one. */
  others: number
  /** Some calls name more issues than the history shows. */
  total?: number
  /** Those that it is about, as far as anybody knows: all of them for a change of this window. */
  issues: readonly string[]
  /** It was made in this window. */
  isMine: boolean
  /** What this window said of it then. */
  text?: string | undefined
}

/** What of the owner's history is here, the newest first. `lookedTo`: nothing older than this event
    was looked at. `null`: there is nothing older. */
export interface Here {
  lines: readonly HistoryLine[]
  lookedTo: number | null
}

// What was taken back, and the taking back itself, are over: else there would only ever be a way
// back and forth.
const canGo = ({ can_undo, undone, by, undoes }: HistoryLine) => can_undo && !undone && undoes == null && by === 'owner'

/** The history offers no undo for a filing: it leads to the trash, where one sees what goes along.
    Whoever has just filed it here knows, and the server takes it back by its event. And what was
    done again here takes back an undo, but is a change like any other: an undo itself is never
    noted as one. */
const canGoFromHere = (line: HistoryLine) => canGo({ ...line, undoes: null }) || (line.what === 'issue.create' && canGo({ ...line, can_undo: true }))

function inWords(line: HistoryLine): LastChange {
  const did = knownInWords(line)?.replace(/^You /, 'you ') ?? 'you changed something'
  const words = line.issue === null ? did.charAt(0).toUpperCase() + did.slice(1) : `${line.issue}, ${did}`
  return {
    event: line.event,
    words: line.together > 0 ? `${words}, and ${line.together === 1 ? 'another issue' : `${String(line.together)} other issues`}` : words,
    ...(hasValues(line) && { values: [line.before ?? 'nothing', line.after ?? 'nothing'] as const }),
  }
}

export function issuesOf(line: HistoryLine, lines: readonly HistoryLine[]) {
  const same = lines.filter((one) => one.event === line.event || (line.step !== null && one.step === line.step))
  return [...new Set(same.flatMap(({ issue }) => issue ?? []))]
}

/** To take these back moves a whole thing to Trash, perhaps one from long ago. The history offers that
    at its line. ⌘Z only does it for what this window has just added. */
const added = new Set(['team.add', 'project.add', 'page.new', 'comment.add', 'attachment.add', 'link.add', 'status.add'])

const none: ReadonlySet<number> = new Set()

/** The newest change that this window made and that can still go back. If there is none, the newest
    one of the owner's in the history, apart from what was `added`. `mine`: the last one last. `needsMore`: the lines don't go
    back far enough to be sure. `going`: events that are being taken back, or were just now. The
    history doesn't know yet, and the next ⌘Z can come before it does. */
export function decide(mine: readonly Made[], { lines: all, lookedTo }: Here, going: ReadonlySet<number> = none): { last: Last | null; needsMore: boolean } {
  const newest = all[0]?.event ?? 0
  // All of a call goes back together. A step has the number of its first event, and that one can be
  // further back than these lines go.
  const steps = new Set([...going, ...all.flatMap(({ event, step }) => (going.has(event) && step !== null ? [step] : []))])
  const lines = all.filter(({ event, step }) => !going.has(event) && (step === null || !steps.has(step)))
  for (const { event, issues, text } of mine.toReversed()) {
    if (going.has(event)) continue
    const of = { others: Math.max(0, issues.length - 1), issues, isMine: true, ...(text !== undefined && { text }) }
    const its = lines.find((line) => line.event === event)
    const line = its && lines.find((one) => (one === its || (one.step !== null && one.step === its.step)) && canGoFromHere(one))
    if (line) return { last: { ...inWords(line), event, ...of, ...(issues.length === 0 && { issues: issuesOf(line, lines) }) }, needsMore: false }
    // It is on its way into the history, or further back than what is here.
    const isFurther = lookedTo !== null && event < lookedTo
    if (event > newest || isFurther) return { last: { event, words: `${issues.length > 0 ? few(issues) : (text?.replace(/\.$/, '') ?? 'A change')}${isFurther ? '' : ', just now'}`, ...of }, needsMore: isFurther }
  }
  const whole = new Set(lines.flatMap(({ event, step, what }) => (added.has(what) ? [step ?? event] : [])))
  const line = lines.find((one) => canGo(one) && !whole.has(one.step ?? one.event))
  if (!line) return { last: null, needsMore: lookedTo !== null }
  const issues = issuesOf(line, lines)
  const total = line.together + Number(line.issue !== null)
  return { last: { ...inWords(line), others: line.together, issues, isMine: false, ...(total > issues.length && { total }) }, needsMore: false }
}
