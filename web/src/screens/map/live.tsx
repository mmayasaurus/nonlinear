import { useBasics, useRows, useStore } from '../../store/hooks.tsx'
import { useViewPref } from '../issues/kept-view.ts'
import type { IssuesProps } from '../issues/issues.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { IssueMap, type MapOp } from './map.tsx'

export function LiveMap({ place, ...props }: IssuesProps & { place: string }) {
  const store = useStore()
  const undoing = useUndoing()
  const all = useRows()
  const acrossTeams = useBasics()
  const [measure, keep] = useViewPref(`map.longest.${place}`, (value) => value === 'days' ? value : 'steps')
  const onSend = (op: MapOp) => {
    if ('edit' in op) {
      props.onEdit(op.edit)
      return
    }
    const { from, to } = 'relate' in op ? op.relate : op.unrelate
    undoing.sent(store.send(op, (events) => {
      undoing.changed('relate' in op ? `${from} now blocks ${to}.` : `${from} no longer blocks ${to}.`, events ?? [], [from, to])
    }).answer)
  }
  return <IssueMap {...props} all={all} acrossTeams={acrossTeams} longestBy={measure} onLongestBy={keep} onSend={onSend} />
}
