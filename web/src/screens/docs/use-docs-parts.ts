import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Look } from '../../store/calls.ts'
import { useStore, useWhichData } from '../../store/hooks.tsx'
import { inParts } from '../../store/in-parts.ts'
import type { Answered, GoesBy } from '../../store/store.ts'

/** Keep the visible rows while another part is on the way, including
    when a change near the top shifts the following boundaries. */
export function useDocsParts<L extends { id: number }>(
  of: string,
  count: number,
  partOf: (before: number | null, limit: number) => Look,
  goesBy: GoesBy,
) {
  const store = useStore()
  const data = useWhichData()
  const read = useMemo(() => inParts(
    (part: Look) => store.answered(part) as Answered<{ lines: L[]; total: number; through?: number; attention?: number[] }>,
    ({ lines }) => lines,
    ({ id }: L) => id,
    100,
  ), [store])
  const now = useSyncExternalStore(store.subscribe, () => read(of, data, partOf, count))
  const asked = JSON.stringify([now.parts, goesBy])
  useEffect(() => {
    const [parts, by] = JSON.parse(asked) as [Look[], GoesBy]
    const ends = parts.map((part) => store.watch(part, by))
    return () => { for (const end of ends) end() }
  }, [store, asked])
  return { ...now, total: now.answers[0]?.total, through: now.answers[0]?.through ?? 0 }
}
