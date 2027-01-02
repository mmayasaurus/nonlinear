import type { Draft, Drafting, DraftState, Sending } from '../../parts/drafts.ts'
import type { UnsavedOp } from '../../parts/on-its-way.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { Field } from '../../wire/Field.ts'
import type { Op } from '../../wire/Op.ts'
import type { What } from '../../wire/What.ts'

// What these screens need of the window's store, in the shapes that the store gives. The
// screens ask no server themselves, so whoever wires them hands the store's own hooks in:
// `useSend`, `useDrafts`, `useField`, `useAllDrafts` and `edit`, as they are. The gallery
// hands in made-up ones.

/** `useSend()` of the store: one thing that is sent, and how far it has come. While it is on
    its way a second `send` does nothing. `then` comes after the server's yes, with what it gave. `as` is the number of
    the request, for whatever must not be there twice. */
export interface Send extends Sending {
  send: (op: Op, then?: (answer?: unknown, saved?: Op, undoEvent?: number) => void, as?: { request: string; isRepeat: boolean }) => boolean
  /** Lets go of what was refused. */
  forget: () => void
}

/** `useField(what, field, shown)` of the store: a field of something that is there. It notes
    what stood there at the first letter, and the edit says that as its `from`. So what
    somebody else changes meanwhile comes up as a question and is never written over. */
export interface Writing {
  /** What the field shows: what somebody is writing, or else what is there. */
  value: string
  onChange: (text: string) => void
  /** For a field that is left: sends what was typed here since it was last sent. */
  saveTyped: () => void
  /** For Enter, ⌘ Enter or a button: sends what the field shows. */
  saveShown: () => void
  /** Throws away what was written, and shows what is there. */
  reset: () => void
  /** Somebody has written something that the server doesn't have as the field's value. */
  isWritten: boolean
  /** Whether the server has what is being written, as a draft. */
  state: DraftState | undefined
}

/** One of all drafts, as `useAllDrafts()` of the store lists them. */
export interface DraftLine extends Draft {
  /** What it is about: the ID of an issue, or `project-3`, `ask-12`. */
  about: string
  name: string
}

/** A change that the server doesn't have, as `useUnsaved()` of the store lists them. The
    window says each of them by itself, in its own place. A screen only needs them to know:
    what is on its way stays so when somebody looks at something else and comes back. */
export interface Unsaved extends UnsavedOp {
  key: number
  /** `saving`: on its way. `only_here`: it waits. `refused`: the server said no. `changed`:
      somebody else changed the field first. `said`: the server has it, and the screen doesn't
      show that yet. */
  state: 'said' | 'saving' | 'only_here' | 'refused' | 'changed'
  says: string
  /** Sends it once more. */
  again: () => void
}

export interface FromStore {
  useSend: () => Send
  useDrafts: (about: string) => Drafting
  useField: (what: What, field: Field, shown: string, draftName?: string) => Writing
  useAllDrafts: () => readonly DraftLine[]
  /** `write` of the store: keeps a draft of anything, and with `null` throws it away. For the
      one place that shows drafts of many things. A field takes `useDrafts` or `useField`.
      `shown`: what stood in its place at the first letter. The draft keeps it as its `from`. */
  write: (about: string, name: string, text: string | null, shown?: string) => void
  /** `edit` of the store, for what somebody picks. Several of them can be on their way. The
      store shows the new value at once and takes it back if the server says no, and the
      window says so by itself. So a screen may end it in `.catch(() => {})`. */
  edit: (edits: Edit[]) => Promise<unknown>
  /** `useUnsaved(about)` of the store: everything that isn't saved, or what of one thing isn't. */
  useUnsaved: (about?: What) => readonly Unsaved[]
}

/** What a draft is about if it is no issue, as the store names it: `project-3`. */
export function aboutOf(what: What): string {
  const [[kind, name] = ['', '']] = Object.entries(what) as [string, string | number][]
  return kind === 'issue' ? String(name) : `${kind}-${String(name)}`
}
