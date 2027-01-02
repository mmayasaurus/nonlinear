import { answerIn } from '../../store/in-parts.ts'
import type { Answered, GoesBy } from '../../store/store.ts'
import type { RoomPage } from '../../wire/RoomPage.ts'
import type { Line, RoomId, SaidId } from './made-of.ts'
import { saidKey } from './words.ts'

// A long room is read in parts. Each older part has a fixed place, so a new message moves none of them,
// and only the newest part is asked for again. In a room of 3,000 messages all 60 were asked for anew,
// one after the other.

export interface Part { window: { room_page: { room: RoomId; before: SaidId | null; limit: number } } }
type SaidLine = Extract<Line, { said: unknown }>

/** So many messages more come at a press, and so many are in an older part. */
export const STEP = 50
/** So many are in the newest part once there are older ones. Between it and the next part new ones have
    room: `room()` in crates/core/src/rooms/mod.rs gives no more at once. */
const NEWEST = 100

const numberOf = ({ said: { id } }: SaidLine) => 'message' in id ? id.message : id.comment

/** The messages of one part, the newest first, with who has read them. They stay the same objects for as
    long as the part does: then the screen doesn't draw them again. */
const made = new WeakMap<RoomPage, SaidLine[]>()
function linesOf(page: RoomPage): SaidLine[] {
  const known = made.get(page)
  if (known) return known
  const receipts = new Map<string, Map<number, number>>()
  for (const [post, crew, at] of page.read_by) {
    const key = saidKey(post)
    receipts.set(key, (receipts.get(key) ?? new Map<number, number>()).set(crew, at))
  }
  const decisions = new Map<string, { decision: number }[]>()
  for (const [post, decision] of page.decisions) {
    const key = saidKey(post)
    decisions.set(key, [...(decisions.get(key) ?? []), { decision }])
  }
  const lines = page.lines.flatMap((line): SaidLine[] => {
    if (!('said' in line)) return []
    const { said } = line
    const readBy = receipts.get(saidKey(said.id)) ?? new Map<number, number>()
    for (const { to, state } of said.names) if (to !== null && 'read' in state) readBy.set(to, state.read)
    return [{ said: { ...said, readBy, became: decisions.get(saidKey(said.id)) ?? [], settled: null, opened_again: null } }]
    // The clock can go back, so only the numbers say what came first.
  }).sort((a, b) => numberOf(b) - numberOf(a))
  made.set(page, lines)
  return lines
}

interface Read {
  parts: readonly Part[]
  /** The newest part, which also has the questions and handoffs. */
  newest: RoomPage | undefined
  /** The newest first. */
  lines: readonly SaidLine[]
  hasMore: boolean
  isLoading: boolean
  problem: string | undefined
}

/** Puts the newest messages of a room together, `count` at least. While a part is on its way, what was
    there stays. As long as nothing is new it gives the same object. */
export function roomInParts(answered: (part: Part) => Answered<RoomPage>) {
  let last: { of: string; data: number; used: readonly unknown[]; read: Read } | undefined
  /** Where the older parts begin: each has what came before one of these numbers. */
  let places: number[] = []
  return (of: string, data: number, room: RoomId, count: number): Read => {
    const before = last?.of === of && last.data === data ? last : undefined
    if (!before) places = []
    const parts: Part[] = []
    const lines: SaidLine[] = []
    const used: unknown[] = [count, JSON.stringify(room)]
    let newest: RoomPage | undefined
    let [hasMore, isWhole, problem] = [true, true, undefined as string | undefined]
    for (let from: number | null = null; hasMore;) {
      const place = from === null ? null : typeof room === 'object' && 'issue' in room ? { comment: from } : { message: from }
      const part: Part = { window: { room_page: { room, before: place, limit: from === null && count > STEP ? NEWEST : STEP } } }
      parts.push(part)
      const said = answered(part)
      used.push(said)
      problem ??= said.problem
      const answer = answerIn(said, data)
      if (!answer) {
        isWhole = false
        break
      }
      newest ??= answer
      const its = linesOf(answer)
      const end = lines.at(-1)
      // Two parts can have the same message.
      lines.push(...(end ? its.filter((line) => numberOf(line) < numberOf(end)) : its))
      hasMore = answer.more
      const oldest = its.at(-1)
      if (lines.length >= count || !oldest) break
      // The next part begins at the earliest place that leaves nothing out. Without one it gets its own:
      // below the newest part far enough up that new messages don't reach it soon.
      const reach = numberOf(oldest)
      const known = places.filter((one) => one >= reach && (from === null || one < from))
      const next: number = known.length > 0 ? Math.min(...known) : numberOf((from === null ? its[STEP] : undefined) ?? oldest)
      if (known.length === 0) places.push(next)
      from = next
    }
    if (before && before.used.length === used.length && before.used.every((one, i) => one === used[i])) return before.read
    const read: Read = isWhole
      ? { parts, newest, lines, hasMore, isLoading: false, problem }
      : { parts, newest: before?.read.newest ?? newest, lines: before?.read.lines ?? lines, hasMore: before?.read.hasMore ?? false, isLoading: problem === undefined, problem }
    last = { of, data, used, read }
    return read
  }
}

/** What a part goes by. An older one only by what changes a message that is there already. */
export function roomGoesBy({ window: { room_page: { room, before } } }: Part): GoesBy {
  if (before !== null) return { parts: ['names', 'trash', 'brain'], said: true }
  const isOf = typeof room === 'object' && ('project' in room || 'issue' in room)
  return {
    issues: typeof room === 'object' && 'issue' in room ? [room.issue] : [],
    parts: isOf ? ['rooms', 'names', 'asks', 'trash', 'brain'] : ['rooms', 'names', 'trash', 'brain'],
  }
}
