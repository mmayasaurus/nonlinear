import type { ReactNode } from 'react'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import type { TalkSidebar } from '../../parts/side-tabs/talk-sidebar.ts'
import type { RefreshAction } from '../../wire/RefreshAction.ts'
import type { ChatFile } from '../../wire/ChatFile.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { CompanyKeys } from '../../wire/CompanyKeys.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { TurnFile } from '../../wire/TurnFile.ts'
import type { Writing } from '../issue/props.ts'
import type { KeyModelPrices } from '../keys/chat-keys.ts'
import type { MoreOfChat, MoreOfModels } from './not-in-wire.ts'
import type { ChatAccount } from './words.ts'
import type { Around } from './around-field.tsx'

/** The names of the drafts of one chat: what is written to the model, its new name, what is told
    the model about the whole chat, and what is typed into a free line of its settings. The
    store keeps them under the chat's number: `useDrafts('chat-12')`. */
export const LIST_OP = { window: { chats: { list: { words: '', limit: 0 } } } } as const
export const BY_CHATS = { parts: ['chats', 'trash'] as const }

export const WORDS = 'words'
export const NAME = 'name'
export const INSTRUCTIONS = 'instructions'
export const lineDraft = (setting: string) => `line ${setting}`
/** The setting that such a line belongs to. */
export const settingOfDraft = (name: string) => (name.startsWith(lineDraft('')) ? name.slice(lineDraft('').length) : undefined)

/** What `useDrafts` gives, and beside it `takeOut`, as the issue page has it: only the words that
    were sent go out of the field, and what was typed after them stays. `restAfter` in
    `web/src/parts/drafts.ts` is that rule. */
export type ChatWriting = Drafting & Pick<Writing, 'takeOut'>

/** A file that goes along with the next message. It belongs to the draft, and stays with it. */
export interface GoingAlong {
  key: string
  name: string
  /** In bytes. */
  size: number
  isPicture: boolean
  /** Goes along only if the finished picture is different. */
  check?: boolean
  /** `here`: the server has it. Nothing is sent before all of them are. */
  state: 'sending' | 'here' | { refused: string }
}

/** What can be on its way in a chat. Each has a `Sending` of its own, so none of them waits for
    another one, and a no stands beside its button. Once an answer begins, let go of a no to
    `stop`, `go_on` and `ask_again`: their buttons come again with the next answer. */
export type ChatPlaceOfNo =
  | 'refresh' | 'say' | 'stop' | 'go_on' | 'ask_again' | 'older' | 'rename' | 'trash'
  | 'tune' | 'usual' | 'money' | 'model' | 'ask_too' | 'start_model' | 'work_pane'
  | 'branch' | 'chapter' | 'page'
export type ChatSaving = Partial<Record<ChatPlaceOfNo, Sending>>

/** What somebody does in a chat. `then` is called once the server has it, and not before: it
    puts the words away that were sent. */
