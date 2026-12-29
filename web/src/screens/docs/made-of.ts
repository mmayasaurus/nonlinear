import type { ChangedPlace } from '../../parts/changed.ts'
import type { Writing } from '../panes/store.ts'

// What the pages called "Docs" are made of. The core has none of this yet: these are the forms
// that the plan of stage 7 names (Tasks 3 to 5), as `crates/wire` writes such things down. Whoever
// connects the pages takes the types from `web/src/wire/` here, and changes nothing else.

/** Whether somebody has looked at a page and found it right. A day is like "2027-01-23". */
export type Checked =
  | 'no'
  | { until: string }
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

/** A page with its text. */
export interface PageView extends PageLine {
  text: string
  changed: PageChange | null
}

/** Somebody who has the page open now, and what for: "Reading for TST-14". */
export interface PageReader {
  name: string
  doing: string | null
}

/** Something that has a link to the page. `status`: the kind of an issue's status. */
export interface PageLink {
  kind: 'page' | 'issue'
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
}

/** What stands behind "About this page". */
export interface AboutPage {
  here: readonly PageReader[]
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
}
