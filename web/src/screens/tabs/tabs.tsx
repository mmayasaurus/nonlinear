import { useLayoutEffect, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import '../../parts/after-drag.ts'
import { IconButton } from '../../parts/button.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { Title } from '../../parts/title.tsx'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useStore } from '../../store/hooks.tsx'
import { canKeepAddress, normalizeAddress, splitAddress } from '../command/lately.ts'
import { copyLater } from '../copying.ts'
import type { FavoriteAction } from '../shell/around.ts'
import { Broke } from '../shell/broke.tsx'
import type { OpenTabs } from '../shell/router.tsx'
import type { Built } from '../shell/screen.ts'
import { FavoriteMark } from '../yours/favorites-list.tsx'
import type { Favorite } from '../yours/made-of.ts'
import { addressOfTab } from './history.ts'
import './tabs.css'

interface Props {
  tabs: OpenTabs
  names: readonly Favorite[]
  screens: readonly Built[]
  favoriteFor: (href: string) => FavoriteAction
  onNew: () => void
  onClose: (id: number) => void
}

export function WindowTabs({ tabs: { row, act, focusTab }, screens, names, onNew, onClose, favoriteFor }: Props) {
  const store = useStore()
  const { copy } = useBasics()
  const preview = typeof copy === 'object' && 'backup' in copy
  const useWaiting = screens.find((line) => line.address === '/waiting')?.useCount ?? noCount
  const waiting = useWaiting()
  const list = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLElement>(null)
  const dragging = useRef<number | undefined>(undefined)
  const [asked, ask] = useState<number>()
  const [said, say] = useState('')
  const target = row.tabs.find((one) => one.id === asked)
  const href = target && addressOfTab(target)
  const favorite = href && canKeepAddress(href) ? favoriteFor(normalizeAddress(href)) : undefined
  const tabOf = (id: number) => list.current?.querySelector<HTMLElement>(`[data-window-tab="${String(id)}"]`)
  useLayoutEffect(() => {
    const here = tabOf(row.active)
    const strip = list.current
    if (!here || !strip) return
    const edges = () => {
      strip.toggleAttribute('data-left', strip.scrollLeft > 1)
      strip.toggleAttribute('data-right', strip.scrollWidth - strip.clientWidth - strip.scrollLeft > 1)
    }
    const show = () => {
      here.scrollIntoView({ inline: 'nearest', block: 'nearest' })
      edges()
    }
    strip.addEventListener('scroll', edges)
    show()
    const watch = new ResizeObserver(show)
    watch.observe(strip)
    return () => {
      strip.removeEventListener('scroll', edges)
      watch.disconnect()
    }
  }, [row.active, row.tabs])
  useLayoutEffect(() => {
    if (focusTab !== undefined) tabOf(focusTab)?.focus()
  }, [focusTab, row.tabs])
  const move = (id: number, to: number) => {
    const at = row.tabs[to]
    if (!at || at.id === id || at.pinned !== row.tabs.find((one) => one.id === id)?.pinned) return
    act({ move: id, to })
    say(`Moved to tab ${String(to + 1)} of ${String(row.tabs.length)}.`)
    requestAnimationFrame(() => { tabOf(id)?.focus() })
  }
  const menu = (id: number, at: HTMLElement) => {
    anchor.current = at
    ask(id)
  }
  return (
    <nav aria-label="Tabs" className="window-tabs">
      <div role="tablist" aria-label="Window tabs" ref={list}>
        {row.tabs.map((tab, index) => {
          const { id, pinned } = tab
          const page = names[index]
          if (!page) return null
          const { path } = splitAddress(page.href)
          const issue = page.kind === 'issue' && path.split('/')[2]
          const flags = issue ? store.row(issue)?.flags : undefined
          const waits = flags?.includes('waiting_on_you') || flags?.includes('needs_your_check')
          const selected = row.active === id
          const count = selected && path !== '/waiting' && screens.find((line) => line.address === path)?.useCount
          const select = () => { act({ select: id }) }
          return (
            <div key={id} role="tab" aria-selected={selected} aria-controls="content" tabIndex={selected ? 0 : -1}
              className="window-tab" data-window-tab={id} data-kept={pinned || undefined} title={page.name}
              aria-keyshortcuts={pinned ? 'Shift+F10 Alt+ArrowLeft Alt+ArrowRight' : 'Shift+F10 Delete Alt+ArrowLeft Alt+ArrowRight'}
              onClick={(event) => {
                const part = event.target instanceof Element && event.target.closest('[data-takes-press]')
                if (!part) select()
                else if (part.classList.contains('tab-close')) onClose(id)
                else menu(id, event.currentTarget)
              }}
              onContextMenu={(event) => { event.preventDefault(); menu(id, event.currentTarget) }}
              onKeyDown={(event) => {
                const by = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
                const n = row.tabs.length
                if (event.shiftKey && event.key === 'F10') menu(id, event.currentTarget)
                else if (event.key === 'Enter' || event.key === ' ') select()
                else if (!pinned && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey &&
                  (event.key === 'Delete' || event.key === 'Backspace')) onClose(id)
                else if (by && event.altKey) move(id, index + by)
                else if (by || event.key === 'Home' || event.key === 'End') {
                  const at = row.tabs[by ? (index + by + n) % n : event.key === 'Home' ? 0 : n - 1]
                  if (at) tabOf(at.id)?.focus()
                } else return
                event.preventDefault()
                event.stopPropagation()
              }}
              draggable onDragStart={(event) => {
                dragging.current = id
                event.dataTransfer.setData('application/x-nonlinear-tab', String(id))
                event.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(event) => { if (dragging.current !== undefined) event.preventDefault() }}
              onDrop={(event) => {
                if (dragging.current === undefined) return
                event.preventDefault()
                const from = dragging.current
                dragging.current = undefined
                move(from, index)
              }}
              onDragEnd={() => { dragging.current = undefined }}>
              <FavoriteMark favorite={page} />
              {pinned ? <span className="unseen">{page.name}, kept at the left</span> : <Title lines={1}>{page.name}</Title>}
              {waits && <Icon name="waiting" size={14} color="ask" label="Waiting on you" />}
              {path === '/waiting' && <NumberWaiting count={waiting} />}
              {count && <Broke key={path} as="piece" name={`The number beside “${page.name}”`}><Waiting useCount={count} /></Broke>}
              {!pinned && <>
                <span data-takes-press aria-hidden="true" className="tab-more" title="Tab actions"><Icon name="more" size={15} /></span>
                <span data-takes-press aria-hidden="true" className="tab-close" title="Close"><Icon name="close" size={13} /></span>
              </>}
            </div>
          )
        })}
      </div>
      <IconButton label="New tab" icon="plus" size={28} onPress={() => { onNew() }} />
      <span className="unseen" role="status">{said}</span>
      {target && href && (
        <Menu anchor={anchor} isOpen label="Tab actions" width={315} returnTo={() => tabOf(target.id) ?? list.current?.querySelector<HTMLElement>('[aria-selected="true"]')}
          onOpenChange={(open) => { if (!open) ask(undefined) }}>
          <MenuItem icon="plus" onAction={() => { act({ open: href }) }}>Open in new tab</MenuItem>
          {favorite && !preview && <MenuItem icon="pin" off={favorite.off} onAction={favorite.toggle}>{favorite.isOn ? 'Remove from sidebar' : 'Pin to sidebar'}</MenuItem>}
          <MenuItem icon="link" onAction={() => { copyLater('the link', Promise.resolve(href)) }}>Copy link</MenuItem>
          <MenuRule />
          <MenuItem icon="sidepanel" onAction={() => { act({ pin: target.id }) }}>{target.pinned ? 'Stop keeping at the left' : 'Keep at the left'}</MenuItem>
          <MenuItem icon="window" off={typeof copy === 'object' ? 'This copy has one window' : undefined} onAction={() => {
            store.call({ window: { new_window: { address: href } } }).catch((why: unknown) => {
              toast({ text: 'No new window was opened.', note: why instanceof Error ? why.message : String(why), wrong: true })
            })
          }}>Open in a window of its own</MenuItem>
          <MenuRule />
          <MenuItem icon="close" right={!target.pinned && <Keys press={['⌘', 'W']} silent />} onAction={() => { onClose(target.id) }}>Close</MenuItem>
          <MenuItem icon="list" off={row.tabs.some((one) => one !== target && !one.pinned) ? undefined : 'No other tabs to close'}
            onAction={() => { act({ others: target.id }) }}>Close the others</MenuItem>
          <MenuRule />
          <MenuItem icon="undo" right={<Keys press={['⇧', '⌘', 'T']} silent />} off={row.closed.length ? undefined : 'No closed tabs'}
            onAction={() => { act('reopen') }}>Bring back the last one</MenuItem>
        </Menu>
      )}
    </nav>
  )
}

const noCount = () => undefined

function Waiting({ useCount }: { useCount: () => number | undefined }) {
  return <NumberWaiting count={useCount()} />
}

function NumberWaiting({ count }: { count: number | undefined }) {
  return count ? <span className="tab-waiting">{count}<span className="unseen"> waiting</span></span> : null
}
