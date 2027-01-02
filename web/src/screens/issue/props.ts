import type { ReactNode } from 'react'
import type { Does } from '../../keys.ts'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import type { UnsavedOp } from '../../parts/on-its-way.ts'
import type { Change } from '../../wire/Change.ts'
import type { CommentView } from '../../wire/CommentView.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { FileView } from '../../wire/FileView.ts'
import type { Flag } from '../../wire/Flag.ts'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { OpinionRound } from '../../wire/OpinionRound.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import type { Link } from '../../wire/Link.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { PullView } from '../../wire/PullView.ts'
import type { StartPlace } from '../../wire/StartPlace.ts'
import type { StatusView } from '../../wire/StatusView.ts'
import type { FilesProps } from '../files/files.tsx'
import type { PairView } from '../rooms/made-of.ts'
import type { IssueYours } from '../yours/of-issue.ts'

/** The name of a place on the page where something is changed. What is written there and not
    saved yet is a draft with the same name, among the drafts of the issue.

    A field of the issue has its own name: `title`, `description`, `status`. Then there are
    `comment` for a new one, `claim`, `ties`, `files`, `trash` and `snooze`, and by number `line 3`,
    `tick 3`, `comment 3` and `answer 3`. `tick 3` is for all that says whether line 3 is
    shown: a tick with words or without, and "It has to be shown again". A check is
    `checkPlace(checkedSince(issue))`. A new line of "Done means" is `new line`, and the next
    one that is written while that is on its way is `new line 2`. */
export type Place = string

/** The place of one line, one comment, one link, or a trashed proof file. A question has `answerDraft` of the parts. */
export function placeOf(kind: 'line' | 'tick' | 'comment' | 'file' | 'link', id: number): Place {
  return `${kind} ${String(id)}`
}

/** The place of a new line of "Done means", counted from 1. */
export function newLine(count: number): Place {
  return count === 1 ? 'new line' : `new line ${String(count)}`
}

/** The first place for a new line that is free: nothing stands in it, and nothing is said
    about it. `isTaken`: what else is no place for it. */
export function freeLine({ drafts, saving }: Pick<Writing, 'drafts' | 'saving'>, isTaken: (place: Place) => boolean): Place {
  for (let count = 1; ; count++) {
    const place = newLine(count)
    if (!isTaken(place) && !drafts[place] && !saving[place]) return place
  }
}

/** Which new line a place is, counted from 1. Nothing for any other place. */
export function newLineOf(place: Place): number | null {
  const found = /^new line(?: (\d+))?$/.exec(place)
  return found ? Number(found[1] ?? 1) : null
}

/** What was sent: the words, exactly as the call of the page said them, the paths with one on
    each line, or `null` if the change has none. The page goes by it, because it forgets what
    it sent when somebody looks at something else and comes back. The store has it in the
    change that waits in its line. */
interface Sent {
  sent: string | null
}

/** How far the last change of a place has come. Without one nothing is on its way. */
export type Saving =
  | ({ state: 'saving' } & Sent)
  /** The server has it. Take it away again after a moment. */
  | { state: 'saved' }
  /** The server doesn't have it yet. `says`: where it is kept and what happens next. */
  | ({ state: 'only_here'; says?: string } & Sent)
  /** `says`: the server's own sentence. What was written is still a draft. */
  | ({ state: 'refused'; says: string; linkInTrash?: import('../../store/store.ts').Unsaved['linkInTrash'] } & Sent)

/** Whatever isn't saved, of this issue and of no other. The page keeps none of it by itself,
    so nothing is lost if it closes.

    The drafts are what `useDrafts(issue.id)` of the store gives, handed on as they are. A
    draft goes only in the `then` of the call that sent it, and only if its text is still the
    one that was sent: the page calls `putAway(name, sent)` there. Whoever has written on
    meanwhile keeps that as a draft, with what was sent as its new `from` (`draftAfter` in
    `web/src/parts/drafts.ts` is that rule). So every function of the page that sends
    something written takes a `then`, and that has to be called once the server has it, and
    not before.

    A second change of the same text can be sent before the first one is saved. Then its
    `from` is what the first one sent, and not what stood there before that. By this the line
    of the store knows that the second follows the first (`#passOn` in `web/src/store/line.ts`),
    so nobody is asked about a conflict with themselves. If the server says no to the first
    one, the store gives the second one the `from` of the first by itself. So hand the `from`
    on as it is. */
