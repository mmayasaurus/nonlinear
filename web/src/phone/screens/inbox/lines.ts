import { sayInbox } from '../../../screens/inbox/lines.ts'
import type { InboxKind } from '../../../wire/InboxKind.ts'
import type { InboxLine } from '../../../wire/InboxLine.ts'

/** A line of the Inbox. On the phone an answer to what the owner wrote stands there too, as the
    plan has it for both. */
export interface NewsLine extends Omit<InboxLine, 'kind' | 'issue' | 'ask' | 'outside' | 'done_at'> {
  kind: InboxKind | 'answered_you'
  issue: string
}

export function sayNews(line: NewsLine): string {
  const { kind, by } = line
  return kind === 'answered_you' ? `${by ?? 'Somebody'} answered you` : sayInbox({ ...line, kind })
}

/** What went well, in numbers: "6 completed, 3 pull requests merged". */
export function sayWell(lines: readonly NewsLine[]): string {
  const merged = lines.filter(({ kind }) => kind === 'pull_merged').length
  const finished = lines.length - merged
  return [
    finished > 0 && `${String(finished)} completed`,
    merged > 0 && `${String(merged)} ${merged === 1 ? 'pull request' : 'pull requests'} merged`,
  ].filter(Boolean).join(', ')
}
