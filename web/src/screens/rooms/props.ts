import type { OpenQuote } from '../../parts/side-tabs/talk-sidebar.ts'
import type { ReactNode } from 'react'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { AttachmentView } from '../../wire/AttachmentView.ts'
import type { FromStore } from '../panes/store.ts'
import type { AgentNow, CircleView, MadeOf, RoomId, RoomPage, RoomView, SaidId, SaidView, Say } from './made-of.ts'
import type { GoingAlong } from './write.tsx'

// What a room needs. It asks for nothing by itself.

/** The room, and who is in it. */
export interface RoomHere {
  room: RoomId
  /** What it is called, as in `RoomView`. */
  name: string
  /** Who is in it, in the order in which they stand: in "Everyone" the whole crew, in a project
      who works there, on an issue who wrote there or has it, and the two of a talk of two. */
  agents: readonly AgentNow[]
  fields?: Readonly<Record<string, { name: string; text: string }>> | undefined
  /** Who has the issue of this room. */
  holder: AgentNow | undefined
  /** The status of that issue, for its mark. `stuck` if it is stuck. */
  status: string | undefined
  /** The issue that a talk of two is about. */
  about?: string | undefined
  /** Two agents went back and forth here, and aren't told any more. */
  hasCircle: boolean
}

/** What a room was asked to make of a message. An issue is made in "New issue". */
export type Kind = 'issue' | 'decision' | 'fact'

/** What an issue is called, by its ID. Nothing if there is none. */
export type IssueOf = (id: string) => { title: string; href: string; status: string } | undefined

/** From the store: words whose place is gone can belong to the issue of a question, and not to the
    room. */
export interface TalkProps extends Pick<FromStore, 'useAllDrafts' | 'useUnsaved' | 'write'> {
  here: RoomHere
  /** Stays the same when the issue moves to another team. */
  sameRoom?: string
  /** Those of the crew who could be named and aren't in this room. */
  others: readonly AgentNow[]
  /** The name of the owner, for the letter in their portrait. */
  owner: string
  /** `null` until it is here. The same object as long as nothing in it has changed: all that is
      worked out from it is worked out once for each. It can have as many messages as it likes, only
      `MOST` of them are drawn at a time. */
  page: RoomPage | null
  circle: CircleView | null
  /** The drafts of the room: `useDrafts(roomKey(room))`. */
  writing: Drafting
  /** How far the message has come that is on its way from here, also if it was sent before
      somebody looked at another room and came back. */
  saying: Sending
  /** What goes along with it. */
  files: readonly GoingAlong[]
  /** The same for each talk that is settled or opened from here, by `saidKey` of its beginning. */
  settling: Readonly<Record<string, Sending>>
  /** The same for "Leave it". */
  leaving: Sending
  /** Older lines are on their way. */
  isLoading?: boolean
  /** Talks that are settled aren't shown at all. */
  hidesSettled?: boolean
  off?: string | undefined
  issue: IssueOf
  fileHref: (file: AttachmentView) => string
  /** Where a decision or a fact stands. */
  madeHref?: (made: MadeOf) => string
  onOpenDecision?: (id: number) => void
  /** A question of an agent, with all that is needed to answer it. It is the `Question` part in a
      component that has a `useSend()` of its own, with `key={askKey(ask)}`, as on "Waiting on
      you". The same question is answered in both places at once. */
  question: (ask: AskView) => ReactNode
  /** `files` are the keys of what goes along (`GoingAlong`). Once the server has it, give
      `then` the current draft text, even if the owner has left the room. */
  onSay: (say: Omit<Say, 'files'>, files: readonly string[], then: (current?: string) => void) => unknown
  onAddFiles?: (files: File[]) => void
  onLeaveOut?: (key: string) => void
  /** `then` once the server has it, also if the page shows it only a moment later. */
  onSettle?: (talk: SaidId, settled: boolean, then: () => void) => void
  /** Brings the lines before those that are here. Only a press retries a failed page. */
  onEarlier: (byHand?: boolean) => void
  /** Everything up to this message was on the screen. */
  onSeen: (upto: SaidId) => void
  underAgent?: (said: SaidView, id: number) => ReactNode
  underComment?: (id: number) => ReactNode
  onTrash?: (id: SaidId) => void
  /** Bring a search result or a linked message into view. */
  jump?: { key: string } | undefined
  markedAll?: boolean
  onLeaveCircle?: (circle: CircleView, then: () => void) => void
  /** Puts a line into the clipboard with which somebody can tell this agent that a message waits. */
  onCopyLine: (crew: number) => void
  onCopyLink?: (said: SaidId) => void
  /** Opens a quoted code location in the sidebar (from a draft tag or a sent owner message). */
  onOpenQuote?: OpenQuote | undefined
  /** Opens what makes something of a message: "New issue" for an issue, `Become` for the others. */
  onDecide?: (said: SaidView) => void
  onMake?: (kind: Kind, said: SaidView) => void
}

/** The list of the rooms. */
export interface RoomsProps {
  controls?: Pick<import('./find.tsx').Tools, 'onMark' | 'onSettled' | 'onHide' | 'hidesSettled'> | undefined
  /** As `rooms` of the core gives them: everyone, the projects, the issues, the pairs. */
  rooms: readonly RoomView[]
  /** The room that was chosen. `null`: none was. Hand over the first one as `room` then: a large
      window shows it, and a small one only the list. */
  open: RoomId | null
  /** The crew, for the faces of two agents. */
  crew: readonly Pick<AgentNow, 'id' | 'name' | 'portrait'>[]
  /** The color of a project, by its number. */
  projectColor: (project: number) => string | null
  statusOf: (issue: string) => string | undefined
  hrefOf: (room: RoomId) => string
  chatsHref?: string
  /** Kept with the list when another room opens or the narrow switcher closes. */
  filter?: { name: string; unread: boolean; onName: (name: string) => void; onUnread: (only: boolean) => void }
  /** The issues that were found for what is typed at "Room for an issue…". `null` while it looks. */
  found: readonly { id: string; title: string; status_kind: string; outside: boolean }[] | null
  /** That there are more than `found` has. */
  foot?: string | undefined
  /** What to say if nothing was found. */
  nothing?: string | undefined
  onSearch: (typed: string) => void
  /** Brings the room of an issue into the list, and opens it. */
  onListRoom: (issue: string) => void
  off?: string | undefined
}

