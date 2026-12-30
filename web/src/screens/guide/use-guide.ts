import { useCallback, useState } from 'react'
import { articleById, articles } from '../../guide/articles.ts'
import type { Leads } from '../shell/screen.ts'
import { articleFor } from './search.ts'

export function howItStands(left: number) {
  return left - 384 >= 640 ? 'beside' : 'over'
}

export function useGuide(shown: Leads) {
  const dialog = shown.to === 'screen' && shown.screen.over === true
  const from = shown.to === 'screen' ? articleFor(shown.screen.address, shown.at.page, articles) : undefined
  const [isOpen, setOpen] = useState(false)
  // Reading in a dialog leaves the article of the screen below it in place.
  const [pageId, setPageId] = useState<string>()
  const [dialogId, setDialogId] = useState<string>()
  if (!dialog && dialogId) setDialogId(undefined)
  const id = dialog ? dialogId : pageId
  const open = useCallback((article?: string) => {
    if (dialog) setDialogId(article)
    else setPageId(article)
    setOpen(true)
  }, [dialog])
  const close = useCallback(() => {
    setOpen(false)
    setPageId(undefined)
    setDialogId(undefined)
  }, [])
  const toggle = useCallback(() => {
    if (isOpen) close()
    else open()
  }, [isOpen, close, open])
  const article = id ? articleById(id) : from
  return { isOpen, dialog, article, from, follows: !id, open, close, toggle, back: () => { open() } }
}
