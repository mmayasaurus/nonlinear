import { useConnection, useOptionsStore } from '@xyflow/react'
import { useEffect, useMemo } from 'react'
import type { LinkedRow } from './links.ts'
import { willWait } from './said.ts'
import { whyNot } from './tie-menus.tsx'

/** What the line that somebody draws would mean, before it is let go: who has to wait for whom, or
    why it can't be. It is always there, so that VoiceOver hears it change. */
export function DrawingSaid({ from, all, off }: { from: string | null; all: readonly LinkedRow[]; off: string | undefined }) {
  const to = useConnection(({ toNode }) => toNode?.id ?? null)
  const why = useMemo(() => (from === null || to === null || from === to ? undefined : whyNot(all, { from, to })), [all, from, to])
  // Esc ends it, and so does an issue that goes away, while the button is still down. React Flow
  // itself only ends it when that is let go.
  const cancel = useOptionsStore((flow) => flow.cancelConnection)
  useEffect(() => {
    if (from === null) cancel()
  }, [from, cancel])
  let text = ''
  if (from !== null) {
    text = off ?? (to === null || to === from ? `Let go on the issue that has to wait for ${from}.` : (why ?? willWait({ from, to })))
  }
  return <p className="map-drawing" role="status" data-wrong={(from !== null && (off ?? why) !== undefined) || undefined}>{text}</p>
}
