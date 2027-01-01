import { useEffect } from 'react'
import { useHold } from './hold.ts'
import { isWrittenIn } from '../hanging.ts'

const show = (at: Element) => !at.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
const targets = '[data-actions], [data-window-tab], [data-project-id], [data-issue]'
function rowOf(at: EventTarget | null) {
  if (!(at instanceof Element) || isWrittenIn(at, '') || at.closest('[contenteditable], .pop, .picture-editor')) return
  const selection = window.getSelection()
  if (selection && !selection.isCollapsed && selection.containsNode(at, true)) return
  return at.closest<HTMLElement>(targets)
}

/** Rows with their own selection or drag rules handle contextmenu themselves. */
export function useActionKeys() {
  useHold(rowOf, (row) => !document.querySelector('.pop, .veil') && show(row))
  useEffect(() => {
    const context = (event: MouseEvent) => {
      if (event.defaultPrevented) return
      const row = rowOf(event.target)
      if (row?.hasAttribute('data-actions')) {
        const button = row.matches('[data-action-button]') ? row : row.querySelector<HTMLElement>('[data-action-button]')
        if (!button || button.closest(targets) !== row) return
        event.preventDefault()
        button.click()
      } else if (!row && event.target instanceof Element && !isWrittenIn(event.target, '') &&
        !event.target.closest('a, [contenteditable], .pop, .veil, img, video, audio, pre, code') && window.getSelection()?.isCollapsed) {
        event.preventDefault()
      }
    }
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.isComposing || document.querySelector('.pop, .veil')) return
      const command = event.metaKey && !event.shiftKey && event.key.toLowerCase() === 'k'
      if (!command && (event.metaKey || !(event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')))) return
      const row = rowOf(event.target)
      if (!row || !(event.target instanceof Element)) return
      if (show(event.target)) {
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('contextmenu', context)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('contextmenu', context)
      window.removeEventListener('keydown', key, true)
    }
  }, [])
}
