import { toast } from '../../parts/toast.tsx'
import type { Store } from '../../store/store.ts'
import type { WindowTabs } from '../../wire/WindowTabs.ts'
import { canKeepAddress, normalizeAddress } from '../command/lately.ts'
import { saved, type Revision, type Row } from './history.ts'

/** Write one whole row at a time. While the disk is busy only the newest one matters.
    Quit asks the store, so it waits for the last write too. */
export function writer(store: Store, id: number) {
  const beside = store.keepsBeside()
  let waiting: WindowTabs | undefined
  let busy = false
  function send() {
    if (busy || !waiting) return
    const op = { window: { keep_tabs: { window: id, layout: waiting } } }
    waiting = undefined
    busy = true
    beside.is({ op, state: 'saving', says: '', needsYou: false, canDrop: false, mayBeDone: false, again: send, drop: () => () => undefined })
    store.call(op).catch((why: unknown) => {
      if (!waiting) toast({ text: 'Couldn’t save your tabs. They may not reopen next time.', note: why instanceof Error ? why.message : 'Try again when Nonlinear answers.', wrong: true })
    }).finally(() => {
      busy = false
      if (waiting) send()
      else beside.is(undefined)
    })
  }
  return (row: Row, revision: Revision) => {
    waiting = { ...saved(row), revision }
    for (const tab of waiting.tabs) {
      tab.entries = tab.entries.map((href) => {
        const clean = normalizeAddress(href)
        if (canKeepAddress(clean)) return clean
        const path = clean.split('?')[0]
        return path && canKeepAddress(path) ? path : '/'
      })
    }
    send()
  }
}
