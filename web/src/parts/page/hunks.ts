import type { ChangeObject } from 'diff'

/** `was` from..to stands where `is` from..to does. */
export interface Hunk { a0: number; a1: number; b0: number; b1: number }

export function hunksOf(changes: readonly ChangeObject<string | string[]>[], a = 0, b = 0): Hunk[] {
  const out: Hunk[] = []
  let open: Hunk | undefined
  for (const { value, added, removed } of changes) {
    if (!added && !removed) {
      a += value.length
      b += value.length
      open = undefined
      continue
    }
    if (!open) {
      open = { a0: a, a1: a, b0: b, b1: b }
      out.push(open)
    }
    if (removed) open.a1 = a += value.length
    else open.b1 = b += value.length
  }
  return out
}
