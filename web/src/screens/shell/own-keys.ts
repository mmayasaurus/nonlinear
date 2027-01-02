import { useEffect, useEffectEvent, useLayoutEffect } from 'react'
import { letterOf, tabDigit } from '../../keys.ts'
import { undoNewest } from '../../parts/toast.tsx'
import { current } from '../tabs/history.ts'
import { internalHref, pageAddress } from '../../parts/link.tsx'
import { addressOf } from './screen.ts'
import type { Going, OpenTabs } from './router.tsx'
import { lastChange } from './undoing.tsx'

// What the window does with keys and buttons that the list of shortcuts doesn't have, because
// they are the same in every program on a Mac: Backspace, back and forward, ⌘Z for what a
// message offers, and a link that is pressed with ⌘.

/** Whether somebody writes there. The same as in the script that the app runs in every page,
    `NO_WAY_BACK` in crates/app/src/windows.rs. */
export function writesAt(at: EventTarget | null): boolean {
  if (at instanceof HTMLTextAreaElement) return !at.readOnly && !at.disabled
  if (at instanceof HTMLInputElement) {
    const other = ['button', 'checkbox', 'color', 'file', 'image', 'radio', 'range', 'reset', 'submit']
    return !other.includes(at.type) && !at.readOnly && !at.disabled
  }
  return at instanceof HTMLElement && at.isContentEditable
}

/** A link of the page itself that was pressed, and where it leads. */
function ownLink(at: EventTarget | null): string | undefined {
  if (!(at instanceof Element)) return undefined
  const link = at.closest('a[href]')
  if (link instanceof HTMLAnchorElement) return internalHref(link)
  if (at.closest('button, input, textarea, [contenteditable], [data-action-button]')) return undefined
  const row = at.closest<HTMLElement>('[data-tab-href], [data-issue], [data-project-id]')?.dataset
  if (row?.['tabHref']) return row['tabHref']
  if (row?.['issue']) return addressOf('/issue/:issue', { issue: row['issue'] })
  if (row?.['projectId']) return addressOf('/project/:project', { project: row['projectId'] })
  return undefined
}

interface Does extends Going {
  isSettingUp: boolean
  tabs: OpenTabs | undefined
  newTab: (address?: string) => void
  closeTab: (id: number) => void
}

const covered = () => [...document.querySelectorAll('.veil, .pop:not(.page-format), .page-format-link, .room-names-list, .picture-editor, [role="dialog"], [role="alertdialog"], [role="menu"]')]
  // The drawing tools mark their permanent swatches and font buttons as
  // dialogs too. An open picker has its own, separate dialog.
  .some((one) => !one.closest('main[data-background]') && !one.matches('.excalidraw :is(.color-picker-container, .FontPicker__container)'))

