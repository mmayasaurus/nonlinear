import { useAnswer } from '../../store/hooks.tsx'
import type { Running } from '../../wire/Running.ts'
import type { RunningFor } from '../../wire/RunningFor.ts'
import type { RunningNow } from '../../wire/RunningNow.ts'
import { mayHoldPasswords } from './code-quote.ts'
import type { SidebarState } from './state.ts'

export type { Running, RunningNow }

/** Extra detail shown when one helper or command is opened in the sidebar. */
export interface RunningDetail {
  /** What the agent asked the helper to do, if known. */
  told?: string | undefined
  /** Plain-text output lines (terminal control codes are stripped before display). */
  output?: string | undefined
  /** Another agent sharing the server port, shown before stopping a server. */
  usedBy?: { agent: string; portrait?: string | null | undefined; issue?: string | undefined; note: string } | undefined
  /** Timestamp (milliseconds) when the item finished, used for the 5-minute fold into "N finished". */
  finishedAt?: number | undefined
}

export interface RunningSource {
  live?: boolean
  problem?: string | undefined
  data: RunningNow | null
  details?: Readonly<Record<string, RunningDetail>> | undefined
  onStop?: ((item: Running) => void) | undefined
  onAskAgentToStop?: ((item: Running) => void) | undefined
}

// The badge follows the same list even when the sidebar is hidden. Closing the tab ends the watch.
export function useRunningNow(who: RunningFor | undefined, state: SidebarState): RunningSource {
  const open = state.tabs.some((tab) => tab.kind === 'tasks')
  const { answer, problem } = useAnswer(open && who ? { window: { running: who } } : undefined, {
    parts: ['running', 'crew'],
    issues: who && 'issue' in who ? [who.issue] : [],
  })
  return { live: true, data: answer ?? null, problem }
}

export function taskName(item: Running): string {
  if (mayHoldPasswords('', item.what) || /(?:--?|\b)(?:passw(?:or)?d|token|secret|api[-_]?key|authorization)\s*(?:[=:]|\s)/i.test(item.what)) {
    return item.kind === 'command' ? 'a command' : 'a helper'
  }
  return item.what
}

export const FINISHED_FOLD_AFTER = 5 * 60_000

export function isRunningActive(item: Pick<Running, 'state'>): boolean {
  return item.state === 'works' || item.state === 'asks_you'
}

/** Count shown on the sidebar toggle button while helpers or commands are running. */
export function activeRunningCount(now: RunningNow | null | undefined): number {
  if (!now) return 0
  return now.lines.filter(isRunningActive).length
}

export function taskCounts(helpers: number, commands: number, background = false): string {
  return [
    helpers && `${String(helpers)} ${helpers === 1 ? 'helper' : 'helpers'}`,
    commands && `${String(commands)} ${background ? 'in the background' : commands === 1 ? 'command' : 'commands'}`,
  ].filter(Boolean).join(', ')
}

export interface PartitionedRunning {
  helpers: Running[]
  commands: Running[]
  finished: Running[]
}

/** Splits running items into active/recent Helpers, active/recent In the background, and older
    finished items folded into "N finished" (after 5 minutes, or once already opened). */
export function partitionRunning(
  lines: readonly Running[],
  now: number,
  details: Readonly<Record<string, RunningDetail>> = {},
  openedIds: ReadonlySet<string> = new Set(),
): PartitionedRunning {
  const helpers: Running[] = []
  const commands: Running[] = []
  const finished: Running[] = []

  for (const item of lines) {
    const active = isRunningActive(item)
    // The server drops finished lines after five minutes. Its “since” is the start, even for a long job.
    const endedAt = details[item.id]?.finishedAt
    const isOldFinished = !active && (openedIds.has(item.id) || (endedAt !== undefined && now - endedAt >= FINISHED_FOLD_AFTER))
    if (isOldFinished) {
      finished.push(item)
    } else if (item.kind === 'command') {
      commands.push(item)
    } else {
      helpers.push(item)
    }
  }
  return { helpers, commands, finished }
}

/** Strips ANSI escape sequences and non-printable control characters so command/helper output
    renders safely as plain text. */
export function stripControlChars(text: string): string {
  // Strip CSI, OSC, and 2-byte ESC sequences, then remaining control chars except newline and tab.
  const withoutAnsi = text
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, '')
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b[@-Z\\-_]/g, '')
  // eslint-disable-next-line no-control-regex
  return withoutAnsi.replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f]/g, '')
}

/** Concise duration label ("9 sec", "1 min 14 sec", "14 min", "2 hr 5 min"). */
export function formatDuration(milliseconds: number): string {
  const total = Math.max(0, Math.floor(milliseconds / 1000))
  if (total < 60) return `${String(total)} sec`
  const mins = Math.floor(total / 60)
  const remSec = total % 60
  if (mins < 10 && remSec > 0) return `${String(mins)} min ${String(remSec)} sec`
  if (mins < 60) return `${String(mins)} min`
  const hours = Math.floor(mins / 60)
  const remMin = mins % 60
  return remMin > 0 ? `${String(hours)} hr ${String(remMin)} min` : `${String(hours)} hr`
}
