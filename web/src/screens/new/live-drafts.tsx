import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { useAllDrafts, useAnswer, useBasics, useStore } from '../../store/hooks.tsx'
import type { Store } from '../../store/store.ts'
import { chatHref } from '../chats/chat.tsx'
import { BY_CHATS, LIST_OP } from '../chats/props.ts'
import { pageHref } from '../find/leads.ts'
import { keyOf } from '../house-rules/who.tsx'
import { copyLater } from '../copying.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useTemplates } from '../templates/live.tsx'
import { useHowFar, useIsStarting } from '../welcome/how-far.ts'
import { DraftsPage, type DraftOnPage } from './drafts-page.tsx'
import { idOfNew } from './kept.ts'
import { isIssue, isLeftOut, isSchedule, keptThings, saidOf, type Said } from './kept-things.ts'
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
  const { answer: roadmap } = useAnswer(things.some(({ about }) => /^initiative-\d+$/.test(about)) ? 'roadmap' : undefined, { parts: ['projects', 'trash'] })
  const { answer: chats } = useAnswer(things.some(({ about }) => /^chat-\d+$/.test(about)) ? LIST_OP : undefined, BY_CHATS)
  const { answer: rules } = useAnswer(things.some(({ about }) => /^rule-\d+$/.test(about)) ? { window: 'house_rules' } : undefined, { parts: ['rules', 'trash'] })
  const hasSchedules = things.some(({ about }) => isSchedule(about))
  const { answer: templates } = useTemplates(hasSchedules || things.some(({ about }) => about.startsWith('template-')) ? null : '')
  const { answer: notes } = useAnswer(things.some(({ about }) => about.startsWith('note-')) ? { notes: 'all' } : undefined, { parts: ['notes', 'names', 'trash'] })
  const names = { initiatives: roadmap?.initiatives, templates, notes }
  const { answer: trash } = useAnswer(hasSchedules || things.some(({ about }) => /^rules-\d+$/.test(about)) ? { window: 'trash' } : undefined, { parts: ['trash'] })
  // The chat list only includes the most recent chats. Check older ones individually.
  const gone = useGone(things.flatMap(({ about }) => {
    if (isIssue(about)) return [about]
    return /^chat-\d+$/.test(about) && chats && !chats.chats.some(({ id }) => about === `chat-${String(id)}`) ? [about] : []
  }))
  const known = { ...basics, ...names }
  const drafts = things.map((thing): DraftOnPage => {
    const { id, about, at } = thing
    const said = saidOf(thing, known, now.begins, welcome)
    const isPage = /^page-\d+$/.test(about)
    const doc = isPage ? about.slice(5) : said.at?.choices?.['doc']
    const page = doc && pages?.find(({ id }) => String(id) === doc)
    const missing = /^initiative-[1-9]\d*$/.test(about) && roadmap && !roadmap.initiatives.some(({ id }) => about === `initiative-${String(id)}`)
    const isRule = /^rule-\d+$/.test(about)
    const rule = isRule ? rules?.rules.find(({ id }) => about === `rule-${String(id)}`) : undefined
    const isAutomationGone = about.startsWith('rules-') && trash?.items.some(({ kind, id }) => kind === 'automation' && id === thing.drafts[0]?.name) === true
    const isGone = missing || isAutomationGone || (isRule && rules && !rule) || said.isGone === true || gone.includes(about) || (isPage && pages !== undefined && !page)
    // A specific rule only shows under a recipient it already has.
    const first = rule?.is_for[0]
    const destination = first && first !== 'everybody' && said.at ? { ...said.at, choices: { for: keyOf(first) } } : said.at
    const isNew = idOfNew(about) !== undefined
    const note = destination?.choices?.['note']
    const to = isStill || isGone ? undefined : page && isBuilt('/docs')
      ? pageHref(page) + (note ? `&note=${encodeURIComponent(note)}` : '')
      : destinationOf(destination, isBuilt)
    return {
      id, title: isPage && page && !note ? `Draft for “${page.name}”` : said.title, words: said.words, savedAt: at,
      refused: now.refused[id],
      isUnclear: id in now.unclear,
      gone: isGone ? (isPage ? 'This page is in Trash or was removed. Your draft is still here.' : isAutomationGone ? 'Your draft is still here. Restore the automation from Trash to keep editing.' : isRule ? 'This rule is in Trash or was removed. Your draft is still here.' : about.startsWith('chat-') ? 'This chat is in Trash or was removed. Your draft is still here.' : isIssue(about) ? `${about} is in Trash or was removed. Your draft is still here.` : 'The original item is gone. Your draft is still here.') : undefined,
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
        const { title, words } = saidOf(thing, { ...(store.basics() ?? basics), ...names }, now.begins, welcome, true)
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
  if (at.screen === '/chats' && at.choices?.['chat']) return chatHref(Number(at.choices['chat']))
  const path = addressOf(at.screen, at.parts)
  const query = at.choices ? new URLSearchParams(at.choices).toString() : ''
  return query === '' ? path : `${path}?${query}`
}

const askFor = (id: string) => id.startsWith('chat-')
  ? { window: { chats: { open: { chat: Number(id.slice(5)), before: null } } } }
  : { view: { id } }

/** Which older issues and chats are gone. */
function useGone(issues: readonly string[]): readonly string[] {
  const store = useStore()
  const unknown = JSON.stringify([...new Set(issues)].filter((id) => store.row(id) === undefined))
  useEffect(() => {
    const ends = (JSON.parse(unknown) as string[]).map((id) => store.watch(askFor(id), id.startsWith('chat-') ? BY_CHATS : { issues: [id] }))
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

const goneOf = (store: Store, ids: readonly string[]) => ids.filter((id) => store.answered(askFor(id)).isGone)