export interface Writing extends Drafting {
  /** Keeps what somebody writes over a text that is there, such as the title. `shown` is what
      stood there when the first letter came. The draft keeps it as its `from`, and a change
      says it as its `from`, so that the server can tell if somebody else changed the text
      meanwhile. The store has it as `write(about, name, text, shown)`. */
  writeOver: (name: string, text: string, shown: string) => void
  /** `putAway` for something new: a comment, an answer, a new line. Only the words that were
      sent go out of the field, and what was typed after them stays. `restAfter` in
      `web/src/parts/drafts.ts` is that rule. Do it to the draft as it is when the server has
      answered, also if this page is gone by then. */
  takeOut: (name: string, sent: string) => void
  /** How far the last change of each place has come. */
  saving: Readonly<Partial<Record<Place, Saving>>>
  /** What the store says isn't saved, as `useUnsaved()` gives it. A question and a check go by
      it: whoever looks at something else and comes back finds what they chose, and that it is
      still on its way. `saving` can't say that, because a check is more than its words. */
  unsaved: readonly UnsavedOp[]
  /** "Try again", after a refusal, where the words are still those that were sent: sends the
      same once more. If they aren't, the page sends what stands there now as a new change,
      and that takes the place of the one that was refused. */
  onAgain: (place: Place) => unknown
  /** Nothing is to be said about this place any more: what was refused there is given up. */
  onLeave: (place: Place) => void
}

/** Whether something is on its way there. What is kept on this Mac until the server answers is
    on its way too, as the store has it. */
export function isOnItsWay({ saving }: Pick<Writing, 'saving'>, place: Place): boolean {
  const state = saving[place]?.state
  return state === 'saving' || state === 'only_here'
}

/** The words that were sent from a place and aren't saved: on their way, or refused. */
export function sentFrom({ saving }: Pick<Writing, 'saving'>, place: Place): string | null {
  const now = saving[place]
  return now && now.state !== 'saved' ? now.sent : null
}

/** What a part with a form of its own is told about its place. Nothing is sent a second
    time while it is on its way. */
export function sendingOf(writing: Pick<Writing, 'saving'>, place: Place): Sending {
  const now = writing.saving[place]
  return { isSaving: isOnItsWay(writing, place), refused: now?.state === 'refused' ? now.says : undefined }
}

/** The place of a check, by when its work was finished: `check 1766000000000`. It is the
    name of the draft of what was seen too. The no of the server to one check never stands at
    the next one of the same issue. */
export function checkPlace(finishedAt: number): Place {
  return `check ${String(finishedAt)}`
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
  room?: string
  reply?: (comment: number) => void
  issue: (id: string) => string
  /** Without a version it is the newest. */
  file: (id: number, version: number | null) => string
  /** `null`: it has no project. */
  project: string | null
  /** `null` for this one and the next: that page isn't there yet. */
  history: string | null
  /** Where labels are made. */
  labels: string | null
}

/** What somebody does with the lines of "Done means". */
export type MeansChange =
  /** `place`: where it stands until the server has it, such as `new line 2`. */
  | { do: 'add'; text: string; place: Place }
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
export type TieKind = 'blocks' | 'blocked_by' | 'parent' | 'child' | 'duplicate_of' | 'related'

export type FoundIssue = Pick<IssueRow, 'id' | 'title' | 'status_kind' | 'outside'> & Partial<Pick<IssueRow, 'parent'>>

/** Which detail picker a keyboard shortcut opens on an issue’s page (`S`, `P`, `L`, `A`). */
export type OpenFact = 'status' | 'priority' | 'labels' | 'owners'

export const factKeys = [
  ['status', 'status'],
  ['priority', 'priority'],
  ['label', 'labels'],
  ['owner', 'owners'],
] as const satisfies readonly (readonly [Does, OpenFact])[]

/** How long the issue spent in each status (`WindowOp::InStatuses`), fetched only when opened. */
export interface StatusTimes {
  entries: readonly (readonly [number, number])[] | undefined
  /** Clock timestamp (`clockNow()`) when `entries` was read, so the ongoing status ticks forward. */
  fetchedAt?: number | undefined
  /** Statuses of every team, for an issue that was moved from another team earlier. */
  allStatuses?: readonly StatusView[] | undefined
  loading: boolean
  problem: string | undefined
  isOpen?: boolean | undefined
  onOpenChange: (isOpen: boolean) => void
  again: () => void
}

