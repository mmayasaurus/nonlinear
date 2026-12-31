import type { LinkedRow } from './links.ts'

// Issues for the tests of the map. Nobody has them.

export function row(id: string, blocked_by: readonly string[] = [], more: Partial<LinkedRow> = {}): LinkedRow {
  const kind = more.status_kind ?? 'todo'
  return {
    id, team: id.slice(0, id.lastIndexOf('-')), title: `Issue ${id}`, status: 3, status_kind: kind, priority: 0, type: null, area: null, project: 1,
    parent: null, labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, comments: 0, pulls: [],
    pulls_in_all: 0, starts_on: null, due_on: null, order: 1, outside: false, created_by: 'owner', created_at: 1, status_since: 1, updated_at: 1,
    finished_at: kind === 'done' ? 1 : null, began_at: null, blocked_by: [...blocked_by], ...more,
  }
}

/** `TST-1` waits for nothing, `TST-2` for `TST-1`, and so on. */
export function line(from: number, to: number): LinkedRow[] {
  return Array.from({ length: to - from + 1 }, (_, i) => row(`TST-${String(from + i)}`, i === 0 ? [] : [`TST-${String(from + i - 1)}`]))
}

/** By chance, but the same each time. */
export function chance(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return state / 2_147_483_648
  }
}
