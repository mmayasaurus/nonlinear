import { useEffect, useEffectEvent, useRef, useState } from 'react'
import type { OpenPage } from '../screens/docs/made-of.ts'
import type { PageView } from '../wire/PageView.ts'
import { useDrafts, useStore, useWhichData } from './hooks.tsx'

/** A draft in another window is a separate edit, even when both windows started on the same page. */
export function usePageWriting(page: number, view: PageView | undefined): Omit<OpenPage, 'page' | 'about'> {
  const store = useStore()
  const data = useWhichData()
  const about = `page-${String(page)}`
  const writing = useDrafts(about)
  const [key] = useState(() => `text-${crypto.randomUUID()}`)
  const { [key]: draft, name, ...drafts } = writing.drafts
  const [held, hold] = useState<string>()
  const [saved, showSaved] = useState<{ at: number; text: string }>()
  const [isSaving, saving] = useState(false)
  const [refused, refuse] = useState<string>()
  const sending = useRef(false)
  const current = saved && (!view || view.at < saved.at) ? saved.text : view?.text ?? ''
  const value = draft?.text ?? held ?? current
  const save = () => {
    if (sending.current || data !== store.whichData()) return
    const words = store.drafts(about).drafts[key]
    if (!words || !view) return
    sending.current = true
    saving(true)
    const sent = words.text
    const op = { write_page: { page, text: sent, start: words.from, from: null, section: null, append: false, take_out: false, beside: false, cuts: false } }
    const { answer } = store.send(op, (result) => {
      if (data !== store.whichData()) return
      if (result === undefined) {
        // The server confirmed the write but its saved reply expired. The store reloads the page.
        store.putAway(about, key, sent, sent)
        hold(undefined)
        refuse(undefined)
      } else if (typeof result === 'object' && 'done' in result) {
        const { at, text } = result.done
        showSaved({ at, text: text ?? sent })
        // While typing, even a joined answer waits. Later letters were typed over what we sent.
        hold((shown) => shown === undefined ? undefined : sent)
        store.putAway(about, key, sent, sent)
        refuse(undefined)
      } else refuse(sent)
    })
    void answer.catch(() => { refuse(sent) }).finally(() => {
      sending.current = false
      saving(false)
    })
  }
  const later = useEffectEvent(save)
  const changed = draft !== undefined && refused !== draft.text && !isSaving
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
  const saveName = () => {
    const title = store.drafts(about).drafts.name
    if (!title?.text.trim() || data !== store.whichData()) return
    const rename = { from: title.from, name: title.text.trim() }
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
      isWritten: !!name, state: writing.states.name,
      saveTyped: saveName, saveShown: saveName, reset: () => { writing.throwAway('name') },
    },
    text: {
      value, enter: () => { hold(value) },
      onChange: (words) => { writing.write(key, words, held ?? current) },
      saveTyped: () => { hold(undefined); save() },
      saveShown: save, reset: () => { writing.throwAway(key); hold(undefined) },
      isWritten: !!draft, state: writing.states[key],
    },
  }
}
