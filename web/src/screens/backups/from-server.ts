import type { AskView } from '../../wire/AskView.ts'
import type { BackupsView } from '../../wire/BackupsView.ts'
import type { BeforeGoingBack } from '../../wire/BeforeGoingBack.ts'
import type { FoundFiles, SecondPlace } from './backups.tsx'
import type { SinceThen } from './go-back.tsx'

// What the server says about the backups, as the page shows it.

/** Why there is no new backup. From before a start it is the whole notice, and the page says what
    stands around the reason by itself. */
export const whyOf = (failed: string | null): string | null =>
  failed && failed.replace(/^The last backup didn't work\. /, '').replace(/ Your (?:earlier backups are still there|previous backups are still available)\.$/, '')

export const secondOf = (second: BackupsView['second']): SecondPlace | null =>
  second && {
    kind: second.kind,
    name: second.name,
    folder: second.folder,
    lastCopy: second.last_copy,
    state: second.state,
    ...(second.why !== null && { why: second.why }),
  }

/** Counted here, or not at all: that is never "nothing". */
export function sinceOf({ since }: BeforeGoingBack): SinceThen {
  if (since === 'unknown') return since
  const { issues, comments, chat_messages: messages, others } = since.counted
  return { issues, comments, messages, others }
}

/** The open notices about attached files that a look found missing or damaged, and about those that
    are right again. A notice says in words what it is about, and in no other way: these three name
    files and a backup in their first sentence, see `backup_notices.rs` and `backup_files.rs`. */
export function filesFound(asks: readonly AskView[]): FoundFiles[] {
  return asks.flatMap(({ id, issue, crew, question, asked_at: at }) => {
    const [what = ''] = /^[^.\n]*\./.exec(question) ?? []
    if (issue !== null || crew !== null || !/\bfiles\b.*\bbackup\b/.test(what)) return []
    return [{ id, what, at, isRight: what.startsWith('Nonlinear put back') }]
  })
}
