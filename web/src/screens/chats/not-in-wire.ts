// What the drawings of the chats show and the server doesn't say yet. Every page here works
// without any of it, and then says less. Once `crates/wire/` has the same, its types take the
// place of these.

import type { ChatSetting } from '../../wire/ChatSetting.ts'
import type { Tuning } from '../../wire/Tuning.ts'

/** Where one of the owner's own models runs, and with it where the words go. `ChatPlace` only
    says "on this Mac". Without this the page never says that they stay there. */
export type RunsAt =
  /** Nonlinear started it on this Mac, and it has no internet. */
  | { is: 'shut_in' }
  /** A program that runs on this Mac anyway, such as Ollama. */
  | { is: 'in_program'; program: string }
  /** A program on this Mac that may pass the words on. */
  | { is: 'maybe_elsewhere' }
  /** Another computer, by the name that the owner gave it. `away`: since when it is silent. */
  | { is: 'on_computer'; computer: string; away?: number | undefined }
  /** At a company that charges by use, such as Ollama's cloud. */
  | { is: 'at_company'; company: string }

/** More about one model of the server's list. */
export interface MoreOfModel {
  runs?: RunsAt
  /** At the right of its line in the picker: "Splash · Running", "vLLM · 128K tokens". */
  note?: string
  /** Whether pictures can go along. Without it nobody knows, and they can be tried. */
  pictures?: boolean
  /** The program may load this model here or on another computer. */
  memoryWarning?: string
  /** Those of its switches that cost real money, by their names. `[]`: none does. Without it
      nobody knows, and then each of them may. */
  money?: readonly string[]
  /** Sets of numbers to start from, such as "Careful" and "Imaginative". */
  sets?: readonly TuningSet[]
}
/** By the number of the model in the server's list. */
export type MoreOfModels = Readonly<Record<number, MoreOfModel>>

export interface TuningSet {
  id: string
  name: string
  tuning: Tuning
}

/** A chat that waits until a computer is free. */
export interface InLine {
  computer: string
  /** So many are before it. 0: it is next. */
  before: number
  /** So many answers are being written there now. */
  busy: number
}

/** More about one chat. */
export interface MoreOfChat {
  line?: InLine | undefined
  /** How long its model took to start the last time, in seconds. */
  startTook?: number | undefined
}

/** How a model on this Mac is set for its next start. */
export interface MacModelSetup {
  name: string
  /** So many chats use it now. `null`: it isn't running. */
  runningFor: number | null
  groups: readonly { title: string; settings: readonly ChatSetting[] }[]
  values: Tuning
  /** The chats that have to wait while it starts again, by their names. */
  wouldWait: readonly string[]
  /** What can't be changed, in one sentence. */
  always?: string | undefined
}

/** What is asked before a big model starts on this Mac. */
export interface BigStart {
  model: string
  program: string
  /** In GB. */
  memory: number
  free: number
  onDisk: number
  /** What another program holds in memory now. */
  held?: { program: string; model: string; memory: number } | undefined
  /** Who is at work, by name. */
  agents: readonly string[]
  /** The model that stops for it. */
  stops?: string | undefined
}
