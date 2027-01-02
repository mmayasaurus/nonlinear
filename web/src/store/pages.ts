import { useEffect, useEffectEvent, useLayoutEffect, useState } from 'react'
import type { OpenPage, PageSuggesting } from '../screens/docs/made-of.ts'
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
  const pending = useUnsaved().find(({ op, state, needsYou }) => !needsYou && state !== 'said' && typeof op === 'object' && 'write_page' in op && op.write_page.page === page && op.write_page.suggest !== true)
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

/** The name of a draft with the page as somebody suggests it. Why stands under `why-` and that name. */
export const isSuggestion = (name: string) => name.startsWith('suggest-')
export const isSuggestedWhy = (name: string) => name.startsWith('why-suggest-')

/** What somebody suggests for a page, in the same editor as the page and with a draft of its own. It
    never goes into the page, and no clock sends it: only "Suggest" does. */
export function usePageSuggesting(page: number, view: PageView | undefined): PageSuggesting {
  const store = useStore()
  const about = `page-${String(page)}`
  const { drafts, states, write } = useDrafts(about)
  const [isOn, setOn] = useState(false)
  /** Another one can be gone on with: from another window, or from before a restart. */
  const [key, setKey] = useState(store.pageSuggestion)
  /** The page editor shows this, if something waits at the cursor there. */
  const [base, startFrom] = useState<string>()
  const draft = drafts[key]
  const current = view?.text ?? ''
  const isWritten = draft !== undefined && draft.text !== draft.from
  return {
    isOn,
    onMode: (on) => {
      // Typed and taken back again: nothing of it is anybody's, and it would show the page as it was then.
      if (draft && !isWritten) store.write(about, key, null)
      setOn(on)
    },
    unsent: Object.entries(drafts).flatMap(([name, { from, text }]) => (isSuggestion(name) && text !== from && !(isOn && name === key) ? [name] : [])),
    onContinue: (name) => {
      setKey(name)
      setOn(true)
    },
    name: key,
    text: {
      value: draft?.text ?? current, startFrom, isWritten, state: states[key],
      enter: () => { /* The draft is what shows, whatever comes meanwhile. */ },
      onChange: (words) => { write(key, words, base ?? current) },
      saveTyped: () => { /* Only "Suggest" sends it. */ },
      saveShown: () => { /* The same. */ },
      reset: () => {
        store.write(about, key, null)
        // Or the reason would stand in the next suggestion on this page.
        store.write(about, `why-${key}`, null)
        startFrom(undefined)
      },
    },
    from: draft?.from ?? current,
    why: drafts[`why-${key}`]?.text ?? '',
    onWhy: (words) => { write(`why-${key}`, words) },
    onSuggest: async ({ from, text: sent }) => {
      const why = drafts[`why-${key}`]?.text ?? ''
      const op = { write_page: {
        page, text: sent, start: from, from: null, section: null, append: false, take_out: false, beside: false, cuts: false, suggest: true, why: why.trim(),
      } } as const
      // Also after a no, and "Save it again" long after. Then nobody waits here for the answer any more.
      const { answer } = store.send(op, (said) => {
        // Nothing was recorded, so this draft is the only place where the words are.
        if (typeof said !== 'object' || !('suggested' in said) || said.suggested.ids.length === 0) return
        // Whoever wrote on meanwhile goes on from what was sent.
        store.putAway(about, key, sent)
        store.putAway(about, `why-${key}`, why)
      })
      const wrote = await answer
      if (typeof wrote !== 'object' || !('suggested' in wrote)) throw new Error('Nonlinear couldn’t confirm your suggestion. Your draft is still here. Check the page before trying again.')
      if (wrote.suggested.ids.length > 0) startFrom(undefined)
      return wrote.suggested.ids.length
    },
  }
}