export function useOwnKeys({ to, back, forward, tabs, newTab, closeTab, isSettingUp }: Does) {
  const close = () => {
    if (tabs && !current(tabs.row).pinned) closeTab(tabs.row.active)
  }
  const onTab = useEffectEvent((event: Event) => {
    if (!(event instanceof CustomEvent)) return
    if (event.detail !== 'new-tab' && event.detail !== 'close-tab') return
    if (!covered()) {
      if (event.detail === 'close-tab') {
        // Let the Mac close the last window tab just like the red button.
        if (!tabs || (tabs.row.tabs.length === 1 && !current(tabs.row).pinned)) return
        close()
      } else if (!isSettingUp) newTab()
    }
    event.preventDefault()
  })
  const onTabKey = useEffectEvent((event: KeyboardEvent) => {
    if ((!event.ctrlKey && !event.metaKey) || !tabs || event.defaultPrevented || event.isComposing || event.altKey || isSettingUp || covered()) return
    const { row, act } = tabs
    const app = window.givenWindow !== undefined
    if (event.ctrlKey && !event.metaKey && (app ? event.key === 'Tab' : event.code === 'Backquote')) {
      const index = row.tabs.indexOf(current(row))
      const n = row.tabs.length
      const next = row.tabs[(index + (event.shiftKey ? -1 : 1) + n) % n]
      if (next) act({ select: next.id })
    } else if (app && event.metaKey && !event.ctrlKey) {
      const letter = letterOf(event)
      const digit = tabDigit(event)
      if (event.shiftKey && letter === 'T' && row.closed.length && !document.activeElement?.closest('.stabs-pane')) act('reopen')
      else if (digit) {
        const next = digit === '9' ? row.tabs.at(-1) : row.tabs[Number(digit) - 1]
        if (next) act({ select: next.id })
      } else if (event.shiftKey) return
      else if (letter === 'T') newTab()
      else if (letter === 'W') close()
      else return
    } else return
    event.preventDefault()
    event.stopPropagation()
  })
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return
    const writes = writesAt(event.target)
    // In the Mac's web view Backspace leads to the page before, unless somebody writes. That
    // would take the screen away. This hears the key last, so a list can still use it.
    if (event.key === 'Backspace') {
      if (!writes) event.preventDefault()
      return
    }
    if (!event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
    if (event.key === '[') {
      event.preventDefault()
      back()
    } else if (event.key === ']') {
      event.preventDefault()
      forward()
    } else if (event.key.toLowerCase() === 'z' && !writes && undoNewest(lastChange())) {
      // In a field ⌘Z is the field's own: it takes back what was typed.
      event.preventDefault()
    }
  })
  /** The fourth and fifth button of a mouse. */
  const onButton = useEffectEvent((event: MouseEvent) => {
    if (event.button !== 3 && event.button !== 4) return
    event.preventDefault()
    if (event.button === 3) back()
    else forward()
  })
  const onPress = useEffectEvent((event: MouseEvent) => {
    if (event.defaultPrevented || !(event.button === 1 || (event.metaKey && event.button === 0))) return
    const address = ownLink(event.target)
    if (address === undefined) return
    event.preventDefault()
    // React Aria must hear a prevented link press or it synthesizes a second, plain one.
    if (!(event.target instanceof Element && event.target.closest('a[href]'))) event.stopPropagation()
    newTab(address)
  })
  /** The app leads the window somewhere: its menu "Waiting on you", or a notice of the Mac
      that was pressed. Without this it would load the whole page anew. */
  const onGo = useEffectEvent((event: Event) => {
    const address = pageAddress(event)
    if (!address) return
    event.preventDefault()
    to(address)
  })
  useEffect(() => {
    // Rows start choosing on pointerdown. Leave the selection alone when opening a tab.
    const onStart = (event: PointerEvent) => {
      if (event.metaKey && event.button === 0 && event.target instanceof Element &&
          !event.target.closest('a[href]') && ownLink(event.target)) event.stopPropagation()
    }
    const key = (event: KeyboardEvent) => {
      onKey(event)
    }
    const button = (event: MouseEvent) => {
      onButton(event)
    }
    const press = (event: MouseEvent) => {
      onPress(event)
    }
    const tab = (event: Event) => { onTab(event) }
    const tabKey = (event: KeyboardEvent) => { onTabKey(event) }
    window.addEventListener('nonlinear:tab', tab)
    window.addEventListener('keydown', tabKey, true)
    window.addEventListener('keydown', key)
    window.addEventListener('mouseup', button)
    // Before the link itself hears of it.
    window.addEventListener('pointerdown', onStart, true)
    window.addEventListener('click', press, true)
    window.addEventListener('auxclick', press, true)
    return () => {
      window.removeEventListener('nonlinear:tab', tab)
      window.removeEventListener('keydown', tabKey, true)
      window.removeEventListener('keydown', key)
      window.removeEventListener('mouseup', button)
      window.removeEventListener('pointerdown', onStart, true)
      window.removeEventListener('click', press, true)
      window.removeEventListener('auxclick', press, true)
    }
  }, [])
  // Before `NotSaved`, which stands inside the window and would listen first. It answers only what nobody
  // took, and would say that the window stays, while it goes.
  useLayoutEffect(() => {
    const go = (event: Event) => {
      onGo(event)
    }
    window.addEventListener('nonlinear:go', go)
    return () => {
      window.removeEventListener('nonlinear:go', go)
    }
  }, [])
}
