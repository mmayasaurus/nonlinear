import type { FactView } from '../../wire/FactView.ts'

/** What the page needs of a line of the shared brain. `lineOf` makes it of what the server says. */
export interface BrainLine {
  id: number
  outside?: boolean
  /** Without a project it counts for a team or everywhere. */
  project: number | null
  team?: string | null
  kind: 'rule' | 'decision' | 'learned'
  text: string
  /** Who wrote it. `null` is the owner. */
  author: string | null
  at: number
  /** Where it comes from: the ID of an issue, or the words of whoever wrote it down. */
  source: string | null
  /** The question whose answer it is, and who asked. */
  /** Without an address the question can't be shown: its issue is in the trash, for example. */
  reported?: boolean
  asked: { by: string; href?: string | undefined } | null
  checked_at: number | null
  /** Who checked it. `null` is the owner, if `checked_at` says when. */
  checked_by: string | null
  /** Such as `2026-12-31`. */
  check_again_on: string | null
  last_used_at: number | null
  last_used_by: string | null
}

const orOwner = (name: string | null) => (name === 'owner' ? null : name)
const isKind = (kind: string): kind is BrainLine['kind'] => kind === 'rule' || kind === 'decision' || kind === 'learned'

/** Nothing for a kind that this version doesn't know. `hrefOf`: the page of an issue. */
export function lineOf({ kind, author, asked, checked_by, ...fact }: FactView, hrefOf: (issue: string, ask: number) => string | undefined): BrainLine | undefined {
  if (!isKind(kind)) return undefined
  return {
    ...fact,
    kind,
    author: orOwner(author),
    checked_by: orOwner(checked_by),
    asked: asked && { by: asked.by ?? 'an agent', href: asked.issue === null ? undefined : hrefOf(asked.issue, asked.ask) },
  }
}

/** The lines of one kind, the newest first. */
export function linesOf(lines: readonly BrainLine[], kind: BrainLine['kind']): BrainLine[] {
  return lines.filter((line) => line.kind === kind).toSorted((a, b) => b.at - a.at || b.id - a.id)
}

/** A decision that came from an answer has the question below it. Agents need that. On the
    page the answer is enough, because the question is one press away. */
export function shortText({ text, asked }: BrainLine): string {
  return asked ? (text.split('\n\nThe question was:')[0] ?? text) : text
}
