import type { Answered } from '../../store/store.ts'
import type { RowsPage } from '../../wire/RowsPage.ts'

/** What is asked of the server for the titles of some issues. */
export interface These {
  window: { rows: { these: string[] } }
}

/** So many issues at most can be asked for in one call: `AT_ONCE` in crates/core/src/sizes.rs. */
export const AT_ONCE = 1_000

export interface Titles {
  /** What has to be asked. Nothing if there is nothing to ask for. */
  parts: readonly These[]
  /** By the ID of the issue. One in the trash has none. */
  titles: ReadonlyMap<string, string>
}

/** Puts the titles of issues together out of what the store has. While more of them are on their
    way, those that were there stay. As long as nothing is new it gives the same object. */
export function titler(answered: (part: These) => Answered<RowsPage>) {
  let last: { data: number; of: string; used: readonly unknown[]; read: Titles } | undefined
  return (ids: readonly string[], data: number): Titles => {
    if (last?.data !== data) last = undefined
    const parts: These[] = []
    for (let at = 0; at < ids.length; at += AT_ONCE) parts.push({ window: { rows: { these: ids.slice(at, at + AT_ONCE) } } })
    const used = parts.map((part) => answered(part).answer)
    const of = ids.join(' ')
    if (last?.of === of && last.used.every((one, i) => one === used[i])) return last.read
    const titles = new Map<string, string>()
    parts.forEach(({ window: { rows: { these } } }, i) => {
      const said = used[i]
      const its = said && new Map(said.rows.map(({ id, title }) => [id, title]))
      for (const id of these) {
        const title = its ? its.get(id) : last?.read.titles.get(id)
        if (title !== undefined) titles.set(id, title)
      }
    })
    last = { data, of, used, read: { parts, titles } }
    return last.read
  }
}
