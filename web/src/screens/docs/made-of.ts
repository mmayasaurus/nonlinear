import type { FindPlace } from '../../wire/FindPlace.ts'
import type { Checked } from '../../wire/Checked.ts'
import type { PageFor } from '../../wire/PageFor.ts'
import type { PageHow } from '../../wire/PageHow.ts'
import type { PageLine } from '../../wire/PageLine.ts'
import type { PageCompare } from '../../wire/PageCompare.ts'
import type { PageStretch } from '../../wire/PageStretch.ts'
import type { ProjectFile } from '../../wire/ProjectFile.ts'
import type { StretchPlace } from '../../wire/StretchPlace.ts'
import type { ChangedPlace } from '../../parts/changed.ts'
import type { Drafting } from '../../parts/drafts.ts'
import type { ComponentType } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import type { PageHref } from '../../parts/markdown.tsx'
import type { IssuesBlockProps } from '../../parts/page/blocks.ts'
import type { FilesHere } from '../../parts/page/files.tsx'
import type { Writing } from '../panes/store.ts'

// The gallery and the live screen share the same view of a page.
export type { Checked, PageCompare, PageLine, PageStretch, ProjectFile, StretchPlace }

/** What the owner's agents can do with a page. `some`: only those that were chosen see it. */
export type Access = 'none' | 'read' | 'suggest' | 'write' | 'some'
export type { PageFor }

/** What a table of pages and files shows. */
export interface DocsView {
  which: 'all' | 'pages' | 'files' | 'yours' | 'check'
  /** The numbers of projects, and 0 for what belongs to none. Nothing ticked: all of them. */
  projects: readonly number[]
  owners: readonly string[]
  checks: readonly ('good' | 'due' | 'no')[]
}

/** What others changed in a page since the owner had it in front of them. */
export interface PageChange {
  /** Whoever changed something last. */
  by: string
  at: number
  /** All who did, and when the owner read the page before that. */
  people?: readonly string[]
  readAt?: number
  /** The version that shows it. */
  version: number
  /** Where they stand in the page's text as it is now, after whatever somebody wrote since. The
      core works that out anew with each version. `key`: several pieces can be one place. */
  places: readonly (ChangedPlace & { by?: readonly string[]; key?: string; overwritten?: boolean })[]
  /** All of it was in front of the owner. It is marked for as long as they stay here. */
  isRead?: boolean
}

/** What came of taking a change back. */
export interface TakenBack {
  /** So many places stayed as they are, because somebody has written there since. */
  stayed: number
}

/** Two texts for one piece: the owner's is in the page, and the other one lies beside it until
    somebody has looked. A row of `page_beside`, with where it is. */
export interface PageBeside {
  id: number
  /** The line of the page's text at which the piece stands now. */
  line: number
  /** What stood there before both. `null`: nothing. */
  was: string | null
  /** What the owner made of it, and what stands in the page. `null`: they took it out. */
  now: string | null
  /** What the other one wrote. `null`: they took it out. */
  text: string | null
  author: string
  at: number
}

/** What becomes of the other text, as `SettleBeside` names it. */
export type Settle = 'take' | 'both' | 'leave'

/** Pieces of the owner's that somebody took out. */
export interface PageLeftOut {
  /** The name of an agent, or `outside`: another program that writes in the same file. */
  by: string
  at: number
  version: number
  pieces: readonly {
    /** The line that stands there now. */
    line: number
    text: string
    /** When the owner wrote it, for a file that somebody else changed. */
    written_at?: number
  }[]
}

/** What the owner said is wrong with a page that needs a fresh look. It goes with the next check. */
export interface NeedsWork {
  text: string
  at: number
}

/** A page with its text. */
export interface PageView extends PageLine {
  /** Null when a search led here but the page has changed. */
  found?: FindPlace | null
  /** The agents that may decide on suggestions here. */
  deciders?: readonly string[]
  /** Who can open it, if only some can. */
  only?: readonly PageFor[]
  /** What it says itself of access. It goes back with a change of that, so a window that is behind opens nothing. */
  kept_access?: string | undefined
  text: string
  changed: PageChange | null
  /** Who has it open now. */
  here: readonly PageReader[]
  /** When it was checked last, whatever became of that since: the time of `checked_version`. */
  checked_at: number | null
  beside: readonly PageBeside[]
  left_out: PageLeftOut | null
  needs_work: NeedsWork | null
}

/** Somebody who has the page open now, and what for: "Reading for TST-14". */
export interface PageReader {
  name: string
  doing: string | null
}

/** Something that has a link to the page. `status`: the kind of an issue's status. */
export interface PageLink {
  kind: 'page' | 'issue' | 'room'
  name: string
  href: string
  status?: string
}

/** A version of the page, and what made it, in the words of `page_versions`. */
export interface PageVersion {
  version: number
  author: string
  how: PageHow | 'outside'
  at: number
  /** In how many places it differs from the one before. */
  places: number
  /** So many pieces of the owner's it leaves out. That is why it wasn't taken. */
  left_out: number
  /** Who found the page right as it was then, if anybody did. */
  checked_by: string | null
}

/** What stands behind "About this page". */
export interface AboutPage {
  links: readonly PageLink[]
  /** The newest first. Only the last few are shown. */
  versions: readonly PageVersion[]
}

