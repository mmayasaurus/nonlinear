import type { OpenPage } from '../docs/made-of.ts'
import type { Writing } from '../panes/store.ts'

// What the folders of the Mac are made of, in Docs. The core and the server have none of this yet:
// these are the forms that the plan of stage 7 names (Tasks 14 to 17). Whoever connects the folders
// takes the types from `web/src/wire/` here, and changes nothing else.

/** What agents may do with a folder that the owner added. */
export type Agents = 'no' | 'read' | 'write'

/** A folder that the owner added. */
export interface Folder {
  id: number
  name: string
  /** As the Finder says it: "~/Documents/Notes". */
  path: string
  /** Whether Nonlinear may write there. */
  write: boolean
  agents: Agents
  /** Files that may hold passwords are there for agents, too. Off at first, and a switch of its own. */
  agents_see_keys: boolean
  /** The project that it belongs to. `null`: to all. */
  project: number | null
  /** Its disk isn't here. Then everything is shown as it was seen last, and nothing can be written. */
  away: Away | null
}

export interface Away {
  /** What the disk is called. */
  disk: string
  seen_at: number
}

/** What a file is. `keys`: it may hold passwords, so it is only a name until somebody says so. */
export type EntryKind = 'folder' | 'note' | 'table' | 'text' | 'picture' | 'other' | 'keys'

/** Something in a folder. */
export interface FolderEntry {
  /** From the folder that was added: "Work/costs.csv". It is also what tells it from all others. */
  path: string
  /** A note is called by its name without its ending. */
  name: string
  kind: EntryKind
  /** When it was changed last, by whom ever. */
  at: number
  /** How many things a folder has in it, or how many rows a table has. */
  count: number | null
}

/** One of Nonlinear's own changes to a file outside, as `outside_changes` has it. The file as it was
    before is kept, so each of them can be put back. */
export interface OutsideChange {
  id: number
  path: string
  name: string
  kind: EntryKind
  at: number
  /** `owner`, or the name of an agent. */
  by: string
  did:
    | { lines_added: number }
    | { lines_gone: number }
    | { lines_changed: number }
    | { rows_changed: number }
    | { ticked: number }
    | { named: string }
    | 'made'
    | 'trashed'
    | 'put_back'
}

/** A folder that was picked in the Mac's own window, before it is added. */
export interface FolderChoice {
  name: string
  path: string
  notes: number
}

/** The answers with which a folder is added. "No" is chosen for everything at first. */
export interface NewFolder {
  write: boolean
  agents: Agents
  agents_see_keys: boolean
  project: number | null
  /** Files whose name begins with a dot. */
  hidden: boolean
}

/** A file as text, with what somebody is writing in it. */
export interface OpenText {
  /** What is in the file. `undefined`: it isn't here yet. `null`: there is no such file any more. */
  text: string | null | undefined
  /** As `useField` of the store gives it. */
  writing: Writing
  isSaving: boolean
}

/** A file that may hold passwords. What somebody types in it stays in the memory of the window
    (`written-keys.ts`), so there is no `Writing` here: a store that kept it would make a draft of
    it, in the database and in every backup. */
export interface OpenKeys {
  /** `undefined`: it isn't here yet, or nobody wants to see it. `null`: there is no such file any more. */
  text: string | null | undefined
  /** Writes it, and ends in the server's sentence if that says no. */
  onSave: (save: SaveKeys) => Promise<void>
}

export interface SaveKeys {
  text: string
  /** What was in the file at the first letter. The core writes nothing over what came since. */
  from: string
  /** The file as it was is kept, so that it can be put back. */
  keeps_old: boolean
}

/** A change to a table, as `TableChange` of Task 17 names it. Rows and columns are counted from 0,
    without the heading. */
export interface CellChange {
  row: number
  column: number
  to: string
}

/** A table, as it is in the file. It holds texts, and never works anything out. */
export interface OpenTable {
  /** `rows` can be of different length, and stay so. */
  table: { heading: readonly string[]; rows: readonly (readonly string[])[] } | null | undefined
  /** What somebody changed and the file doesn't have yet, in the order in which they did. It is a
      draft like any other. */
  changes: readonly CellChange[]
  onChanges: (changes: readonly CellChange[]) => void
  onSave: () => void
  isSaving: boolean
  problem: string | undefined
}

/** A note is a page whose text is the file's. */
export type OpenNote = OpenPage
