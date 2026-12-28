import type { ReactNode } from 'react'
import type { Drafting, Sending } from '../../parts/drafts.ts'
import type { ChatFile } from '../../wire/ChatFile.ts'
import type { ChatPage } from '../../wire/ChatPage.ts'
import type { ChatPlace } from '../../wire/ChatPlace.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { Tuning } from '../../wire/Tuning.ts'
import type { MoreOfChat, MoreOfModels } from './not-in-wire.ts'
import type { ChatAccount } from './words.ts'

/** The names of the drafts of one chat: what is written to the model, its new name, and what is
    told the model about the whole chat. The store keeps them under the chat's number, so
    hand on `useDrafts('chat-12')` as it is. */
export const WORDS = 'words'
export const NAME = 'name'
export const INSTRUCTIONS = 'instructions'

/** A file that goes along with the next message. It belongs to the draft, and stays with it. */
export interface GoingAlong {
  key: string
  name: string
  /** In bytes. */
  size: number
  isPicture: boolean
  /** `here`: the server has it. Nothing is sent before all of them are. */
  state: 'sending' | 'here' | { refused: string }
}

/** What can be on its way in a chat. Each has a `Sending` of its own, so that a no stands where
    it belongs. */
export type ChatPlaceOfNo = 'say' | 'act' | 'rename' | 'tune' | 'usual' | 'model' | 'money'
export type ChatSaving = Partial<Record<ChatPlaceOfNo, Sending>>

/** What somebody does in a chat. `then` is called once the server has it, and not before: it
    puts the words away that were sent. */
export interface ChatDoes {
  /** The words as they were written, and all files that go along. */
  onSay: (words: string, then: () => void) => void
  onStop: () => void
  /** Goes on where it stopped, or sends what waits. */
  onGoOn: () => void
  onAskAgain: () => void
  /** Older messages are asked for. */
  onOlder: () => void
  onAddFiles: (files: File[]) => void
  onLeaveOut: (key: string) => void
  onRename: (name: string, then: () => void) => void
  onTune: (tuning: Tuning, instructions: string, then: () => void) => void
  /** New chats with this model begin like this. */
  onUsual: (tuning: Tuning, then: () => void) => void
  /** A switch that costs real money. The Mac asks in a window of its own, so nothing has
      changed before `page.tuning` says so. `saving.money` is on its way as long as the Mac asks,
      and has the reason if nothing came of it. */
  onMoney: (name: string, isOn: boolean) => void
  /** This chat goes on with another model. */
  onOtherModel: (model: ModelView) => void
  /** Another chat begins with this one so far, with another model. */
  onAskToo: (model: ModelView) => void
  /** Opens a new issue with these words in it. It saves nothing. */
  onMakeIssue: (issue: { title: string; description: string }) => void
  onTrash: () => void
  onSignIn: (place: ChatPlace) => void
  /** Opens the settings of a model on this Mac. */
  onModelSettings?: (model: ModelView) => void
}

export interface ChatProps {
  /** The chat with what has come since in it: see `withNews`. */
  page: ChatPage
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  more?: MoreOfModels | undefined
  moreOfChat?: MoreOfChat | undefined
  writing: Drafting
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
}
