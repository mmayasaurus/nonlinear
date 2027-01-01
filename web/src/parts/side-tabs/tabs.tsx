import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { capsFor } from '../../keys.ts'
import { Button, IconButton } from '../button.tsx'
import { Keys } from '../keys.tsx'
import { Menu, MenuItem, MenuRule, MenuSection, SubMenu } from '../menu.tsx'
import { Title } from '../title.tsx'
import { sideTabKinds, tabFullName, tabKindOf, tabShortName, type SideTab, type SideTabInput } from './kinds.ts'
import { nextTabId, splitTabs } from './tab-row.ts'

export interface AvailableFile {
  issue: string
  fileId: number
  name: string
  version?: number | undefined
}

export interface SideTabsBarProps {
  tabs: readonly SideTab[]
  active: string | null
  panelId: string
  /** Whether background tasks are supported in this view (gallery or wired server). */
  supportsTasks: boolean
  /** Most recently closed tab, offered in the "+" menu to reopen. */
  lastClosed?: SideTab | undefined
  /** Attached files available to open directly from the "+" menu. */
  availableFiles?: readonly AvailableFile[] | undefined
  onSelect: (id: string) => void
  onClose: (id: string) => void
  onOpen: (input: SideTabInput) => void
  onReopen: () => void
  onReorder: (fromIndex: number, toIndex: number) => void
  onHide: () => void
}

const TAB_MIN_WIDTH = 96
const MORE_WIDTH = 44
const DRAG_THRESHOLD = 6

/** Tab bar at the top of the sidebar: icon, short name (full name in tooltip), ×, overflow "+N",
    "+" menu for opening or reopening tabs, and far-right × to hide the whole sidebar (WatchBrowser.png). */
