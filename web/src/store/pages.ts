import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react'
import type { OpenPage } from '../screens/docs/made-of.ts'
import type { PageView } from '../wire/PageView.ts'
import { useDrafts, useStore, useUnsaved, useWhichData } from './hooks.tsx'

/** A draft in another window is a separate edit, even when both windows started on the same page. */
export function usePageWriting(page: number, view: PageView | undefined): Omit<OpenPage, 'page' | 'about'> {
  const store = useStore()
  const data = useWhichData()
  const about = `page-${String(page)}`
  const writing = useDrafts(about)
  const key = store.pageDraft
  const { [key]: draft, name, ...drafts } = writing.drafts
  /** The plain field shows this for as long as somebody is in it, whatever comes meanwhile. */
  const [held, hold] = useState<string>()
  /** The page editor shows this, if something waits at the cursor there. What is written next goes on
      from it, and `value` still brings the editor whatever comes. */
  const [base, startFrom] = useState<string>()
  const [saved, showSaved] = useState<{ at: number; text: string }>()
  const pending = useUnsaved().find(({ op, state, needsYou }) => !needsYou && state !== 'said' && typeof op === 'object' && 'write_page' in op && op.write_page.page === page)
  const isSaving = pending !== undefined
  const [refused, refuse] = useState<{ text: string; says: string }>()
  const current = saved && (!view || view.at < saved.at) ? saved.text : view?.text ?? ''
  const value = draft?.text ?? held ?? current
  const save = () => {
    if (data !== store.whichData() || !view) return
    store.savePage(page, (sent, result) => {
      showSaved(result)
      hold((shown) => shown === undefined || !result ? undefined : sent)
      startFrom(undefined)
      refuse(undefined)
    }, (text, says) => { refuse({ text, says }) })
  }
  useLayoutEffect(() => () => {
    if (data === store.whichData()) store.savePage(page)
  }, [store, page, data])
  const later = useEffectEvent(save)
  const changed = draft !== undefined && refused?.text !== draft.text && !isSaving
  useEffect(() => {
    if (!changed) return
    const timer = setTimeout(later, 1000)
    return () => { clearTimeout(timer) }
  }, [changed, draft?.text])
  useEffect(() => {
    if (!changed) return
    const timer = setTimeout(later, 5000)
    return () => { clearTimeout(timer) }
  }, [changed])
  const changedName = name && view && name.from !== view.line.name ? view.line.name : undefined
  const saveName = () => {
    const title = store.drafts(about).drafts.name
    if (!title?.text.trim() || data !== store.whichData()) return
    const rename = { from: changedName ?? title.from, name: title.text.trim() }
    const { answer } = store.send({ owner: { change_page: { page, change: { rename } } } }, () => {
      if (data === store.whichData()) store.putAway(about, 'name', title.text, rename.name)
    })
    // The window shows the refusal and keeps the draft.
    void answer.catch(() => undefined)
  }
  return {
    writing: { ...writing, drafts },
    isSaving,
    name: {
      value: name?.text ?? view?.line.name ?? '',
      onChange: (words) => { writing.write('name', words, view?.line.name) },
      isWritten: !!name, state: changedName === undefined ? writing.states.name : { state: 'refused', says: `This page is now called “${changedName}”. Save your title to replace it.` },
      saveTyped: () => { if (changedName === undefined) saveName() }, saveShown: saveName, reset: () => { writing.throwAway('name') },
    },
    text: {
      value, enter: () => { hold(value) }, startFrom,
      onChange: (words) => { writing.write(key, words, held ?? base ?? current) },
      saveTyped: () => { hold(undefined); save() },
      saveShown: save, reset: () => { writing.throwAway(key); hold(undefined); startFrom(undefined) },
      isWritten: !!draft,
      state: refused && refused.text === draft?.text ? { state: 'refused', says: refused.says }
        : pending?.state === 'only_here' ? { state: 'only_here', says: pending.says } : writing.states[key],
    },
  }
}
