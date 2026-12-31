import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { useAllDrafts, useAnswer, useBasics, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import { pageHref } from '../find/leads.ts'
import { copyLater } from '../copying.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useHowFar, useIsStarting } from '../welcome/how-far.ts'
import { DraftsPage, type DraftOnPage } from './drafts-page.tsx'
import { idOfNew } from './kept.ts'
import { isIssue, isLeftOut, keptThings, saidOf, type Said } from './kept-things.ts'
import { throwing, useNewIssues } from './live.tsx'

/** All drafts as a page: what each belongs to, and the way there. */
export function LiveDrafts() {
  const basics = useBasics()
  const all = useAllDrafts()
  const { answer: pages } = useAnswer({ pages: { project: null, words: '' } }, { parts: ['pages'] })
  const its = useNewIssues()
  const now = useSyncExternalStore(its.subscribe, its.now)
  const go = useGo()
  const isBuilt = useIsBuilt()
  const store = useStore()
  const isStarting = useIsStarting()
  const howFar = useHowFar()
  const welcome = isStarting ? howFar : 'over'
  // In a backup copy that is only looked into, no screen lets anybody go on writing.
  const isStill = typeof basics.copy === 'object' && 'backup' in basics.copy

  const things = keptThings(all).filter((thing) => !isLeftOut(thing, now.creating, now.unsure))
  const gone = useGone(things.flatMap(({ about }) => (isIssue(about) ? [about] : [])))
  const drafts = things.map((thing): DraftOnPage => {
    const { id, about, at } = thing
    const said = saidOf(thing, basics, now.begins, welcome)
    const isPage = /^page-\d+$/.test(about)
    const page = isPage ? pages?.find(({ id }) => about === `page-${String(id)}`) : undefined
    const isGone = said.isGone === true || gone.includes(about) || (isPage && pages !== undefined && !page)
    const isNew = idOfNew(about) !== undefined
    const to = isStill || isGone ? undefined : page && isBuilt('/docs') ? pageHref(page) : destinationOf(said.at, isBuilt)
    return {
      id, title: page ? `Draft for “${page.name}”` : said.title, words: said.words, savedAt: at,
      refused: now.refused[id],
      isUnclear: id in now.unclear,
      gone: isGone ? (isPage ? 'This page is in Trash or was removed. Your draft is still here.' : isIssue(about) ? `${about} is in Trash or was removed. Your draft is still here.` : 'The original item is gone. Your draft is still here.') : undefined,
      onOpen: to === undefined ? undefined : () => {
        if (isNew) its.openDraft(id)
        go.to(to)
      },
    }
  })
  return (
    <DraftsPage
      drafts={drafts}
      onCopy={(id) => {
        const thing = things.find((one) => one.id === id)
        if (!thing) return
        const { title, words } = saidOf(thing, store.basics() ?? basics, now.begins, welcome)
        copyLater(title, Promise.resolve(words))
      }}
      {...throwing(its, all)}
    />
  )
}

function destinationOf(at: Said['at'], isBuilt: (address: string, page?: string) => boolean): string | undefined {
  if (!at) return undefined
  const page = typeof at.parts?.['page'] === 'string' ? at.parts['page'] : undefined
  if (!isBuilt(at.screen, page)) return undefined
  const path = addressOf(at.screen, at.parts)
  const query = at.choices ? new URLSearchParams(at.choices).toString() : ''
  return query === '' ? path : `${path}?${query}`
}

/** Which of these issues are gone. The window has the open ones by itself, and asks about the
    others. */
function useGone(issues: readonly string[]): readonly string[] {
  const store = useStore()
  const unknown = JSON.stringify([...new Set(issues)].filter((id) => store.row(id) === undefined))
  useEffect(() => {
    const ends = (JSON.parse(unknown) as string[]).map((id) => store.watch({ view: { id } }, { issues: [id] }))
    return () => {
      for (const end of ends) end()
    }
  }, [store, unknown])
  const last = useRef<readonly string[]>([])
  return useSyncExternalStore(store.subscribe, useCallback(() => {
    const now = goneOf(store, JSON.parse(unknown) as string[])
    if (now.join() !== last.current.join()) last.current = now
    return last.current
  }, [store, unknown]))
}

const goneOf = (store: Store, ids: readonly string[]) => ids.filter((id) => store.answered({ view: { id } }).isGone)
