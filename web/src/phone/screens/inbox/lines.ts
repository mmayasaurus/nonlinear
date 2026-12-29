import { sayInbox, type InboxKind, type InboxLine } from '../../../screens/inbox/lines.ts'

/** A line of the Inbox. On the phone an answer to what the owner wrote stands there too, as the
    plan has it for both. */
export interface NewsLine extends Omit<InboxLine, 'kind'> {
  kind: InboxKind | 'answered_you'
}

export function sayNews(line: NewsLine): string {
  const { kind, by } = line
  return kind === 'answered_you' ? `${by ?? 'Somebody'} answered you` : sayInbox({ ...line, kind })
}

/** What went well, in numbers: "6 finished, 3 pull requests merged". */
export function sayWell(lines: readonly NewsLine[]): string {
  const merged = lines.filter(({ kind }) => kind === 'pull_merged').length
  const finished = lines.length - merged
  return [
    finished > 0 && `${String(finished)} finished`,
    merged > 0 && `${String(merged)} ${merged === 1 ? 'pull request' : 'pull requests'} merged`,
  ].filter(Boolean).join(', ')
}
