import { useCallback, useMemo, useState } from 'react'
import { usePref } from '../../store/hooks.tsx'
import { isSameTab, type SideTab, type SideTabInput, type SideTabKind } from './kinds.ts'
import { moveTabOrder } from './tab-row.ts'

// Persistent per-chat and per-room sidebar state: open/closed, width, tabs, order, active tab,
// plus an in-memory stack of recently closed tabs for reopen (⇧⌘T).

export const SIDEBAR_MIN_WIDTH = 280
export const SIDEBAR_MAX_WIDTH = 720
export const SIDEBAR_DEFAULT_WIDTH = 420

export interface SidebarState {
  v: 1
  open: boolean
  width: number
  tabs: readonly SideTab[]
  active: string | null
}

export interface SidebarDefaults {
  open: boolean
  width?: number | undefined
  tabs?: readonly SideTab[] | undefined
}

const MAX_CLOSED = 20

const VALID_KINDS: ReadonlySet<string> = new Set<SideTabKind>(['overview', 'changes', 'diff', 'file', 'tasks', 'chapters', 'turn'])

export function clampSidebarWidth(width: number): number {
  if (!Number.isFinite(width)) return SIDEBAR_DEFAULT_WIDTH
  return Math.round(Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, width)))
}

export function defaultSidebarState({ open, width = SIDEBAR_DEFAULT_WIDTH, tabs }: SidebarDefaults): SidebarState {
  const initialTabs: readonly SideTab[] = tabs && tabs.length > 0 ? tabs : [{ id: 'overview', kind: 'overview' }]
  return {
    v: 1,
    open,
    width: clampSidebarWidth(width),
    tabs: initialTabs,
    active: initialTabs[0]?.id ?? null,
  }
}

function isValidTab(raw: unknown): raw is SideTab {
  if (typeof raw !== 'object' || raw === null) return false
  const obj = raw as Record<string, unknown>
  if (typeof obj['id'] !== 'string' || obj['id'] === '') return false
  const kind = obj['kind']
  if (typeof kind !== 'string' || !VALID_KINDS.has(kind)) return false
  switch (kind as SideTabKind) {
    case 'overview':
    case 'chapters':
      return true
    case 'turn':
      return typeof obj['said'] === 'number' && typeof obj['path'] === 'string'
    case 'changes':
      return (obj['issue'] === undefined || typeof obj['issue'] === 'string') &&
        (obj['pinned'] === undefined || typeof obj['pinned'] === 'boolean')
    case 'diff':
      return typeof obj['issue'] === 'string' && typeof obj['path'] === 'string'
    case 'file':
      return typeof obj['issue'] === 'string' && typeof obj['fileId'] === 'number' && typeof obj['name'] === 'string'
    case 'tasks':
      return obj['selected'] === undefined || typeof obj['selected'] === 'string'
  }
}

/** Parses a stored sidebar preference string, returning `null` when empty or malformed. */
export function parseSidebarState(raw: string, allowTasks = false): SidebarState | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return null
    const obj = parsed as Record<string, unknown>
    if (obj['v'] !== 1 || typeof obj['open'] !== 'boolean' || !Array.isArray(obj['tabs'])) return null
    const tabs = obj['tabs'].filter(isValidTab).filter((tab) => allowTasks || tab.kind !== 'tasks')
    const width = typeof obj['width'] === 'number' ? clampSidebarWidth(obj['width']) : SIDEBAR_DEFAULT_WIDTH
    const activeRaw = typeof obj['active'] === 'string' ? obj['active'] : null
    const active = activeRaw !== null && tabs.some((tab) => tab.id === activeRaw) ? activeRaw : (tabs[0]?.id ?? null)
    const open = obj['open'] && tabs.length > 0
    return { v: 1, open, width, tabs, active }
  } catch {
    return null
  }
}

function makeTabId(kind: SideTabKind, existing: readonly SideTab[]): string {
  const taken = new Set(existing.map((tab) => tab.id))
  if (!taken.has(kind)) return kind
  let n = 2
  while (taken.has(`${kind}-${String(n)}`)) n += 1
  return `${kind}-${String(n)}`
}

