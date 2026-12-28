// The core has no type for a line of the shared brain yet. This is what the page needs of one.
export interface BrainLine {
  id: number
  kind: 'rule' | 'decision' | 'learned'
  text: string
  /** Who wrote it. `null` is the owner. */
  author: string | null
  at: number
  /** The issue that it comes from. */
  source: string | null
  /** The question whose answer it is, and who asked. */
  asked: { by: string; href: string } | null
  checked_at: number | null
  /** Who checked it. `null` is the owner, if `checked_at` says when. */
  checked_by: string | null
  /** Such as `2026-12-31`. */
  check_again_on: string | null
  last_used_at: number | null
  last_used_by: string | null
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
