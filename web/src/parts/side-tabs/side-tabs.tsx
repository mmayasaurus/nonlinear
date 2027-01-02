import { usePaneActive } from '../panes/active.ts'
import { useEffect, useEffectEvent, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { isKeyFor } from '../../keys.ts'
import { useMedia } from '../../screens/appearance/wear.ts'
import { Button } from '../button.tsx'
import { isComposing } from '../composing.ts'
import { useGoesAway, type ReturnTo } from '../hanging.ts'
import { SideEdge } from './edge.tsx'
import type { SideTab, SideTabInput } from './kinds.ts'
import { SIDEBAR_MIN_WIDTH, type SidebarController } from './state.ts'
import { SideTabsBar, type AvailableFile } from './tabs.tsx'
import './side-tabs.css'

/** Parses a Nonlinear issue or attached-file link URL for ⌥-click opening into a sidebar tab. */
export function parseOptionLink(href: string, linkText: string): SideTabInput | null {
  try {
    const url = new URL(href, window.location.origin)
    if (url.origin !== window.location.origin) return null
    const fileMatch = /^\/issue\/([^/]+)\/file\/([1-9]\d*)$/.exec(url.pathname)
    if (fileMatch?.[1] !== undefined && fileMatch[2] !== undefined) {
      const issue = decodeURIComponent(fileMatch[1])
      const fileId = Number(fileMatch[2])
      const verParam = url.searchParams.get('version')
      const version = verParam && /^[1-9]\d*$/.test(verParam) ? Number(verParam) : undefined
      const name = linkText.trim().split('\n')[0]?.trim() || `File ${String(fileId)}`
      return { kind: 'file', issue, fileId, name, version }
    }
    const issueMatch = /^\/issue\/([^/]+)$/.exec(url.pathname)
    if (issueMatch?.[1] !== undefined) {
      const issue = decodeURIComponent(issueMatch[1])
      return { kind: 'changes', issue, pinned: true }
    }
  } catch {
    return null
  }
  return null
}

export interface SideLayoutProps {
  controller: SidebarController
  /** Default sidebar width used when resetting via Enter or double-click on the divider. */
  defaultWidth?: number | undefined
  /** Whether this layout owns the global shortcut `⌥⌘B` when focus isn't inside another one. */
  isActiveSurface?: boolean | undefined
  /** Whether background tasks can be opened in the "+" menu. */
  supportsTasks: boolean
  /** Attached files offered in the "+" menu. */
  availableFiles?: readonly AvailableFile[] | undefined
  /** Renders the currently active tab's body. Inactive tabs are never rendered so they make no requests. */
  renderTab: (tab: SideTab) => ReactNode
  /** Additional class name on the outer split wrapper. */
  className?: string | undefined
  /** The talk column on the left. Always stays mounted so scroll, selection, focus, and drafts never reset. */
  children: ReactNode
}

/** Shared split layout with a talk on the left, movable resize divider, and tabbed sidebar on the right.
    On small windows (960×640), opening the sidebar replaces the talk visually with a "Back to chat"
    bar at the top while keeping the talk mounted so typed text and scroll stay intact. */
export function SideLayout({
  controller,
  defaultWidth,
  isActiveSurface = true,
  supportsTasks,
  availableFiles,
  renderTab,
  className,
  children,
}: SideLayoutProps) {
  const { state, closedStack, open, close, reopen, select, reorder, toggle, setWidth } = controller
  const panelId = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const isSmallWindow = useMedia('(max-width: 1000px), (max-height: 680px)')
  const isStacked = isSmallWindow || (containerWidth > 0 && containerWidth < 600)

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const measure = () => { setContainerWidth(el.clientWidth) }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => { observer.disconnect() }
  }, [])

  const paneActive = usePaneActive()
  const onShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!paneActive || event.defaultPrevented || isComposing(event)) return
    if (document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], .pop, .veil')) return
    const root = rootRef.current
    const target = event.target instanceof Node ? event.target : null
    const targetInSelf = root && target ? root.contains(target) : false
    const targetInOther = target instanceof Element ? target.closest('.stabs-layout') !== null && !targetInSelf : false
    if (targetInOther) return
    if (!targetInSelf && !isActiveSurface) return

    if (isKeyFor('sidebar', event)) {
      event.preventDefault()
      event.stopPropagation()
      toggle()
    } else if (isKeyFor('reopen-side-tab', event) && target instanceof Element && target.closest('.stabs-pane') && closedStack.length > 0) {
      event.preventDefault()
      event.stopPropagation()
      reopen()
    }
  })

  useEffect(() => {
    const handler = (event: KeyboardEvent) => { onShortcut(event) }
    window.addEventListener('keydown', handler, true)
    return () => { window.removeEventListener('keydown', handler, true) }
  }, [])

  const onTalkClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (!event.altKey || event.metaKey || event.ctrlKey || event.button !== 0) return
    const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null
    if (!anchor) return
    const tab = parseOptionLink(anchor.href, anchor.textContent)
    if (!tab) return
    event.preventDefault()
    event.stopPropagation()
    open(tab)
  }

  const activeTab = state.open
    ? (state.tabs.find((tab) => tab.id === state.active) ?? state.tabs[0])
    : undefined

  // Never squeeze the talk column below 280px when both columns sit side by side.
  const maxHere = containerWidth > 0 ? Math.max(SIDEBAR_MIN_WIDTH, containerWidth - 280) : state.width
  const renderedWidth = Math.min(state.width, maxHere)

  return (
    <div
      ref={rootRef}
      className={className ? `stabs-layout ${className}` : 'stabs-layout'}
      data-open={(state.open && activeTab !== undefined) || undefined}
      data-stacked={isStacked || undefined}
    >
      <div
        className="stabs-talk"
        data-hidden={(isStacked && state.open && activeTab !== undefined) || undefined}
        onClickCapture={onTalkClickCapture}
      >
        {children}
      </div>

      {state.open && activeTab && (
        <>
          {!isStacked && (
            <SideEdge
              width={renderedWidth}
              controls={panelId}
              defaultWidth={defaultWidth}
              onWidth={setWidth}
            />
          )}
          <Pane width={isStacked ? undefined : renderedWidth} returnTo={() =>
            rootRef.current?.querySelector<HTMLElement>('.stabs-talk textarea:not([disabled])')
              ?? rootRef.current?.querySelector<HTMLElement>('.stabs-talk .stabs-toggle')
          }>
            {isStacked && (
              <div className="stabs-back">
                <Button look="plain" size="snug" onPress={() => { toggle(false) }}>
                  <span className="stasks-back-arrow"><Icon name="chevron" size={14} /></span>
                  Back to chat
                </Button>
              </div>
            )}
            <SideTabsBar
              tabs={state.tabs}
              active={activeTab.id}
              panelId={panelId}
              supportsTasks={supportsTasks}
              lastClosed={closedStack.at(-1)}
              availableFiles={availableFiles}
              onSelect={select}
              onClose={close}
              onOpen={open}
              onReopen={reopen}
              onReorder={reorder}
              onHide={() => { toggle(false) }}
            />
            <div
              id={panelId}
              role="tabpanel"
              aria-labelledby={`${panelId}-${activeTab.id}`}
              className="stabs-body"
            >
              {renderTab(activeTab)}
            </div>
          </Pane>
        </>
      )}
    </div>
  )
}

function Pane({ width, returnTo, children }: { width: number | undefined; returnTo: ReturnTo; children: ReactNode }) {
  const pane = useGoesAway<HTMLDivElement>(returnTo)
  return <div ref={pane} className="stabs-pane" style={{ width }}>{children}</div>
}
