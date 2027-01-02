import { internalHref } from '../link.tsx'
import { useEffect } from 'react'
import { useHold } from './hold.ts'
import { hasChosenText } from '../chosen-text.ts'
import { isWrittenIn } from '../hanging.ts'

const show = (at: Element) => !at.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))
const targets = '[data-actions], [data-window-tab], [data-project-id], [data-issue]'
function rowOf(at: EventTarget | null) {
  if (!(at instanceof Element) || isWrittenIn(at, '') || at.closest('[contenteditable], .pop, .veil, .picture-editor')) return
  const row = at.closest<HTMLElement>(targets)
  if (hasChosenText(at)) return
  if (!row || row.matches('header, .page-head, [role=banner], .docs-page')) {
    const link = at.closest('a[href]')
    if (link instanceof HTMLAnchorElement && internalHref(link)) return link
  }
  if (row?.matches('header, .page-head, [role=banner], .docs-page') && at.closest('a[href], button') && !at.closest('[data-action-button]')) return
  return row
}

/** Autocomplete keeps focus in the field while the arrows choose a result. */
export function activeRow(at: Element | null) {
  if (at?.closest('main[data-background]')) return null
  if (at instanceof HTMLInputElement && at.selectionStart === at.selectionEnd) {
    const id = at.getAttribute('aria-activedescendant')
    if (!id) return at
    const root = at.closest('main') ?? document
    const option = root.querySelector('#' + CSS.escape(id))
    if (option?.closest('main[data-background]')) return at
    if (option?.hasAttribute('data-actions')) return option
  }
  return at
}

function ownButton(row: HTMLElement) {
  return [...row.querySelectorAll<HTMLElement>('[data-action-button]')].find((one) => one.closest(targets) === row) ?? null
}

export function focusedOffer() {
  const row = rowOf(activeRow(document.activeElement))
  if (row?.matches('[data-offer]')) return row
  const offer = row?.querySelector('[data-offer]')
  return offer && offer.closest(targets) === row ? offer : undefined
}

export function lineOf(row: HTMLElement) {
  if (row.matches('.crew-row')) return row.querySelector<HTMLElement>('.crew-line')
  if (row.matches('[role=row], [role=option], [role=tab], [tabindex="0"], a, button')) return row
  if (row.matches('header, .page-head, .issue-column')) return ownButton(row)
  return row.querySelector<HTMLElement>('[data-new-day], a[href], button:not([data-action-button]), [role=row]') ?? row.querySelector<HTMLElement>('[data-action-button]')
}

/** Rows with their own selection or drag rules handle contextmenu themselves. */
export function useActionKeys(openLink: (at: HTMLAnchorElement, href: string) => void) {
  useHold(rowOf, (row) => !document.querySelector('.pop, .veil') && show(row))
  useEffect(() => {
    const context = (event: MouseEvent) => {
      if (event.defaultPrevented) return
      const row = rowOf(event.target)
      if (row instanceof HTMLAnchorElement && !row.hasAttribute('data-actions')) {
        const href = internalHref(row)
        if (!href) return
        event.preventDefault()
        openLink(row, href)
      } else if (row?.hasAttribute('data-actions')) {
        const button = row.matches('[data-action-button]') ? row : ownButton(row)
        if (!button || button.closest(targets) !== row) return
        event.preventDefault()
        if (!button.closest('[data-offer]')) button.focus({ preventScroll: true })
        button.click()
      } else if (!row && event.target instanceof Element && !isWrittenIn(event.target, '') &&
        !event.target.closest('a, button, [contenteditable], .pop, .veil, img, video, audio, pre, code') && window.getSelection()?.isCollapsed) {
        event.preventDefault()
      }
    }
    const key = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.altKey || event.ctrlKey || event.isComposing || document.querySelector('.pop, .veil')) return
      if (!(event.target instanceof Element) || event.target.closest('main[data-background]')) return
      const at = event.key === 'ArrowRight' ? event.target : activeRow(event.target)
      const row = rowOf(at)
      if (!row || !at) return
      if (event.key === 'ArrowRight' && !event.shiftKey) {
        // Grids already take the arrow through a line's controls, starting at its move handle.
        if (row.closest('[role=grid], [role=treegrid], [role=tablist], .calendar-day, .issue-column, header')) return
        if (event.target.closest('[role=grid], .docs-page')) return
        const dots = row.querySelector<HTMLElement>('[data-action-button], .project-actions button, .issue-more button')
        if (!dots || dots === event.target || dots.closest(targets) !== row) return
        if (dots instanceof HTMLButtonElement) dots.focus()
        else dots.click()
      } else {
        if (row.matches('[data-project-id], [data-issue]')) return
        if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
        if (!show(at)) return
      }
      event.preventDefault()
      event.stopPropagation()
    }
    window.addEventListener('contextmenu', context)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('contextmenu', context)
      window.removeEventListener('keydown', key, true)
    }
  }, [openLink])
}