export interface ChatDoes {
  onPermissions?: () => void
  onRefresh?: (last: number, action: RefreshAction, then?: () => void) => void
  onWork?: (project: number | null) => void
  onSaveMarkdown?: (words: string) => void
  onChatsKey?: (action: 'new' | 'next') => void
  /** The words as they were written, and all files that go along. Only these files are let go
      afterwards: another one can have come since. */
  onSay: (words: string, then: () => void) => unknown
  onStop: () => void
  /** Goes on where it stopped, or sends what waits. */
  onGoOn: () => void
  onAskAgain: () => void
  /** Older messages are asked for. */
  onOlder: () => void
  /** A link led to a message that isn't in this chat. */
  onMissing?: (said: number) => void
  /** The next files that a reply changed, after the first `from`. */
  onMoreFiles?: (said: number, from: number) => Promise<TurnFile[]>
  onAddFiles: (files: File[]) => void
  onLeaveOut: (key: string) => void
  onRename: (name: string, then: () => void) => void
  /** Only what was changed: each setting by its name, `null` to take it back to its usual, and
      `null` for instructions that stay. The server leaves every other setting as it is, so none is
      ever set by this that nobody pressed. A switch that costs real money, or may, isn't in it:
      `onMoney` is for those. Use `store.send`: when the chat closes, its last choice can come
      while the one before it is still on its way. A single `useSend` would skip it. */
  onTune: (change: Tuning, instructions: string | null, then: () => void) => void
  /** New chats with this model begin like this. */
  onUsual: (tuning: Tuning, then: () => void) => void
  /** A switch that costs real money. The Mac asks in a window of its own, so nothing has
      changed before `page.tuning` says so. `saving.money` is on its way as long as the Mac asks,
      and has the reason if nothing came of it. */
  onMoney?: (name: string, isOn: boolean) => void
  /** This chat goes on with another model. Use `store.send` as for `onTune`. */
  onOtherModel: (model: ModelView, then: () => void) => void
  /** Another chat begins with this one so far, with another model. `along`: what stands in the
      line here is sent there as its first message, and goes out of this one with `then`. The
      files are told by their `key`. Omitted until the server can copy a chat into a new one. */
  onAskToo?: ((model: ModelView, along: { words: string; files: readonly string[] } | null, then: () => void) => void) | undefined
  /** Opens a new issue with these words in it. It saves nothing. */
  onMakeIssue: (issue: { title: string; description: string }) => void
  onTrash: () => void
  onSignIn: (place: ChatPlace) => void
  /** Opens the settings of a model on this Mac. */
  onModelSettings?: (model: ModelView) => void
  /** Starts a model on this Mac after it waited for confirmation, then resumes the chat. */
  onStartModel?: (model: number) => void
  onContinue?: () => void
  /** A new chat with everything up to this message. It opens once it is there. */
  onBranch?: (said: number) => void
  /** An empty name takes the chapter away. */
  onChapter?: (said: number, was: string, name: string, then: () => void) => void
  onMakePage?: (page: { name: string; text: string }) => void
}

export interface ChatProps {
  /** A message to bring into view when arriving from Search. */
  found?: { id: number; words: string } | undefined
  contextSettings?: ReactNode
  /** What stands around the line to write in. Without it only what costs money and where it runs. */
  around?: Around | undefined
  projectName?: string | undefined
  /** Project conversations use the same controls, with the live issues and suggestions below each answer. */
  afterMessage?: (id: number, returnTo: () => HTMLElement | null | undefined) => ReactNode
  projectFoot?: ReactNode
  sendOff?: string | undefined
  isLoading?: boolean | undefined
  modelProblem?: string | undefined
  textOnly?: boolean
  /** The chat with what has come since in it: see `withNews`. */
  page: ChatPage
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  companyKeys?: CompanyKeys | undefined
  keyPrices?: KeyModelPrices | undefined
  accountsHref?: string | undefined
  onBrowseKeyModels?: ((row: KeyRow, then: (model: ModelView) => void) => void) | undefined
  onAddKey?: ((company: string) => void) | undefined
  onManageKeys?: (() => void) | undefined
  more?: MoreOfModels | undefined
  moreOfChat?: MoreOfChat | undefined
  writing: ChatWriting
  files?: readonly GoingAlong[] | undefined
  saving?: ChatSaving | undefined
  does: ChatDoes
  /** Why nothing can be changed now. */
  off?: string | undefined
  /** The address of a picture that was sent, for whoever can show it. */
  pictureOf?: ((file: ChatFile) => string | undefined) | undefined
  /** In the head, for whoever puts chats beside each other: what fills the page with it stands
      before the menu, and what puts it away at the very end. */
  panes?: ReactNode
  putAway?: ReactNode
  /** `MenuItem`s at the top of its menu, for the same. */
  moves?: ReactNode
  /** It is the one in which the keyboard writes, among several. */
  isNow?: boolean | undefined
  /** Optional tabbed sidebar beside this chat (Overview, Changes, Changed files, Files, Tasks). */
  sidebar?: TalkSidebar | undefined
}

/** The card keeps a way back to the composer for after a decision. */
export function AfterMessage({ id, render, returnTo }: {
  id: number
  render: NonNullable<ChatProps['afterMessage']>
  returnTo: () => HTMLElement | null | undefined
}) {
  return render(id, returnTo)
}
