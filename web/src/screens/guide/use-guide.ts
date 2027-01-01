import { useCallback, useRef, useState } from 'react'
import { articleById, articles } from '../../guide/articles.ts'
import { lineOf } from '../../parts/hanging.ts'
import type { Leads } from '../shell/screen.ts'
import { articleFor } from './search.ts'

export function howItStands(left: number) {
  return left - 384 >= 640 ? 'beside' : 'over'
}

/** What had the focus before ⌘? or the Help menu opened the guide, including the caret in a field. */
export interface FocusBack {
  el: HTMLElement
  dialog: boolean
  line: string | null
  selection?: { value: string; start: number; end: number; direction: 'forward' | 'backward' | 'none' | null }
}

export interface OpenGuide {
  takes?: boolean
  returnTo?: FocusBack | undefined
}

export function captureFocus(dialog: boolean): FocusBack | undefined {
  const el = document.activeElement
  if (!(el instanceof HTMLElement) || el === document.body || el.closest('.guide')) return undefined
  if (!dialog && el.closest('.veil')) return undefined
  const line = lineOf(el)
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    try {
      const { selectionStart: start, selectionEnd: end, selectionDirection: direction, value } = el
      if (start !== null && end !== null) return { el, dialog, line, selection: { value, start, end, direction } }
    } catch {
      // Some input types (such as checkbox or date) have no selection range.
    }
  }
  return { el, dialog, line }
}

export function restoreFocus(saved: FocusBack | undefined, dialog: boolean, fallback: () => HTMLElement | null): HTMLElement | null {
  if (saved && saved.dialog === dialog) {
    const { el, line, selection } = saved
    if (el.isConnected && lineOf(el) === line && !el.closest('[inert]') && !el.matches(':disabled')) {
      el.focus()
      if (document.activeElement === el) {
        if (selection && (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) && el.value === selection.value) {
          try {
            el.setSelectionRange(selection.start, selection.end, selection.direction ?? undefined)
          } catch {
            // Ignore inputs whose type no longer allows a selection range.
          }
        }
        return el
      }
    }
  }
  const next = fallback()
  next?.focus()
  return next
}

export function useGuide(shown: Leads, choices = '', local = true) {
  const dialog = shown.to === 'screen' && shown.screen.over === true
  const from = shown.to === 'screen' ? articleFor(shown.screen.address, shown.at.page, articles, choices, local) : undefined
  const [isOpen, setOpen] = useState(false)
  const [turn, setTurn] = useState(0)
  // Chosen in a small window that is gone afterwards, the guide has to hold the focus itself.
  const [takesFocus, setTakesFocus] = useState(false)
  // Reading in a dialog leaves the article of the screen below it in place.
  const [pageId, setPageId] = useState<string>()
  const [dialogId, setDialogId] = useState<string>()
  if (!dialog && dialogId) setDialogId(undefined)
  const closedByUser = useRef(false)
  const returnTo = useRef<FocusBack>(undefined)
  const id = dialog ? dialogId : pageId
  const open = useCallback((article?: string, options?: OpenGuide) => {
    const own = article && articleById(article)?.id === from?.id ? undefined : article
    if (dialog) setDialogId(own)
    else setPageId(own)
    closedByUser.current = false
    if (!isOpen) returnTo.current = options?.returnTo
    setOpen(true)
    setTurn((count) => count + 1)
    setTakesFocus(options?.takes ?? false)
  }, [dialog, from?.id, isOpen])
  const close = useCallback(() => {
    closedByUser.current = true
    setOpen(false)
    setTakesFocus(false)
    setPageId(undefined)
    setDialogId(undefined)
  }, [])
  const toggle = useCallback(() => {
    if (isOpen) close()
    else open()
  }, [isOpen, close, open])
  const wasClosed = useCallback(() => closedByUser.current, [])
  const restore = useCallback(
    (fallback: () => HTMLElement | null) => restoreFocus(returnTo.current, dialog, fallback),
    [dialog],
  )
  const article = id ? articleById(id) : from
  return {
    isOpen, dialog, article, from, follows: !id, turn, open, close, toggle,
    takesFocus, tookFocus: () => { setTakesFocus(false) }, wasClosed, restore,
  }
}
