import { useCallback, useState } from 'react'
import { articleById, articles } from '../../guide/articles.ts'
import type { Leads } from '../shell/screen.ts'
import { articleFor } from './search.ts'

export function howItStands(left: number) {
  return left - 384 >= 640 ? 'beside' : 'over'
}

/** How far apart the page and the Mac’s Help menu can hear the same press of ⌘?. */
export const SAME_PRESS = 300

/** One press of ⌘? can reach the page both as a key and through the Mac’s Help menu.
    When the other one arrives right behind it, it is the same press and does nothing. */
export function guidePress(within = SAME_PRESS) {
  let last: { from: 'key' | 'menu'; at: number } | undefined
  return (from: 'key' | 'menu', now: number) => {
    if (last && last.from !== from && now - last.at <= within) {
      last = undefined
      return false
    }
    last = { from, at: now }
    return true
  }
}

export function useGuide(shown: Leads) {
  const dialog = shown.to === 'screen' && shown.screen.over === true
  const from = shown.to === 'screen' ? articleFor(shown.screen.address, shown.at.page, articles) : undefined
  const [isOpen, setOpen] = useState(false)
  const [turn, setTurn] = useState(0)
  // Chosen in a small window that is gone afterwards, the guide has to hold the focus itself.
  const [takesFocus, setTakesFocus] = useState(false)
  // Reading in a dialog leaves the article of the screen below it in place.
  const [pageId, setPageId] = useState<string>()
  const [dialogId, setDialogId] = useState<string>()
  if (!dialog && dialogId) setDialogId(undefined)
  const id = dialog ? dialogId : pageId
  const open = useCallback((article?: string, takes = false) => {
    if (dialog) setDialogId(article)
    else setPageId(article)
    setOpen(true)
    setTurn((count) => count + 1)
    setTakesFocus(takes)
  }, [dialog])
  const close = useCallback(() => {
    setOpen(false)
    setTakesFocus(false)
    setPageId(undefined)
    setDialogId(undefined)
  }, [])
  const toggle = useCallback(() => {
    if (isOpen) close()
    else open()
  }, [isOpen, close, open])
  const article = id ? articleById(id) : from
  return {
    isOpen, dialog, article, from, follows: !id, turn, open, close, toggle, back: () => { open() },
    takesFocus, tookFocus: () => { setTakesFocus(false) },
  }
}
