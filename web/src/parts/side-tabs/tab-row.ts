// Shared tab-row layout and focus helpers used by both chat tabs and the sidebar tab strip.

export interface SplitOptions<T> {
  /** Minimum pixel width each visible tab needs. */
  tabWidth: number
  /** Pixel width reserved for the "+N" overflow button when not all tabs fit. */
  moreWidth: number
  /** Gap between tabs in pixels. */
  gap?: number
  /** Lower rank stays visible in the row when tabs overflow. */
  rank: (tab: T) => number
}

/** Splits `tabs` into those that fit in `width` (preserving their order) and those pushed to overflow. */
export function splitTabs<T>(
  tabs: readonly T[],
  width: number,
  { tabWidth, moreWidth, gap = 6, rank }: SplitOptions<T>,
): { here: readonly T[]; more: readonly T[] } {
  if (width <= 0) return { here: [], more: [] }
  const all = Math.floor((width + gap) / tabWidth)
  if (tabs.length <= all) return { here: tabs, more: [] }
  const most = Math.max(Math.floor((width - moreWidth) / tabWidth), 1)
  const first = new Set([...tabs].sort((a, b) => rank(a) - rank(b)).slice(0, most))
  return {
    here: tabs.filter((tab) => first.has(tab)),
    more: tabs.filter((tab) => !first.has(tab)),
  }
}

/** Picks which surviving tab receives focus after `gone` leaves the row: the next tab in order
    that is still visible, else the nearest earlier visible tab, else whatever sits at `wasAt`. */
export function nextTabId<T, Id>(
  was: readonly T[],
  gone: Id,
  here: readonly T[],
  wasAt: number,
  idOf: (tab: T) => Id,
): Id | undefined {
  const inRow = new Set(here.map(idOf))
  const index = was.findIndex((tab) => idOf(tab) === gone)
  if (index !== -1) {
    const order = [...was.slice(index + 1), ...was.slice(0, index).reverse()]
    const found = order.find((tab) => inRow.has(idOf(tab)))
    if (found !== undefined) return idOf(found)
  }
  const fallback = here[wasAt] ?? here.at(-1)
  return fallback === undefined ? undefined : idOf(fallback)
}

/** Returns a new array with the item at `from` moved to `to`, clamped to valid bounds. */
export function moveTabOrder<T>(tabs: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= tabs.length) return [...tabs]
  const clamped = Math.max(0, Math.min(tabs.length - 1, to))
  if (from === clamped) return [...tabs]
  const next = [...tabs]
  const [moved] = next.splice(from, 1)
  if (moved !== undefined) next.splice(clamped, 0, moved)
  return next
}