export function SideTabsBar({
  tabs,
  active,
  panelId,
  supportsTasks,
  lastClosed,
  availableFiles = [],
  onSelect,
  onClose,
  onOpen,
  onReopen,
  onReorder,
  onHide,
}: SideTabsBarProps) {
  const rowRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [focusedId, setFocusedId] = useState<string | null>(null)
  const [dragState, setDragState] = useState<{ id: string; overId: string | null } | null>(null)
  const draggedRef = useRef(false)
  const drag = useRef<AbortController | null>(null)
  useEffect(() => () => { drag.current?.abort() }, [])
  const afterClose = useRef<string | null>(null)
  const prevRef = useRef<{ tabs: readonly SideTab[]; here: readonly SideTab[] }>({ tabs: [], here: [] })

  useEffect(() => {
    const el = rowRef.current
    if (!el) return
    const measure = () => { setWidth(el.clientWidth) }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => { observer.disconnect() }
  }, [])

  const liveFocused = focusedId !== null && tabs.some((tab) => tab.id === focusedId) ? focusedId : null
  if (focusedId !== null && liveFocused === null) setFocusedId(null)

  const { here, more } = splitTabs(tabs, width > 0 ? width : 600, {
    tabWidth: TAB_MIN_WIDTH,
    moreWidth: MORE_WIDTH,
    gap: 4,
    rank: (tab) => (tab.id === liveFocused ? 0 : tab.id === active ? 1 : 2),
  })

  const stopId = here.find((tab) => tab.id === liveFocused)?.id ?? here.find((tab) => tab.id === active)?.id ?? here[0]?.id

  useLayoutEffect(() => {
    const gone = afterClose.current
    const previous = prevRef.current
    if (gone !== null && !tabs.some((tab) => tab.id === gone)) {
      afterClose.current = null
      const at = previous.here.findIndex((tab) => tab.id === gone)
      const next = nextTabId(previous.tabs, gone, here, Math.max(0, at), (tab) => tab.id)
      if (next) rowRef.current?.querySelector<HTMLElement>(`[data-side-tab="${CSS.escape(next)}"]`)?.focus()
    }
    prevRef.current = { tabs, here }
  })

  const focusTab = (id: string | undefined) => {
    if (id === undefined) return
    setFocusedId(id)
    rowRef.current?.querySelector<HTMLElement>(`[data-side-tab="${CSS.escape(id)}"]`)?.focus()
  }

  const handleClose = (id: string) => {
    afterClose.current = id
    onClose(id)
  }

  const onTabKeyDown = (event: KeyboardEvent<HTMLDivElement>, tab: SideTab) => {
    const fullIndex = tabs.findIndex((one) => one.id === tab.id)
    const rowIndex = here.findIndex((one) => one.id === tab.id)

    if (event.altKey && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
      if (event.key === 'ArrowLeft' && fullIndex > 0) {
        event.preventDefault()
        onReorder(fullIndex, fullIndex - 1)
        return
      }
      if (event.key === 'ArrowRight' && fullIndex >= 0 && fullIndex < tabs.length - 1) {
        event.preventDefault()
        onReorder(fullIndex, fullIndex + 1)
        return
      }
    }

    if (event.metaKey || event.ctrlKey || event.altKey) return
    const moves: Record<string, number> = {
      ArrowLeft: rowIndex - 1,
      ArrowRight: rowIndex + 1,
      Home: 0,
      End: here.length - 1,
    }
    const target = moves[event.key]
    if (target !== undefined && here.length > 0) {
      event.preventDefault()
      const next = here[(target + here.length) % here.length]
      if (next) focusTab(next.id)
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(tab.id)
      return
    }
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault()
      handleClose(tab.id)
    }
  }

  const onTabPointerDown = (event: PointerEvent<HTMLDivElement>, tab: SideTab) => {
    if ((event.target as Element).closest('[data-takes-press]')) return
    if (event.button === 1) {
      event.preventDefault()
      handleClose(tab.id)
      return
    }
    if (event.button !== 0 || tabs.length < 2) return
    drag.current?.abort()
    const controller = new AbortController()
    drag.current = controller
    const { signal } = controller
    const startX = event.clientX
    let started = false
    let currentOver: string | null = null

    const onMove = (moveEvent: globalThis.PointerEvent) => {
      if (!started && Math.abs(moveEvent.clientX - startX) < DRAG_THRESHOLD) return
      if (!started) {
        started = true
        draggedRef.current = true
        setDragState({ id: tab.id, overId: null })
      }
      const el = document.elementFromPoint(moveEvent.clientX, moveEvent.clientY)
      const hit = el?.closest<HTMLElement>('[data-side-tab]')?.dataset['sideTab'] ?? null
      const nextOver = hit && hit !== tab.id ? hit : null
      if (nextOver !== currentOver) {
        currentOver = nextOver
        setDragState({ id: tab.id, overId: nextOver })
      }
    }

    const onEnd = (end: globalThis.PointerEvent) => {
      controller.abort()
      if (end.type === 'pointerup' && started && currentOver !== null) {
        const from = tabs.findIndex((one) => one.id === tab.id)
        const to = tabs.findIndex((one) => one.id === currentOver)
        if (from >= 0 && to >= 0 && from !== to) onReorder(from, to)
      }
      setDragState(null)
      if (started) {
        setTimeout(() => { draggedRef.current = false }, 0)
      }
    }

    window.addEventListener('pointermove', onMove, { signal })
    window.addEventListener('pointerup', onEnd, { signal })
    window.addEventListener('pointercancel', onEnd, { signal })
  }

  const addable = sideTabKinds.filter((def) => def.addable && (def.kind !== 'tasks' || supportsTasks))
  const reopenCaps = capsFor('reopen-side-tab')

  return (
    <div className="stabs-bar">
      <div ref={rowRef} className="stabs-strip">
        <div role="tablist" aria-label="Sidebar tabs" className="stabs-list">
          {here.map((tab) => {
            const def = tabKindOf(tab.kind)
            const short = tabShortName(tab)
            const full = tabFullName(tab)
            const isActive = tab.id === active
            const isCarried = dragState?.id === tab.id
            const isOver = dragState?.overId === tab.id
            return (
              <div
                key={tab.id}
                role="tab"
                id={`${panelId}-${tab.id}`}
                aria-selected={isActive}
                aria-controls={isActive ? panelId : undefined}
                aria-keyshortcuts="Delete"
                tabIndex={tab.id === stopId ? 0 : -1}
                title={full}
                className="stabs-tab"
                data-side-tab={tab.id}
                data-carried={isCarried || undefined}
                data-over={isOver || undefined}
                onFocus={() => { setFocusedId(tab.id) }}
                onBlur={() => { setFocusedId(null) }}
                onKeyDown={(event) => { onTabKeyDown(event, tab) }}
                onPointerDown={(event) => { onTabPointerDown(event, tab) }}
                onClick={() => {
                  if (draggedRef.current) return
                  onSelect(tab.id)
                }}
              >
                <Icon name={def.icon} size={14} color={isActive ? 'acc' : 'mut'} />
                <Title lines={1}>{short}</Title>
                <span
                  aria-hidden="true"
                  className="stabs-close"
                  data-takes-press
                  title={`Close tab: ${short}`}
                  onPointerDown={(event) => { event.stopPropagation() }}
                  onClick={(event) => {
                    event.stopPropagation()
                    handleClose(tab.id)
                  }}
                >
                  <Icon name="close" size={11} />
                </span>
              </div>
            )
          })}
        </div>
        {more.length > 0 && (
          <Menu
            label={`${String(more.length)} more tabs`}
            width={240}
            button={
              <Button look="quiet" size="small" label={`${String(more.length)} more tabs`}>
                {`+${String(more.length)}`}
              </Button>
            }
          >
            {more.map((tab) => {
              const def = tabKindOf(tab.kind)
              return (
                <MenuItem
                  key={tab.id}
                  icon={def.icon}
                  onAction={() => { onSelect(tab.id) }}
                >
                  {tabFullName(tab)}
                </MenuItem>
              )
            })}
          </Menu>
        )}
      </div>
      <div className="stabs-actions">
        <Menu
          label="Open a tab"
          width={264}
          button={<IconButton icon="plus" label="Open a tab" size={28} iconSize={14} />}
        >
          <MenuSection label="Open a tab">
            {addable.map((def) => (
              <MenuItem
                key={def.kind}
                icon={def.icon}
                note={def.description}
                onAction={() => {
                  if (def.kind === 'overview') onOpen({ kind: 'overview' })
                  else if (def.kind === 'changes') onOpen({ kind: 'changes' })
                  else if (def.kind === 'tasks') onOpen({ kind: 'tasks' })
                }}
              >
                {def.label}
              </MenuItem>
            ))}
            {availableFiles.length > 0 && (
              <SubMenu label="Attached file" icon="clip" width={250}>
                {availableFiles.map((file) => (
                  <MenuItem
                    key={`${file.issue}-${String(file.fileId)}`}
                    icon="file"
                    note={file.issue}
                    onAction={() => {
                      onOpen({
                        kind: 'file',
                        issue: file.issue,
                        fileId: file.fileId,
                        name: file.name,
                        version: file.version,
                      })
                    }}
                  >
                    {file.name}
                  </MenuItem>
                ))}
              </SubMenu>
            )}
          </MenuSection>
          {lastClosed && (
            <>
              <MenuRule />
              <MenuItem
                icon="undo"
                right={reopenCaps.length > 0 ? <Keys press={reopenCaps} /> : undefined}
                onAction={onReopen}
              >
                {`Reopen ${tabShortName(lastClosed)}`}
              </MenuItem>
            </>
          )}
        </Menu>
        <IconButton icon="close" label="Hide sidebar" size={28} iconSize={14} onPress={onHide} />
      </div>
    </div>
  )
}
