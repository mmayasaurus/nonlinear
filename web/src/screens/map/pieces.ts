import { around, inOrder, linked, type Linked, type LinkedRow } from './links.ts'

/** What hangs together, the biggest piece first. What waits for nothing and holds nothing up is in
    none of them. */
export function pieces(shown: readonly LinkedRow[]): LinkedRow[][] {
  const ties = linked(shown)
  const rows = new Map(shown.map((row) => [row.id, row]))
  return piecesIn(ties, ties.rows.keys()).map((ids) => ids.flatMap((id) => rows.get(id) ?? []))
}

/** The same with IDs, among some of the issues only. */
export function piecesIn(ties: Linked, some: Iterable<string>): string[][] {
  const counts = new Set(some)
  const seen = new Set<string>()
  const found: string[][] = []
  for (const id of counts) {
    if (seen.has(id)) continue
    const its = around(ties, [id], Infinity, (one) => counts.has(one))
    for (const one of its) seen.add(one)
    if (its.size > 1) found.push([...its].sort(inOrder))
  }
  return found.sort((one, other) => other.length - one.length || inOrder(one[0] ?? '', other[0] ?? ''))
}
