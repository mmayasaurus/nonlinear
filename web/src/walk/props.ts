import { createContext, type ReactElement, type ReactNode } from 'react'
import type { MacPane } from '../wire/MacPane.ts'
import type { Walk } from '../wire/Walk.ts'
import type { SoFar, WalkPage } from './how.ts'

/** What the app says about its own box for a secret. **Nothing else about it ever comes to the
    page:** not the secret, not how long it is. `cleared`: it was pasted, and the clipboard was
    emptied after it. `gone`: there was one, and Nonlinear didn't keep it. */
export type Box = 'empty' | 'pasted' | 'cleared' | 'gone'

/** What somebody typed, picked and pasted, by the `id` of what was asked. All of it is kept above
    the steps, so nothing goes when another step opens.

    **Whoever holds this sees to two things,** or a green tick stands for something that nobody
    looked at:

    1. Another answer takes back what was checked with the last one: in the same moment, the step
       that asked goes out of `done` and out of `said`. After a paste, too.
    2. What a look says that was asked for before the newest answer of its step is dropped.

    The part sees to a third: it never goes on by itself while somebody is in a field of the step. */
export interface Answers {
  /** Of a line: each letter as it is typed. A draft like every other in Nonlinear, until its step
      has worked. A secret is never in here. */
  typed: Readonly<Record<string, string>>
  /** Of a choice, and of a folder: its path. */
  picked: Readonly<Record<string, string>>
  /** What there is to choose from, where only a look can find that out. */
  found?: Readonly<Record<string, readonly string[]>>
  boxes: Readonly<Record<string, Box>>
  onType: (ask: string, text: string) => void
  onPick: (ask: string, choice: string) => void
  /** Opens the Mac's window to choose a folder. */
  onFolder: (ask: string) => void
  /** The app opens its own box over the window. What is pasted there never comes here. */
  onPaste: (ask: string) => void
}

/** Something at the company that still works although the walk was stopped, such as a key. */
export interface LeftThere {
  madeAt: number
  /** When it ends by itself. `null`: never. */
  endsAt: number | null
  /** Which step has the button to its page. */
  step: string
}

/** The chat beside a step. The words in it are the chat's own part: here is only what is around. */
export interface Asking {
  /** Which step it is about. */
  step: string
  /** All that goes along with the question, exactly as it goes: our server made it, and took out
      whatever nobody else should have. A sign in it that shows as nothing is shown by its number. */
  first: string
  /** Why there is nobody to ask, and what to do. Then only copying is left. */
  missing?: string | undefined
  /** Who can answer. */
  models: readonly { id: string; name: string; note?: string }[]
  model: string | null
  onModel: (model: string) => void
  /** To which company the words go: "Goes to Example AI, account 1." */
  goesTo: string
  /** A draft, too, until its step has worked. */
  question: string
  onQuestion: (text: string) => void
  onSend: () => void
  isSending: boolean
  refused?: string | undefined
  /** What was said so far. Nothing was sent as long as there is none. */
  talk?: ReactNode
  onClose: () => void
}

export interface WalkProps extends SoFar {
  walk: Walk
  page: WalkPage
  /** Another page. It also comes by itself, once a step has worked. */
  onPage: (page: WalkPage) => void
  /** The steps that somebody has asked to look at, as long as there is no answer. Not the looks that
      Nonlinear does by itself while the page is open: the buttons would go off each time. */
  looking: readonly string[]
  /** The step that Nonlinear is doing right now. */
  doing: string | null
  /** What "Do it for me" would do, by step, one line each. Not there yet: it is being asked, or
      was refused, which `refused` says. None at all: nothing is left to do. */
  would: Readonly<Record<string, readonly string[]>>
  /** What was said about the walk and isn't saved yet. Set it in the same moment as it is sent. */
  saving?: Saving | undefined
  /** The server's no to what was pressed last, and at which step. Of a walk that was stopped: the
      step at which. Drop it when something is sent again. */
  refused?: { step: string; says: string } | undefined
  answers: Answers
  /** Small pictures by the name that a step has for one. */
  pictures?: Readonly<Record<string, ReactElement>>
  /** Words that somebody may want explained. Each has its little "i" where it stands. */
  explains?: readonly Explained[]
  /** Other ways to the same end, by the name of their walk. */
  beside?: readonly OtherWalk[]
  /** What waited for this one, such as pairing a phone. */
  next?: OtherWalk | undefined
  onOther: (walk: string) => void
  /** Where it was stopped, and when. */
  stopped?: { step: string; at: number } | undefined
  leftThere?: LeftThere | undefined
  /** It isn't there any more. */
  onLeftThereGone: (how: 'deleted' | 'ended') => void
  onLook: (step: string) => void
  onLookAtAll: () => void
  /** Only after a press, and only what `would` said. */
  onDo: (step: string) => void
  /** Looks at everything, and then does what `would` said of each step. */
  onDoAll: () => void
  /** The person says that a step is done, or takes that back. */
  onSay: (step: string, isDone: boolean) => void
  /** The Mac's own settings. */
  onOpenMac: (pane: MacPane) => void
  /** Puts what the chat would get about this step where ⌘V finds it. It is asked of the server,
      which takes out what nobody else should have. */
  onCopy: (step: string) => Promise<void>
  /** The chat beside the step, while it is open. */
  asking?: Asking | undefined
  onAsk: (step: string) => void
  onStartOver: () => void
  /** Asks first: see `TakeAway`. */
  onTakeAway: () => void
  /** Leaves it as it is. It can be gone on with. */
  onLater: () => void
  onDone: () => void
  off?: string | undefined
}

/** `said`: that a step is done, or isn't. `over`: starting over. The other two: what became of
    something at the company. */
export type Saving = { what: 'said'; step: string } | { what: 'over' | 'deleted' | 'ended' }

/** Why something else can't be said meanwhile. */
export const SAVING = 'Not while this is being saved'

export interface OtherWalk {
  id: string
  title: string
}

export interface Explained {
  /** As it stands in the texts of the walk. */
  word: string
  says: string
}

/** The words that this walk explains, for whatever shows one of its texts. */
export const Explains = createContext<readonly Explained[]>([])
