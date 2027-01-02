import type { IconName } from '../../icons/icons.ts'

// Single registry of sidebar tab kinds. Future tabs (browser, canvas, docs, terminal) add one
// entry to `SideTab` and one entry to `sideTabKinds`.

export type SideTab =
  | { id: string; kind: 'overview' }
  | { id: string; kind: 'changes'; issue?: string | undefined; pinned?: boolean | undefined }
  | {
      id: string
      kind: 'diff'
      issue: string
      folder?: string | undefined
      path: string
      was?: string | null | undefined
      against?: 'start' | 'last_commit' | undefined
      lines?: { from: number; to: number; side?: 'before' | 'now' | undefined } | undefined
    }
  | {
      id: string
      kind: 'file'
      issue: string
      fileId: number
      name: string
      version?: number | undefined
    }
  | { id: string; kind: 'tasks'; selected?: string | undefined }
  /** Only beside a chat with a model. */
  | { id: string; kind: 'chapters' }
  /** One file as a reply changed it. It stays like that, whatever happens in the folder later. */
  | { id: string; kind: 'turn'; said: number; path: string }

export type SideTabKind = SideTab['kind']

/** Tab payload when opening a tab (an `id` is generated if no matching tab is open yet). */
export type SideTabInput = SideTab extends infer T ? (T extends { id: string } ? Omit<T, 'id'> : never) : never

export interface SideTabKindDef<K extends SideTabKind = SideTabKind> {
  kind: K
  label: string
  description: string
  icon: IconName
  /** Shown directly in the sidebar "+" menu. */
  addable: boolean
  shortName: (tab: Extract<SideTab, { kind: K }>) => string
  fullName: (tab: Extract<SideTab, { kind: K }>) => string
  same: (a: Extract<SideTab, { kind: K }>, b: Omit<Extract<SideTab, { kind: K }>, 'id'>) => boolean
}

export type AnySideTabKindDef = { [K in SideTabKind]: SideTabKindDef<K> }[SideTabKind]

function fileBaseName(path: string): string {
  const parts = path.split('/')
  return parts.at(-1) || path
}

export const OVERVIEW_KIND: SideTabKindDef<'overview'> = {
  kind: 'overview',
  label: 'Overview',
  description: 'Participants and their current work',
  icon: 'crew',
  addable: true,
  shortName: () => 'Overview',
  fullName: () => 'Overview',
  same: () => true,
}

/** One ordered list of all tab kinds in the chat/room sidebar. */
export const sideTabKinds: readonly AnySideTabKindDef[] = [
  OVERVIEW_KIND,
  {
    kind: 'changes',
    label: 'Changes',
    description: 'Code changes for an issue',
    icon: 'code',
    addable: true,
    shortName: (tab) => (tab.issue ? `Changes · ${tab.issue}` : 'Changes'),
    fullName: (tab) =>
      tab.issue
        ? `Changes for ${tab.issue}${tab.pinned ? ' (pinned)' : ''}`
        : 'Changes',
    same: (a, b) => a.issue === b.issue && Boolean(a.pinned) === Boolean(b.pinned),
  },
  {
    kind: 'diff',
    label: 'Changed file',
    description: 'Changes in one file',
    icon: 'file',
    addable: false,
    shortName: (tab) => fileBaseName(tab.path),
    fullName: (tab) => `${tab.path} (${tab.issue})`,
    same: (a, b) => a.issue === b.issue && a.path === b.path,
  },
  {
    kind: 'file',
    label: 'File',
    description: 'Attached file from an issue',
    icon: 'clip',
    addable: false,
    shortName: (tab) => tab.name,
    fullName: (tab) => `${tab.name} (${tab.issue})`,
    same: (a, b) => a.issue === b.issue && a.fileId === b.fileId,
  },
  {
    kind: 'tasks',
    label: 'Background tasks',
    description: 'Helpers and running commands',
    icon: 'terminal',
    addable: true,
    shortName: () => 'Tasks',
    fullName: () => 'Background tasks',
    same: () => true,
  },
  {
    kind: 'chapters',
    label: 'Chapters',
    description: 'Named places in this chat',
    icon: 'flag',
    addable: false,
    shortName: () => 'Chapters',
    fullName: () => 'Chapters',
    same: () => true,
  },
  {
    kind: 'turn',
    label: 'File in a reply',
    description: 'What one reply changed in a file',
    icon: 'file',
    addable: false,
    shortName: (tab) => fileBaseName(tab.path),
    fullName: (tab) => `${tab.path} (one reply)`,
    same: (a, b) => a.said === b.said && a.path === b.path,
  },
]

const byKind = new Map<SideTabKind, AnySideTabKindDef>(sideTabKinds.map((entry) => [entry.kind, entry]))

export function tabKindOf(kind: SideTabKind): AnySideTabKindDef {
  return byKind.get(kind) ?? OVERVIEW_KIND
}

export function tabShortName(tab: SideTab): string {
  const def = tabKindOf(tab.kind) as { shortName: (item: SideTab) => string }
  return def.shortName(tab)
}

export function tabFullName(tab: SideTab): string {
  const def = tabKindOf(tab.kind) as { fullName: (item: SideTab) => string }
  return def.fullName(tab)
}

export function isSameTab(a: SideTab, b: SideTabInput): boolean {
  if (a.kind !== b.kind) return false
  const def = tabKindOf(a.kind) as { same: (first: SideTab, second: SideTabInput) => boolean }
  return def.same(a, b)
}
