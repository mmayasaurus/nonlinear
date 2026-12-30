import type { FlagKind } from '../../icons/marks.tsx'
import type { Color, Colors } from '../../theme/palettes.ts'
import type { Had } from '../../wire/Had.ts'

// What makes Nonlinear one's own: snoozing, reactions, favorites, fields and looks. The core has
// nothing of this yet. These are the forms that its plan names for it, as the window would get
// them. Once they are in `src/wire/`, whoever connects the pages takes them from there and changes
// this one file.

/** Milliseconds since 1970, as every time that the server gives. */
export type Ms = number

// ---- Snooze

/** An issue is put away. `until: null` is "No date": until somebody wakes it. */
export interface Snoozed {
  until: Ms | null
}

export interface SnoozeOp {
  until: Ms | null
  /** Which claim ends with it, as it was asked: whose, and since when. If somebody else has the issue by now,
      or the same agent with a later claim, the server has to refuse. `null`: nobody had it. */
  end_claim: Had | null
}

// ---- Reactions

/** An emoji with its name in English, and other words that find it. */
export interface Emoji {
  emoji: string
  name: string
  words: readonly string[]
}

/** What the owner put under something. */
export interface Reaction {
  emoji: string
  /** It is on its way: being put there, or being taken back. */
  isGoing?: boolean
}

/** What a reaction is for. A handoff has no number, so its time says which one it is. */
export type ReactsTo = { comment: number } | { handoff: Ms }

// ---- Favorites

export type FavoriteKind = 'issue' | 'project' | 'view' | 'label' | 'crew' | 'doc'

export interface Favorite {
  id: number
  kind: FavoriteKind
  name: string
  href: string
  /** The number of its folder. `null`: it stands by itself. */
  folder: number | null
  /** Its place among those of its folder, or among the folders and what stands by itself. */
  position: number
  /** The color of a project, a label or a view. */
  color?: string | null
  /** Of an issue: its status, and the flag that shows instead of it. */
  status_kind?: string
  flag?: FlagKind | null
  /** The icon of a view. */
  icon?: string
  /** How many issues a view has. */
  count?: number
}

export interface FavoriteFolder {
  id: number
  name: string
  position: number
}

/** Something goes to a place: into a folder or out of all of them, before another one or, with
    `null`, to the end. */
export interface FavoriteMove {
  what: { favorite: number } | { folder: number }
  into: number | null
  before: { favorite: number } | { folder: number } | null
}

// ---- Fields of the owner's own. The same forms as in `screens/table/own.ts`.

export type FieldKind = 'text' | 'number' | 'date' | 'yes_no' | 'one_of' | 'some_of' | 'link'

export interface OwnChoice {
  id: number
  name: string
  /** One of `pickedColors`. */
  color: string | null
  position: number
}

export interface OwnField {
  id: number
  /** The prefix of its team. `null` is for every team. */
  team: string | null
  name: string
  kind: FieldKind
  choices: readonly OwnChoice[]
  agents_may_set: boolean
  position: number
}

/** A text, a day or a link, a number, yes or no, the number of a choice, or several of them. */
export type OwnValue = string | number | boolean | readonly number[]

/** What somebody ticked and unticked in a field with several choices, by their numbers. Never the whole
    value: two who change different ones don't undo each other. */
export interface PickedChoices {
  add: readonly number[]
  remove: readonly number[]
}

/** What stands in a field of one issue, and who wrote it: `owner`, or a name of the crew. */
export interface Filled {
  value: OwnValue
  by: string
}

/** By the numbers of the fields. Empty ones are left out. */
export type FilledIn = Readonly<Partial<Record<string, Filled>>>

// ---- Looks

export type Job = 'app' | 'head' | 'side' | 'list' | 'docs' | 'button' | 'code'
/** One of ours by its name in `theme/fonts.ts`, or the number of one's own. */
export type FontRef = { built: string } | { own: number }
export type Side = 'light' | 'dark'
export type Sides = Readonly<Record<Side, Partial<Colors>>>

/** Everything on the page "Appearance" together. */
export interface WholeLook {
  v: number
  theme: string
  /** `mac`: as the Mac is, also when it changes in the evening. */
  mode: Side | 'mac'
  rows: 'roomy' | 'compact'
  icons: 'pencil' | 'stamp' | 'yarn'
  /** A job that is missing goes with `app`, and `code` has its own. */
  fonts: Readonly<Partial<Record<Job, FontRef>>>
  /** What was changed in each theme. */
  own: Readonly<Partial<Record<string, Sides>>>
}

export interface SavedLook {
  id: number
  name: string
  look: WholeLook
}

/** One file of a font. `weight` is from the lightest to the boldest: one that can be both has a range. */
export interface FontFile {
  sha: string
  weight: readonly [number, number]
  italic: boolean
}

export interface OwnFont {
  id: number
  name: string
  /** Regular, bold, italic: they belong together. */
  files: readonly FontFile[]
}

export type { Color, Colors }
