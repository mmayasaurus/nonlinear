import { StatusMark } from '../../icons/marks.tsx'
import { Found } from '../../parts/found.tsx'
import type { FoundIssue } from './props.ts'
import './issue.css'

// An issue that was found, in a menu to choose one from: to tie it to another, or to say that
// another is the same.

export const foundMark = ({ status_kind: kind }: Pick<FoundIssue, 'status_kind'>) => <StatusMark kind={kind} size={17} />

/** Its number and its title, with what was typed marked in it. */
export function FoundLine({ issue: { id, title }, typed = '' }: { issue: Pick<FoundIssue, 'id' | 'title'>; typed?: string }) {
  return (
    <span className="issue-found">
      <span className="issue-other-id">{id}</span>
      <span>
        <Found words={typed}>{title}</Found>
      </span>
    </span>
  )
}
