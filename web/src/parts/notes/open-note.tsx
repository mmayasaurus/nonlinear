import type { ReactNode } from 'react'
import { Problem, type useSendingTold } from '../../screens/panes/sending.tsx'
import type { NoteView } from '../../wire/NoteView.ts'
import type { Drafting } from '../drafts.ts'
import { NoteThread, type People } from './notes.tsx'

/** One note with its answers. Each has drafts of its own, so an answer never stands at another note. */
export function OpenNote({ note, where, people, useDrafts, send, stateOf, isSeen, onAnswer, onSettle, onTrash, onMove, onClose, giving, filed, about, changed, off }: {
  note: NoteView
  where: string
  people: People
  useDrafts: (about: string) => Drafting
  send: ReturnType<typeof useSendingTold>['send']
  stateOf: ReturnType<typeof useSendingTold>['stateOf']
  isSeen: () => boolean
  onAnswer: (note: number, text: string) => Promise<unknown>
  onSettle: (note: number, settled: boolean) => Promise<unknown>
  onTrash: (note: number) => Promise<unknown>
  onMove?: () => void
  onClose: () => void
  /** Shows who can be asked, and gives the note to whoever is chosen. */
  giving?: { show: (give: (who: string) => void) => ReactNode; send: (note: number, who: string) => Promise<unknown> } | undefined
  filed?: ReactNode
  about?: ReactNode
  changed?: (ref: string) => ReactNode
  off: string | undefined
}) {
  const { id } = note
  const { drafts, write, putAway } = useDrafts(`note-${String(id)}`)
  const answer = drafts['answer']?.text ?? ''
  const key = `note ${String(id)}`
  // "Not yet" is still on its way when a quick hand sends the answer after it.
  const reply = `${key} reply`
  return (
    <NoteThread
      {...{ note, where, people, answer, onClose, filed, about, off, ...(changed && { changed }), ...(onMove && { onMove }) }}
      give={giving?.show((who) => { send(key, { no: `Note ${String(id)} wasn’t given to ${who}.`, isSeen, isKept: true }, () => giving.send(id, who)) })}
      onWrite={(text) => { write('answer', text) }}
      onAnswer={() => { send(reply, { no: 'Your reply wasn’t sent.', isSeen, isKept: true }, () => onAnswer(id, answer.trim()), () => { putAway('answer', answer) }) }}
      onSettle={(settled) => { send(key, { no: `Note ${String(id)} wasn’t changed.`, isSeen, isKept: true }, () => onSettle(id, settled), () => { if (settled) onClose() }) }}
      onTrash={() => { send(key, { no: `Note ${String(id)} wasn’t moved to Trash.`, isSeen, isKept: true }, () => onTrash(id), onClose) }}
      isSending={stateOf(reply).isSending}
      problem={<Problem>{stateOf(reply).problem ?? stateOf(key).problem}</Problem>}
    />
  )
}
