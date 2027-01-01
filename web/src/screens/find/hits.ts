import type { IconName } from '../../icons/icons.ts'
import { hasWords } from '../../parts/plain.ts'
import type { FindHit } from '../../wire/FindHit.ts'
import type { Finds } from '../../wire/Finds.ts'
import type { Hit } from '../../wire/Hit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { counted } from '../said/said.ts'

/** What was found, and what the window knows about it besides. A file gives
    its name before the headings if the excerpt contains words from the file. */
export interface SearchHit extends Hit {
  match?: FindHit
  /** Where in the issue it was found: "Description", "Done means". The server says it as `place`. */
  where?: string | undefined
  /** The issue itself, for its status, its flag and who has it. */
  row?: IssueRow | undefined
}

export const alreadyShown = (hit: Hit, instant: ReadonlySet<string>) =>
  hit.kind === 'issue' && (hit.place === 'title' || hit.place === 'id') && instant.has(hit.id)

export type HitGroup = 'issues' | 'comments' | 'files' | 'brain' | 'pages' | 'chats' | 'notes'
export type HitChoice = 'all' | HitGroup

const names: Record<HitGroup, string> = { issues: 'Issues', comments: 'Comments', files: 'Files', brain: 'Shared brain', pages: 'Pages', chats: 'Chats', notes: 'Notes' }
const order = Object.keys(names) as HitGroup[]
export const hitChoices: readonly { id: HitChoice; name: string }[] = [
  { id: 'all', name: 'Everything' },
  ...order.map((id) => ({ id, name: names[id] })),
]

const groupOf = ({ kind }: Hit): HitGroup =>
  kind === 'chat' ? 'chats' : kind === 'code_note' || kind === 'page_note' ? 'notes' : kind === 'issue' ? 'issues' : kind === 'comment' ? 'comments' : kind === 'file' ? 'files' : kind === 'page' || kind === 'folder_note' ? 'pages' : 'brain'

export function countOf(hits: readonly SearchHit[], choice: HitChoice): number {
  return choice === 'all' ? hits.length : hits.filter((one) => groupOf(one) === choice).length
}

/** The groups that have something, each hit with a key that stays the same when others come. A
    comment has only the ID of its issue, so what it says counts too. */
export function inGroups(hits: readonly SearchHit[], choice: HitChoice) {
  const times = new Map<string, number>()
  const keyed = hits.map((hit) => {
    const same = hit.match ? keyOf(hit.match) : `${hit.kind} ${hit.id} ${hit.by} ${hit.snippet}`
    const nth = times.get(same) ?? 0
    times.set(same, nth + 1)
    return { key: `${same} ${String(nth)}`, hit }
  })
  // Keep the order of the combined search, including hits that only share some words.
  if (hits[0]?.match) {
    const some = keyed.filter(({ hit }) => choice === 'all' || groupOf(hit) === choice)
    return some.length ? [{ id: 'all', name: 'Results', hits: some }] : []
  }
  return order
    .filter((id) => choice === 'all' || choice === id)
    .map((id) => ({ id, name: names[id], hits: keyed.filter(({ hit }) => groupOf(hit) === id) }))
    .filter((group) => group.hits.length > 0)
}

/** `owner` is what the server calls whoever reads this. */
export const nameOf = (by: string) => (by === 'owner' ? 'You' : by)

export function titleOf(hit: SearchHit): string {
  if (hit.kind === 'issue') return `${hit.id}, ${hit.title}`
  if (hit.kind === 'file') return hit.match?.heading[0] ?? hit.snippet
  if (hit.kind === 'code_note') return `Code note on ${hit.id}`
  return hit.kind === 'comment' ? `${nameOf(hit.by)} on ${hit.id}` : hit.title
}

/** The second line of a file hit: which issue it is on, and how many versions it has when
    there is more than one. */
export function aboutFile({ id, title, versions, place }: Hit): string {
  const issue = place === 'page_file' || id === '' ? title : title === '' ? id : `${id}, ${title}`
  const count = versions !== null && versions > 1 ? `, ${counted(versions, 'version')}` : ''
  return `On ${issue}${count}`
}

/** Before the words of a fact: who it is from. */
export function saidBy({ kind, by }: Hit): string | undefined {
  const verb = ({ learned: 'Learned', decision: 'Decided', rule: 'Rule' } as Record<string, string>)[kind]
  return verb && `${verb} by ${by === 'owner' ? 'you' : by}`
}

/** What was found, and for which words: an answer can come late, and after a newer one. `more`:
    the server has more than it sent. */
export interface Found {
  words: string
  hits: readonly SearchHit[]
  more?: boolean
  answer?: Finds
}

/** How many more results to ask for as the list scrolls. */
export const MOST = 200

/** What the page shows for the typed words. While the answer for them isn't there, what was
    found before stays as far as it fits them, and nothing says "Nothing found". */
export function whatShows(found: Found, words: string) {
  const typed = words.trim()
  const isNow = found.words.trim() === typed
  const fit = typed === '' ? [] : isNow ? found.hits : found.hits.filter((hit) => hasWords(`${titleOf(hit)} ${hit.snippet}`, typed))
  return {
    hits: fit,
    isSearching: typed !== '' && !isNow,
    isNothing: typed !== '' && isNow && fit.length === 0,
    isMore: isNow && found.more === true,
  }
}

/** Whose portrait stands beside it: an issue shows who has it now, everything else who wrote it. */
export function whoOf({ kind, row, by }: SearchHit): string | undefined {
  return kind === 'issue' ? row?.claim?.crew : by
}

/** Of anything else it is the shared brain's. */
export const hitIcons: Record<string, IconName | undefined> = { issue: 'todo', comment: 'comment', file: 'file', page: 'docs', folder_note: 'folder', chat: 'comment', code_note: 'comment', page_note: 'comment' }

export const reasons: Record<FindHit['why'], string> = {
  words: 'Same words',
  some_words: 'Some of the words',
  meaning: 'Means nearly the same',
  both: 'Same words and meaning',
}

/** A passage can share a name, an author and even all its words with another one. */
export const keyOf = ({ hit, at }: FindHit) => [hit.kind, hit.id, at.id, at.from, at.to].join(' ')

export const withPlace = (match: FindHit): SearchHit => ({ ...match.hit, match })

export const kindOf = (kind: string) => ({
  issue: 'Issue', comment: 'Comment', file: 'File', page: 'Page', folder_note: 'Note', code_note: 'Code note', page_note: 'Page note',
  chat: 'Chat', decision: 'Decision', rule: 'Rule', learned: 'Shared brain',
} as Record<string, string>)[kind] ?? 'Result'
