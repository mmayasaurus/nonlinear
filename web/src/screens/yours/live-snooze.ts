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
  const send = (ids: string[], op?: SnoozeOp) => {
    const snooze = { ids, until: op?.until ?? null, wake: !op }
    const what = ids.length === 1 ? ids[0] ?? '' : `${String(ids.length)} issues`
    set((old) => new Set([...old, ...ids]))
    const { answer } = store.send({ owner: { snooze } }, (events) => {
      undoing.changed(op ? `Snoozed ${what}.` : `Unsnoozed ${what}.`, events ?? [], ids)
    })
    const done = () => { set((old) => new Set([...old].filter((one) => !ids.includes(one)))) }
    void answer.then(done, done)
    undoing.sent(answer)
  }
  return { of, going, onSnooze: send, onWake: (ids) => { send(ids) } }
}
