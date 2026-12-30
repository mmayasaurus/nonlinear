import type { ChangedPlace } from '../../parts/changed.ts'
import type { Drafting } from '../../parts/drafts.ts'
import type { Writing } from '../panes/store.ts'

// What the pages called "Docs" are made of. The core has none of this yet: these are the forms
// that the plan of stage 7 names (Tasks 3 to 5), as `crates/wire` writes such things down. Whoever
// connects the pages takes the types from `web/src/wire/` here, and changes nothing else.

/** Whether somebody has looked at a page and found it right. A day is like "2027-01-23". */
export type Checked =
  | 'no'
  /** `null`: for good. */
  | { until: string | null }
  /** The day until which it counted is over. */
  | { due: string }
  /** Somebody else changed it since. */
  | { changed_since: { by: string } }

/** A page, as a list has it. */
export interface PageLine {
  id: number
  name: string
  /** The page that it lies in. */
  parent: number | null
  /** `null`: it is for all projects. Task 5 doesn't name this one, and the list of all
      projects together can't do without it. */
  project: number | null
  /** Who looks after it: `owner`, the name of an agent, or nobody. */
  owner: string | null
  checked: Checked
  /** Who changed it last, and when. */
  writer: string
  at: number
  /** "Only me": nobody else sees it, and no agent does. For an agent it isn't there at all. */
  private: boolean
  /** Agents can only read it. */
  only_owner_writes: boolean
}

/** What somebody has just changed in a page, and nobody has looked at yet. */
export interface PageChange {
  by: string
  at: number
  /** The version that it made: what "Take them back" names. */
  version: number
  /** Where they stand in the page's text as it is now, after whatever somebody wrote since. The
      core works that out anew with each version: a place that somebody has changed since isn't
      among them any more, because taking it back would take their words, too. */
  places: readonly ChangedPlace[]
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
    /** When the owner wrote it. */
    written_at: number
  }[]
}

/** What the owner said is wrong with a page that needs a fresh look. It goes with the next check. */
export interface NeedsWork {
  text: string
  at: number
}

/** A page with its text. */
export interface PageView extends PageLine {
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
  how: 'written' | 'joined' | 'put_back' | 'outside' | 'not_taken'
  at: number
  /** In how many places it differs from the one before. */
  places: number
  /** So many pieces of the owner's it leaves out. That is why it wasn't taken. */
  left_out: number
  /** Who found the page right as it was then, if anybody did. */
  checked_by: string | null
}

/** An older version beside the page as it is now. The core puts the two side by side, because the
    window joins nothing: pieces that belong together are one stretch. Those that are the same in
    both and stand together are one, too, so there are about as many stretches as changes. */
export interface PageCompare {
  version: number
  stretches: readonly Stretch[]
}

/** Whole lines of both texts, always between two pieces: a table is never cut. */
export interface Stretch {
  /** `null`: the older one has nothing here. */
  was: string | null
  /** `null`: there is nothing here now. */
  now: string | null
  places: readonly StretchPlace[]
}

/** A piece that differs. The lines are counted from 0 in the text of the stretch. */
export interface StretchPlace {
  was: string | null
  was_line: number
  now: string | null
  now_line: number
  /** Who wrote what stands there now, or took it out. */
  by: string
}

/** What stands behind "About this page". */
export interface AboutPage {
  links: readonly PageLink[]
  /** The newest first. Only the last few are shown. */
  versions: readonly PageVersion[]
}

/** The page that is open, with what somebody is writing in it. */
export interface OpenPage {
  /** `undefined`: it isn't here yet. `null`: there is no such page any more. */
  page: PageView | null | undefined
  /** As `useField` of the store gives them. What somebody else writes meanwhile never takes the
      place of what is being written here. */
  name: Writing
  text: Writing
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
}

/** What can be changed about a page, one function for each. Each ends in the sentence of the
    server if that says no. */
export interface PageChanges {
  /** Takes back what somebody changed in this version, and leaves whatever came later. */
  onTakeBack: (page: number, version: number) => Promise<TakenBack>
  /** Puts what this version took out back where it was. */
  onPutPiecesBack: (page: number, version: number) => Promise<void>
  /** Leaves it out, and asks no more. It stays in the versions. */
  onLeaveOut: (page: number, version: number) => Promise<void>
  /** What becomes of the other text for a piece that both changed. */
  onSettle: (page: number, beside: number, how: Settle) => Promise<void>
  /** Says that the page is right until this day, or for good. `how`: how they know. */
  onCheck: (page: number, until: string | null, how: string) => Promise<void>
  /** Keeps what is wrong with it beside the page, which still needs a fresh look. */
  onKeepWords: (page: number, words: string) => Promise<void>
  /** Opens "New issue" with these words. It ends once that is closed: `true` if there is an issue. */
  onIssue: (page: number, words: string) => Promise<boolean>
  onOwner: (page: number, owner: string | null) => Promise<void>
  onOnlyOwnerWrites: (page: number, isOn: boolean) => Promise<void>
  /** Lets the agents of the project see a page that only the owner saw. */
  onShowToAgents: (page: number) => Promise<void>
  /** Makes a new version that is like this old one. */
  onPutBack: (page: number, version: number) => Promise<void>
  /** With all pages inside it. */
  onTrash: (page: number) => Promise<void>
}