/** Opens a tab (or focuses the matching existing tab, updating mutable fields like diff lines),
    and makes sure the sidebar is open. */
export function openTab(state: SidebarState, input: SideTabInput): SidebarState {
  const existingIndex = state.tabs.findIndex((tab) => isSameTab(tab, input))
  const existing = existingIndex >= 0 ? state.tabs[existingIndex] : undefined
  if (existing !== undefined) {
    const merged: SideTab = { ...existing, ...input, id: existing.id }
    const tabs = state.tabs.with(existingIndex, merged)
    return { ...state, open: true, tabs, active: existing.id }
  }
  const id = makeTabId(input.kind, state.tabs)
  const created: SideTab = { ...input, id }
  return {
    ...state,
    open: true,
    tabs: [...state.tabs, created],
    active: id,
  }
}

/** Closes one tab, returning the updated state and the closed tab (for the reopen stack). */
export function closeTab(state: SidebarState, id: string): { state: SidebarState; closed: SideTab | undefined } {
  const index = state.tabs.findIndex((tab) => tab.id === id)
  if (index < 0) return { state, closed: undefined }
  const closed = state.tabs[index]
  const tabs = state.tabs.filter((tab) => tab.id !== id)
  if (tabs.length === 0) {
    return { state: { ...state, open: false, tabs: [], active: null }, closed }
  }
  const active =
    state.active === id
      ? (tabs[Math.min(index, tabs.length - 1)]?.id ?? tabs[0]?.id ?? null)
      : state.active
  return { state: { ...state, tabs, active }, closed }
}

function toTabInput(tab: SideTab): SideTabInput {
  switch (tab.kind) {
    case 'overview':
      return { kind: 'overview' }
    case 'changes':
      return { kind: 'changes', issue: tab.issue, pinned: tab.pinned }
    case 'diff':
      return { kind: 'diff', issue: tab.issue, folder: tab.folder, path: tab.path, was: tab.was, lines: tab.lines, against: tab.against }
    case 'file':
      return { kind: 'file', issue: tab.issue, fileId: tab.fileId, name: tab.name, version: tab.version }
    case 'tasks':
      return { kind: 'tasks', selected: tab.selected }
    case 'chapters':
      return { kind: 'chapters' }
    case 'turn':
      return { kind: 'turn', said: tab.said, path: tab.path }
  }
}

/** Reopens the most recently closed tab, inserting it if not already present and focusing it. */
export function reopenClosedTab(
  state: SidebarState,
  closedStack: readonly SideTab[],
): { state: SidebarState; closedStack: readonly SideTab[] } {
  const tab = closedStack.at(-1)
  if (!tab) return { state, closedStack }
  const rest = closedStack.slice(0, -1)
  return { state: openTab(state, toTabInput(tab)), closedStack: rest }
}

export function selectTab(state: SidebarState, id: string): SidebarState {
  if (!state.tabs.some((tab) => tab.id === id)) return state
  return { ...state, open: true, active: id }
}

export function reorderTab(state: SidebarState, fromIndex: number, toIndex: number): SidebarState {
  const tabs = moveTabOrder(state.tabs, fromIndex, toIndex)
  return { ...state, tabs }
}

export function toggleSidebar(state: SidebarState, nextOpen?: boolean): SidebarState {
  const open = nextOpen ?? !state.open
  if (!open) return { ...state, open: false }
  if (state.tabs.length === 0) {
    const fallback: SideTab = { id: 'overview', kind: 'overview' }
    return { ...state, open: true, tabs: [fallback], active: fallback.id }
  }
  const active = state.active !== null && state.tabs.some((tab) => tab.id === state.active) ? state.active : (state.tabs[0]?.id ?? null)
  return { ...state, open: true, active }
}

export function setSidebarWidth(state: SidebarState, width: number): SidebarState {
  return { ...state, width: clampSidebarWidth(width) }
}