/** Everything that the page of an issue needs. It asks for nothing by itself. */
export interface IssuePageProps {
  tabs?: ReactNode
  reviews?: ReactNode
  git?: {
    start: StartPlace | null | undefined
    where: ReactNode
    link: ReactNode
    unlink: (pull: PullView) => ReactNode
    actions: (pull: PullView, clean: boolean) => ReactNode
  } | undefined
  bell?: ReactNode
  issue: IssueView
  /** From `useSameIssue`: it stays the same if the issue gets another ID. Without it the ID counts. */
  name?: string
  /** As in its `IssueRow`. */
  flags: readonly Flag[]
  /** What `history` gives: the newest first. */
  history: readonly HistoryLine[]
  onShowTexts?: ((event: number) => void) | undefined
  /** There is more history than what is here. */
  isMoreHistory?: boolean
  /** Shows older ones too. Without it only the page with the whole history has them. */
  onOlder?: (() => void) | undefined
  choices: Choices
  crew: readonly CrewNow[]
  /** The name of the owner, for the letter in their portrait. */
  owner: string
  /** How long somebody worked on it, such as "29 min". `null`: nobody did yet. */
  spent: string | null
  /** Time in each status from history, opened on press beside Status. */
  statusTimes?: StatusTimes | undefined
  to: To
  writing: Writing
  /** Why nothing can be changed now, such as "Not while Nonlinear doesn’t answer". */
  off?: string | undefined
  /** Issues to tie it to. `null` while they are looked for. */
  found: readonly FoundIssue[] | null
  /** Which detail picker a shortcut opened. Without it each picker manages itself. */
  openFact?: OpenFact | null | undefined
  onOpenFact?: ((fact: OpenFact | null) => void) | undefined
  /** Snoozing, reactions and fields of the owner's own. What isn't given isn't there. */
  yours?: IssueYours | undefined
  /** The talks of two agents that are about this issue. Only the owner reads them here. */
  talks?: readonly PairView[]
  /** Where the room of such a talk is. */
  talkHref?: (talk: PairView) => string
  /** Below a comment: its player, or how far it got for whoever is named in it. */
  underReport?: (ask: IssueView['asks'][number]) => ReactNode
  /** Under an answer of the owner's: how it is changed. `isAgain`: that is open. */
  underAnswer?: (ask: IssueView['asks'][number], isAgain: boolean, setAgain: (on: boolean) => void) => ReactNode
  question?: string | undefined
  underComment?: (comment: CommentView) => ReactNode
  /** The canvases of the issue. */
  canvases?: ReactNode
  webLinks?: ReactNode
  /** Thumbnail image URL for an attached file when shown in large proof cards. */
  filePicture?: ((file: FileView) => string | undefined) | undefined
  /** Inline video/audio player for an attached file when shown in large proof cards. */
  filePlayer?: ((file: FileView) => ReactNode) | undefined
  /** Who currently holds a claim on each sub-issue, keyed by sub-issue ID. */
  subClaims?: ReadonlyMap<string, string> | undefined

  /** What planning adds, if the team has it on. */
  planning?: PlanningOfIssue | undefined

  /** One field of the issue, as `Edit` takes it. `then`: see `Writing`. */
  onEdit: (change: Change, then: () => void) => void
  onMeans: (change: MeansChange, then: () => void) => void
  /** Restores a trashed proof file referenced on a Done means line. */
  onRestoreFile?: ((id: number) => void) | undefined
  onAnswer: (ask: number, answer: string, then: () => void) => unknown
  /** A question isn't needed any more. */
  onNotNeeded?: (ask: number, then: () => void) => unknown
  onNotStuck: () => void
  /** Without words of the owner's the text is "Accepted.", because the server asks for one. */
  onAccept: (text: string, then: () => void) => unknown
  onSendBack: (text: string, then: () => void) => unknown
  onComment: (text: string, then: () => void) => unknown
  onEditComment: (id: number, from: string, to: string, then: () => void) => void
  onTrashComment: (id: number) => void
  /** `whose`: the name of who had it when the owner was asked. If somebody else has it by
      now, the server has to refuse. */
  /** An issue that waits for one agent is free for any again. */
  onLetAnybody?: () => void
  onEndClaim: (whose: string) => void
  /** `to`: the name of somebody of the crew. `from`: who had it when the owner said so, or
      `null` if nobody did. If that isn't so any more, the server has to refuse. */
  onGive: (to: string, from: string | null) => void
  /** Files on their way to it, and what can be done about them. */
  uploads: Pick<FilesProps, 'going' | 'onAttach' | 'onStop' | 'onStopAll' | 'onAgain' | 'onTakeAway'>
  /** Without it there is no place to write one. */
  onAddSubIssue?: (() => void) | undefined
  onSearch: (typed: string) => void
  onTie: (kind: TieKind, other: string) => void
  onDuplicate?: (other: string, status: Change) => void
  onUntie: (link: Link) => void
  onNotRelated: (from: string) => void
  onAllMentions?: (() => void) | undefined
  moreMentions?: { problem: string | undefined; loading: boolean; again: () => void } | undefined
  /** Without it there is no other team. */
  onMoveTeam?: (() => void) | undefined
  onSaveTemplate?: ((name: string) => Promise<unknown>) | undefined
  onCopyMarkdown: () => void
  onCopyBrief?: () => void
  onCopyBranch: () => void
  onTrash: () => void
  /** In the head: `AskAbout`, which opens the chat with the project's orchestrator. */
  ask?: ReactNode
  /** That chat, beside the issue, as long as it is open: a `Talk`. */
  panel?: ReactNode
}

/** The places of an issue page for estimates, votes, steps and cycles. */
export interface PlanningOfIssue {
  /** For recovering drafts. Null when nobody has asked, undefined while loading. */
  request?: OpinionRound | null | undefined
  opinions?: ReactNode
  opinionActions?: ReactNode
  /** Lines of the column: `PlanFacts`. */
  facts?: ReactNode
  /** Above everything in the column: a vote that runs, and the rounds that are over. */
  beside?: ReactNode
  /** Below the title: how a vote ended, or that the issue is too big. */
  top?: ReactNode
  /** The number of the vote that runs. What was written for another one is shown as lost.
      `undefined`: nobody knows yet whether one does. */
  vote?: number | null | undefined
  /** The field of the description has closed, with or without a change. */
  onDescriptionClosed?: (() => void) | undefined
}

/** The newest version, and who added it. */
export function newest({ versions }: FileView) {
  return versions[0]
}
