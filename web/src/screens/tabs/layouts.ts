import { leaves, readPage, saves, type Page } from '../../parts/panes/layout.ts'
import { useRef, useSyncExternalStore } from 'react'
import { useStore } from '../../store/hooks.tsx'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { canKeepAddress, normalizeAddress } from '../command/lately.ts'
import { addressOfTab, type Row } from './history.ts'

/** Each save gets a key of its own. Two windows can save at the same time.
    Only a choice in the layout menu or the sidebar can restore one. */
export const prefix = 'tabs.layout.'
export const layoutPin = (key: string) => '/layout/' + key.slice(prefix.length)
export const layoutKey = (href: string) => /^\/layout\/[a-f0-9-]{36}$/.test(href) ? prefix + href.slice(8) : undefined

export interface Layout {
  name: string
  page: Page
  at: Map<number, string>
}

export function keepLayout(row: Row, name: string): JsonValue {
  const ids = leaves(row.panes.places)
  const tabs = row.tabs.filter(({ id }) => ids.includes(id))
  return {
    name,
    page: saves({ ...row.panes, tabs: tabs.map(({ id }) => id), fills: null }),
    addresses: tabs.map((tab) => normalizeAddress(addressOfTab(tab))),
  }
}

// A new save must be complete. On opening an older layout, keep each address
// paired with its original tab even when a neighboring address is missing.
export function readLayout(value: JsonValue | undefined, options: {
  saving?: boolean
  available?: (href: string) => boolean
} = {}): Layout | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return
  const { name, addresses } = value
  if (typeof name !== 'string' || !name.trim() || !Array.isArray(addresses)) return
  const raw = value['page']
  const { page, isBroken } = readPage(raw)
  if (isBroken || page.windows.length || page.floats.length || page.fills !== null || !page.places) return
  // readPage adds tabs for orphaned places. Only the original row has addresses.
  const tabs = raw && typeof raw === 'object' && !Array.isArray(raw) && raw['tabs']
  if (!Array.isArray(tabs)) return
  const standing = new Set(leaves(page.places))
  const at = new Map<number, string>()
  for (const [i, id] of page.tabs.entries()) {
    const href = addresses[i]
    if (tabs[i] !== id || !standing.has(id) || typeof href !== 'string' || !canKeepAddress(href) || layoutKey(href)) continue
    if (options.available && !options.available(href)) continue
    at.set(id, href)
  }
  if (!at.size || (options.saving && (at.size !== page.tabs.length || at.size !== addresses.length))) return
  return { name, page, at }
}

/** Preferences arrive separately from the sidebar. Reuse the parsed layouts
    while other preferences (including drafts) change. */
export function useLayouts() {
  const store = useStore()
  const cache = useRef<{ key: string; value: JsonValue; layout: Layout }[]>([])
  return useSyncExternalStore(store.subscribe, () => {
    const keys = store.prefKeys(prefix).filter((key) => store.pref(key) != null)
    const before = cache.current
    if (keys.length === before.length && before.every((one, i) => one.key === keys[i] && one.value === store.pref(one.key))) return before
    const next = keys.flatMap((key) => {
      const value = store.pref(key)
      const layout = readLayout(value)
      return layout && value ? [{ key, value, layout }] : []
    })
    if (before.length === next.length && before.every((one, i) => one.key === next[i]?.key && one.value === next[i].value)) return before
    cache.current = next
    return next
  })
}