export function updateTab(state: SidebarState, id: string, patch: (tab: SideTab) => SideTab): SidebarState {
  const index = state.tabs.findIndex((tab) => tab.id === id)
  const current = index >= 0 ? state.tabs[index] : undefined
  if (current === undefined) return state
  const next = patch(current)
  if (next === current) return state
  return { ...state, tabs: state.tabs.with(index, next) }
}

export interface SidebarController {
  state: SidebarState
  closedStack: readonly SideTab[]
  /** Several go in at once: each call starts from the state as it was drawn. */
  open: (...inputs: readonly SideTabInput[]) => void
  close: (id: string) => void
  reopen: () => void
  select: (id: string) => void
  reorder: (fromIndex: number, toIndex: number) => void
  toggle: (nextOpen?: boolean) => void
  setWidth: (width: number, commit?: boolean) => void
  update: (id: string, patch: (tab: SideTab) => SideTab) => void
}

function buildController(
  state: SidebarState,
  commit: (next: SidebarState) => void,
  previewWidth: number | null,
  setPreviewWidth: (width: number | null) => void,
  closedStack: readonly SideTab[],
  setClosedStack: (stack: readonly SideTab[]) => void,
): SidebarController {
  const effectiveState = previewWidth === null ? state : { ...state, width: clampSidebarWidth(previewWidth) }
  return {
    state: effectiveState,
    closedStack,
    open: (...inputs) => { commit(inputs.reduce((now, input) => openTab(now, input), state)) },
    close: (id) => {
      const { state: next, closed } = closeTab(state, id)
      if (closed) setClosedStack([...closedStack, closed].slice(-MAX_CLOSED))
      commit(next)
    },
    reopen: () => {
      const { state: next, closedStack: nextClosed } = reopenClosedTab(state, closedStack)
      setClosedStack(nextClosed)
      commit(next)
    },
    select: (id) => { commit(selectTab(state, id)) },
    reorder: (from, to) => { commit(reorderTab(state, from, to)) },
    toggle: (nextOpen) => { commit(toggleSidebar(state, nextOpen)) },
    setWidth: (width, done = true) => {
      const clamped = clampSidebarWidth(width)
      if (done) {
        setPreviewWidth(null)
        commit(setSidebarWidth(state, clamped))
      } else {
        setPreviewWidth(clamped)
      }
    },
    update: (id, patch) => { commit(updateTab(state, id, patch)) },
  }
}

/** Store-backed sidebar state persisted per chat or room via `usePref`. */
export function useSidebarState(
  scope: string,
  defaults: SidebarDefaults,
  allowTasks = false,
): SidebarController {
  const prefKey = `sidebar.${scope}`
  const [raw, setRaw] = usePref<string>(prefKey, '')
  const [previewWidth, setPreviewWidth] = useState<number | null>(null)
  const [closedStack, setClosedStack] = useState<readonly SideTab[]>([])
  const { open: defaultOpen, width: defaultWidth, tabs: defaultTabs } = defaults
  const fallback = useMemo(
    () => defaultSidebarState({ open: defaultOpen, width: defaultWidth, tabs: defaultTabs }),
    [defaultOpen, defaultWidth, defaultTabs],
  )
  const parsed = useMemo(() => parseSidebarState(raw, allowTasks), [raw, allowTasks])
  const state = parsed ?? fallback

  const commit = useCallback(
    (next: SidebarState) => {
      setRaw(JSON.stringify(next))
    },
    [setRaw],
  )

  return useMemo(
    () => buildController(state, commit, previewWidth, setPreviewWidth, closedStack, setClosedStack),
    [state, commit, previewWidth, closedStack],
  )
}

/** Local-state sidebar controller for gallery previews and standalone screens without a store. */
export function useLocalSidebarState(initial: SidebarState): SidebarController {
  const [state, setState] = useState<SidebarState>(initial)
  const [previewWidth, setPreviewWidth] = useState<number | null>(null)
  const [closedStack, setClosedStack] = useState<readonly SideTab[]>([])
  return useMemo(
    () => buildController(state, setState, previewWidth, setPreviewWidth, closedStack, setClosedStack),
    [state, previewWidth, closedStack],
  )
}
