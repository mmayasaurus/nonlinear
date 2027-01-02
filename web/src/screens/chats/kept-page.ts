import { useMemo, useSyncExternalStore } from 'react'
import { useStore, useUnsaved } from '../../store/hooks.tsx'
import { prefOf } from '../../store/ops.ts'
import { useKeptPage, type KeptPage } from './keeping.ts'

const PAGE_PREF = 'chats.page'
// Keep the unreadable layout for recovery if a later version can read it.
const BROKEN_PREF = 'chats.page.broken'

export function useKeptChatsPage(off: string | undefined): KeptPage {
  const store = useStore()
  const page = useSyncExternalStore(store.subscribe, () => store.pref(PAGE_PREF))
  const unsaved = useUnsaved()
  const isWaiting = unsaved.some(({ op, needsYou }) => !needsYou && prefOf(op)?.key === PAGE_PREF)
  return useMemo<KeptPage>(
    () => ({
      page,
      isWaiting,
      onKeep: (next) => {
        if (off === undefined) store.setPref(PAGE_PREF, next)
      },
      onSetAside: (broken) => {
        if (off === undefined) store.setPref(BROKEN_PREF, broken)
      },
    }),
    [page, isWaiting, off, store],
  )
}

/** How the chats stand, for a screen that only brings one of them up. Nothing else may write it: a layout
    that can't be read would be gone without its copy, and another window would take the change for its own.
    While Nonlinear doesn't answer, the store keeps the change and sends it later. */
export const useChatsPage = () => useKeptPage(useKeptChatsPage(undefined))
