import type { Change } from '../../wire/Change.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { Field } from '../../wire/Field.ts'
import type { FileView } from '../../wire/FileView.ts'
import type { Flag } from '../../wire/Flag.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { Link } from '../../wire/Link.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { StatusView } from '../../wire/StatusView.ts'

/** What on the page can be written, chosen or pressed, by a name of its own. */
export type Place =
  | Field
  | 'comment'
  | 'check'
  | 'send back'
  | 'claim'
  | 'ties'
  | 'files'
  | 'trash'
  | 'new line'
  | `${Numbered} ${number}`

type Numbered = 'line' | 'tick' | 'comment' | 'answer'

/** The place of one line, one comment or one question. */
export function placeOf<K extends Numbered>(kind: K, id: number): `${K} ${number}` {
  return `${kind} ${String(id)}` as `${K} ${number}`
}

/** How far the last change of a place has come. Without one nothing is on its way. */
export type Saving =
  | { state: 'saving' }
  /** The server has it. Take it away again after a moment. */
  | { state: 'saved' }
  /** The server doesn't have it yet. `says`: where it is kept and what happens next. */
  | { state: 'only_here'; says?: string }
  /** `says`: the server's own sentence. What was written stays in `drafts`. */
  | { state: 'refused'; says: string }

/** What somebody has written and the server doesn't have yet. */
export interface Draft {
  /** What stood there when the writing began. A change says it as its `from`. */
  from: string
  text: string
}

/** Whatever isn't saved, for the whole page. The page keeps none of it by itself, so nothing
    is lost if it closes. */
export interface Writing {
  drafts: Partial<Record<Place, Draft>>
  /** With each letter. `null`: there is nothing to keep any more. */
  onDraft: (place: Place, draft: Draft | null) => void
  saving: Partial<Record<Place, Saving>>
  /** "Try again", after a refusal. */
  onAgain: (place: Place) => void
  /** "Throw mine away": the draft goes, and so does what `saving` says. */
  onDrop: (place: Place) => void
}

/** What there is to choose from. All of it is in `Basics`, but the areas. */
export interface Choices {
  /** Those of the issue's team, in its order. */
  statuses: readonly StatusView[]
  /** Those of the issue's team, and those of every team. */
  labels: readonly LabelView[]
  projects: readonly ProjectView[]
  types: readonly string[]
  areas: readonly string[]
}

/** Somebody of the crew, and what they do at the moment. */
export interface CrewNow extends Pick<CrewView, 'name' | 'portrait'> {
  /** "Working", "Free", "Not on shift". */
  now: string
  onShift: boolean
}

/** Where everything leads: pages of the window. */
export interface To {
  issue: (id: string) => string
  /** Without a version it is the newest. */
  file: (id: number, version: number | null) => string
  /** `null`: it has no project. */
  project: string | null
  history: string
  /** Where labels are made. */
  labels: string
}

/** What somebody does with the lines of "Done means". */
export type MeansChange =
  | { do: 'add'; text: string }
  /** `stillMet`: whether what was shown still counts. `null`: nothing was shown. */
  | { do: 'reword'; id: number; from: string; text: string; stillMet: boolean | null }
  /** To this place, counted from 0. */
  | { do: 'move'; id: number; to: number }
  | { do: 'take_away'; id: number }
  /** `line`: its place, counted from 1, as `prove` wants it. */
  | { do: 'show'; id: number; line: number; text: string; file: File | null }
  | { do: 'tick'; id: number }
  | { do: 'untick'; id: number }

/** How this issue belongs to the other one, in the window's own words. */
export type TieKind = 'blocks' | 'blocked_by' | 'parent' | 'duplicate_of' | 'related'

export type FoundIssue = Pick<IssueRow, 'id' | 'title' | 'status_kind' | 'outside'>

/** Two people changed the same text. */
export interface TwoTexts {
  place: 'title' | 'description'
  there: string
  by: string
  at: number
  mine: string
}

/** Everything that the page of an issue needs. It asks for nothing by itself. */
export interface IssuePageProps {
  issue: IssueView
  /** As in its `IssueRow`. */
  flags: readonly Flag[]
  /** What `history` gives: the newest first. */
  history: readonly HistoryLine[]
  /** There is more history than what is here. */
  isMoreHistory?: boolean
  choices: Choices
  crew: readonly CrewNow[]
  /** The name of the owner, for the letter in their portrait. */
  owner: string
  /** How long somebody worked on it, such as "29 min". `null`: nobody did yet. */
  spent: string | null
  to: To
  writing: Writing
  /** Why nothing can be changed now, such as "Not while Nonlinear doesn’t answer". */
  off?: string | undefined
  /** Issues to tie it to. `null` while they are looked for. */
  found: readonly FoundIssue[] | null
  two?: TwoTexts | null

  /** One field of the issue, as `Edit` takes it. */
  onEdit: (change: Change) => void
  onMeans: (change: MeansChange) => void
  onAnswer: (ask: number, answer: string) => void
  onNotStuck: () => void
  /** `text` may be empty. */
  onAccept: (text: string) => void
  onSendBack: (text: string) => void
  onComment: (text: string) => void
  onEditComment: (id: number, from: string, to: string) => void
  onTrashComment: (id: number) => void
  onEndClaim: () => void
  /** The name of somebody of the crew. */
  onGive: (to: string) => void
  onAttach: (files: File[]) => void
  onAddSubIssue: () => void
  onSearch: (typed: string) => void
  onTie: (kind: TieKind, other: string) => void
  onUntie: (link: Link) => void
  onMoveTeam: () => void
  onCopyMarkdown: () => void
  onCopyBranch: () => void
  onTrash: () => void
  /** `null`: closed without an answer. Both texts are still there then. */
  onTwo?: (stays: 'theirs' | 'mine' | 'both' | null) => void
}

/** The newest version, and who added it. */
export function newest({ versions }: FileView) {
  return versions[0]
}