/** What can be done about what others changed since the owner read the page. */
export interface SinceRead {
  /** These places are those of the page that shows. The two are two answers, and one can be there
      before the other. Until both are, nothing of it can be decided. */
  isCurrent: boolean
  /** These places of the version that shows were in front of them, by their keys. With none: the page. */
  onSaw: (keys: readonly string[]) => void
  /** They need no marks any more, whether they looked at each or not. */
  onRead: () => void
  /** Each ends once the server has done it. */
  /** Leaves those in which the owner wrote since, and says how many pieces that are. */
  onTakeBack: () => Promise<number>
  /** Why nothing can be taken back, if that is all of them. */
  noUndo?: string | undefined
  onPutBack: () => Promise<void>
  onLeaveOut: () => Promise<void>
}

/** "Suggesting": what is written becomes a suggestion, and the page stays as it is. */
export interface PageSuggesting {
  isOn: boolean
  onMode: (isOn: boolean) => void
  /** Suggestions that somebody began and didn't send, by the names of their drafts. */
  unsent: readonly string[]
  onContinue: (name: string) => void
  /** The name of the draft that `text` writes. */
  name: string
  text: OpenPage['text']
  /** What the page said when this was begun. */
  from: string
  why: string
  onWhy: (why: string) => void
  /** Sends these very words, and no others that came meanwhile. Ends with the number of suggestions
      that they became. With none, the draft stays. */
  onSuggest: (shown: { from: string; text: string }) => Promise<number>
}

/** The page that is open, with what somebody is writing in it. */
export interface Passage {
  version: number
  from: number
  to: number
}

export interface OpenPage {
  /** What the marks of `page.changed` and `page.left_out` lead to. Without it the page's own
      functions are asked. */
  since?: SinceRead | undefined
  suggesting?: PageSuggesting | undefined
  /** How many suggestions wait beside it, and what shows them. */
  suggestions?: { waiting: number; panel: ComponentType<{ page: number; waiting: number; isShown: boolean; off?: string | undefined; onShow: (isShown: boolean) => void; pages?: PageHref | undefined; returnTo: ReturnTo }> }
  notes?: { version: number; panel: ComponentType<{ page: PageView; readOnly: boolean; at: Passage | null; close: () => void }> }
  /** A title can point to a page that has since been renamed. */
  linked?: ((name: string) => string | undefined) | undefined
  pageFiles?: FilesHere | undefined
  /** What draws a live list in the text. */
  blocks?: { issues: ComponentType<IssuesBlockProps> } | undefined
  /** `undefined`: it isn't here yet. `null`: there is no such page any more. */
  page: PageView | null | undefined
  /** Why the page, or what stands about it, couldn't be loaded. It is asked for again meanwhile. */
  problem?: string | undefined
  /** As `useField` of the store gives them. What somebody else writes meanwhile never takes the
      place of what is being written here. */
  name: Writing
  text: Writing & {
    /** The plain field has the focus: until it is left it shows what it shows now. */
    enter?: () => void
    /** What the page editor shows, if that isn't the value: something waits at the cursor. What is
        written next goes on from it. */
    startFrom?: (shown: string | undefined) => void
    /** Opens a page of the window. With both, the text is written where it is read. */
    onGo?: (href: string) => void
    /** What a link in the text can lead to. */
    pageNames?: readonly string[] | undefined
    issues?: readonly { id: string; title: string }[] | undefined
  }
  /** Something of this page is on its way to the server. */
  isSaving: boolean
  /** `undefined` while it is looked for. It is only needed while it is open. */
  about: AboutPage | undefined
  /** `useDrafts` of the store for this page: what somebody writes about it that isn't a field of
      it. `how` is how they know that it is still right, and `wrong` what is wrong with it. */
  writing: Drafting
}

/** What `usePageVersions` gives. `undefined` while it is looked for. */
export interface OldVersions {
  /** The newest first. That one is the page as it is now. */
  versions: readonly PageVersion[] | undefined
  compare: PageCompare | undefined
  /** The saved text the owner saw beside the older version. */
  from?: string | undefined
  problem?: string | undefined
}

/** What can be changed about a page, one function for each. Each ends in the sentence of the
    server if that says no. */
export interface PageChanges {
  onExport?: (page: number | null) => void
  /** Makes a copy of the page and of those in it, and opens it. */
  onDuplicate?: (page: number) => void
  /** Takes back what is marked, and leaves everything else. */
  onTakeBack: (page: number, version: number) => Promise<TakenBack>
  /** Puts what this version took out back where it was. */
  onPutPiecesBack: (page: number, version: number) => Promise<void>
  /** Leaves it out, and asks no more. It stays in the versions. */
  onLeaveOut?: (page: number, version: number) => Promise<void>
  /** What becomes of the other text for a piece that both changed. */
  onSettle: (page: number, beside: number, how: Settle) => Promise<void>
  /** Says that the page is right until this day, or for good. `how`: how they know. */
  onCheck: (page: number, until: string | null, how: string) => Promise<void>
  /** Keeps what is wrong with it beside the page, which still needs a fresh look. */
  onKeepWords: (page: number, words: string) => Promise<void>
  /** New issue handles the result, or the gallery returns it here. */
  onIssue: (page: number, words: string) => undefined | Promise<boolean>
  onOwner: (page: number, owner: string | null) => Promise<void>
  /** What the agents of the project can do with the page from now on. */
  onAccess: (page: number, access: Exclude<Access, 'some'>, from?: string) => Promise<void>
  /** Only these agents see it from now on, each with its own rights. */
  onAccessFor?: (page: number, agents: PageFor[], from: string) => Promise<void>
  /** The agents that may decide on suggestions for it. */
  onDeciders?: (page: number, agents: string[]) => Promise<void>
  /** Makes a new version that is like this old one. */
  onPutBack: (page: number, version: number, from: string | undefined) => Promise<void>
  /** With all pages inside it. */
  onTrash: (page: number) => Promise<void>
}
