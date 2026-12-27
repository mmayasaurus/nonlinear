import { counted, listed } from '../said/said.ts'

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

export interface Trash {
  /** The newest first. */
  items: readonly TrashItem[]
  /** Until when some backup that is there now has what is removed for good today. */
  in_backups_until: number | null
  /** Other copies of the database, from before a start or an upgrade. */
  other_copies: number
  /** Traces of something that was removed can still be in Nonlinear's files. */
  unfinished: boolean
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
    case 'label':
      return issues > 0 ? `Label on ${counted(issues, 'issue')}` : 'Label that nothing has'
    case 'fact': {
      const by = author === null ? '' : ` by ${who(author) ?? ''}`
      const what = fact === 'learned' ? `Learned${by}` : fact === 'rule' ? `Rule${by}` : `Decision${by}`
      return `${what}, in the shared brain${project === null ? '' : ` of ${project}`}`
    }
  }
}
