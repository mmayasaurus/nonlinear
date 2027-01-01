import { useMemo, useState } from 'react'
import { useAnswer, useStore } from '../../store/hooks.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import type { SnoozeOp } from './made-of.ts'
import type { Snoozing } from './snoozed-row.tsx'

export function useLoadedSnoozed() {
  const { answer } = useAnswer({ window: 'snoozed' }, { parts: ['snooze'] })
  return useMemo(() => answer && new Map(answer.map(([id, until]) => [id, { until }])), [answer])
}

const empty: Snoozing['of'] = new Map()

export function useSnoozed() {
  return useLoadedSnoozed() ?? empty
}

export function useSnoozing(): Snoozing {
  const of = useSnoozed()
  const store = useStore()
  const undoing = useUndoing()
  const [going, set] = useState(new Set<string>())
  const send = (id: string, op?: SnoozeOp) => {
    const snooze = { id, until: op?.until ?? null, end_claim: op?.end_claim ?? null, wake: !op }
    set((old) => new Set([...old, id]))
    const { answer } = store.send({ owner: { snooze } }, (events) => {
      undoing.changed(op ? `Snoozed ${id}.` : `Unsnoozed ${id}.`, events ?? [], [id])
    })
    const done = () => { set((old) => new Set([...old].filter((one) => one !== id))) }
    void answer.then(done, done)
    undoing.sent(answer)
  }
  return { of, going, onSnooze: send, onWake: (id) => { send(id) } }
}
