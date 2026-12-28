import { listed } from '../../parts/listed.ts'
import { counted } from '../said/said.ts'

// As the core says it: `crates/wire/src/trash.rs`. These go when `web/src/wire/` has them.

export type TrashKind = 'issue' | 'comment' | 'file' | 'project' | 'label' | 'fact' | 'crew' | 'team'

export interface Holds {
  open_issues: number
  finished_issues: number
  projects: number
  labels: number
  files: number
  /** Of one file. For everything else it is 0. */
  versions: number
  comments: number
  facts: number
}

export interface TrashItem {
  kind: TrashKind
  id: string
  title: string
  /** Who put it there, as in the history, and when. */
  by: string
  at: number
  holds: Holds
  /** The ID of the issue that a comment or a file is on. */
  on: string | null
  /** Who wrote a comment or a fact. */
  author: string | null
  /** `decision`, `learned` or `rule`. */
  fact: string | null
  /** The name of a fact's project. */
  project: string | null
  outside: boolean
}

/** How many files of what was removed for good are still there, by what keeps them. */
export interface FilesThatStay {
  /** Somebody has sent the same file again and hasn't attached it yet. If nobody does, it
      goes by itself, a day or two later. */
  sent_again: number
  /** It may belong to a newer copy of the owner's data. It never goes by itself. */
  maybe_of_a_newer_copy: number
}

export interface Trash {
  /** The newest first. */
  items: readonly TrashItem[]
  /** Until when some backup that is there now has what is removed for good today. That goes
      for words. What was in files stays in a backup folder for as long as the folder is there. */
  in_backups_until: number | null
  /** Other copies of the database, from before a start or an upgrade. */
  other_copies: number
  /** Traces of something that was removed can still be in Nonlinear's files, because something
      else was reading them, or because a file stays. */
  unfinished: boolean
  /** The files of it that are still there, although nothing that is left has them. */
  files_that_stay: FilesThatStay
}

/** One thing as the list showed it. If it was put back and thrown away again meanwhile, `at`
    is another one, and it stays. */
export interface ShownInTrash {
  kind: TrashKind
  id: string
  at: number
}

/** The same thing has the same key as long as it isn't put back. */
export function keyOf({ kind, id, at }: ShownInTrash): string {
  return `${kind} ${id} ${String(at)}`
}

/** What it is called in the list. */
export function calledInTrash({ kind, id, title }: TrashItem): string {
  if (kind === 'issue') return `${id}, ${title}`
  return kind === 'comment' ? `“${title}”` : title
}

const who = (author: string | null) => (author === 'owner' ? 'you' : author)

/** What it is, what it holds and where it was: "Issue with 2 files and 14 comments". */
export function heldInWords({ kind, holds, on, author, fact, project }: TrashItem): string {
  const issues = holds.open_issues + holds.finished_issues
  const all = [
    holds.projects > 0 && counted(holds.projects, 'project'),
    issues > 0 && counted(issues, 'issue'),
    holds.files > 0 && counted(holds.files, 'file'),
    holds.comments > 0 && counted(holds.comments, 'comment'),
    holds.labels > 0 && counted(holds.labels, 'label'),
    holds.facts > 0 && `${counted(holds.facts, 'entry', 'entries')} of the shared brain`,
  ].filter((one) => one !== false)
  const inside = all.length > 0 ? ` with ${listed(all)}` : ''
  const there = on === null ? '' : ` on ${on}`
  switch (kind) {
    case 'issue':
      return `Issue${inside}`
    case 'project':
      return `Project${inside}`
    case 'team':
      return `Team${inside}`
    case 'crew':
      return `Agent${inside}`
    case 'file':
      return `File${there}${holds.versions > 1 ? `, ${counted(holds.versions, 'version')}` : ''}`
    case 'comment':
      return `Comment${there}${author === null ? '' : `, by ${who(author) ?? ''}`}`
    case 'label': {
      // Issues have it, and projects can have it too.
      const has = [issues > 0 && counted(issues, 'issue'), holds.projects > 0 && counted(holds.projects, 'project')].filter(
        (one) => one !== false,
      )
      return has.length > 0 ? `Label on ${listed(has)}` : 'Label that nothing has'
    }
    case 'fact': {
      const by = author === null ? '' : ` by ${who(author) ?? ''}`
      const what = fact === 'learned' ? `Learned${by}` : fact === 'rule' ? `Rule${by}` : `Decision${by}`
      return `${what}, in the shared brain${project === null ? '' : ` of ${project}`}`
    }
  }
}

/** Who still has the words of what is removed for good now. `until` is the day until which the
    last backup of today is kept, as it is said, or `null` if there is no backup. */
export function keptElsewhere(until: string | null, copies: number, hasFiles: boolean): string {
  const others =
    copies > 0
      ? `${counted(copies, 'other copy', 'other copies')} of the database, from before a start or an upgrade, still ${copies === 1 ? 'has' : 'have'} them`
      : null
  if (until === null) return others === null ? 'No backup has them.' : `No backup has them. But ${others}.`
  return [
    `Backups made up to now still have them, the last one until ${until}.`,
    others !== null && `${others} too.`,
    hasFiles && 'What was in files stays in the backup folder for as long as that is there.',
  ]
    .filter((one) => one !== false)
    .join(' ')
}

/** Why something of what was removed for good is still on this Mac, a sentence for each
    reason. Only one of them goes away by being tried again. */
export function stillThere({ unfinished, files_that_stay: stay }: Pick<Trash, 'unfinished' | 'files_that_stay'>): string[] {
  const files = (count: number) => `${counted(count, 'file')} of what you removed for good`
  const [again, newer] = [stay.sent_again, stay.maybe_of_a_newer_copy]
  return [
    unfinished &&
      'Traces of what you removed for good can still be in Nonlinear’s files. Where something else was reading them, it is tried again by itself.',
    again > 0 &&
      `${files(again)} ${again === 1 ? 'is' : 'are'} still there, because somebody sent the same file again and hasn’t attached it yet. If nobody does, ${again === 1 ? 'it goes by itself' : 'they go by themselves'} in a day or two.`,
    newer > 0 &&
      `${files(newer)} ${newer === 1 ? 'stays, because it' : 'stay, because they'} may belong to a newer copy of your data. Nonlinear never removes ${newer === 1 ? 'it' : 'them'} by itself.`,
  ].filter((one) => one !== false)
}
