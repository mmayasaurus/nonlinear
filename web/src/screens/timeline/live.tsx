import { useMemo } from 'react'
import { useAnswer } from '../../store/hooks.tsx'
import { asKept } from '../../store/ops.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useViewPref } from '../issues/kept-view.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { Timeline, type TimelineProps } from './timeline.tsx'

const none: number[] = []
const numbers = (value: JsonValue): value is number[] => Array.isArray(value) && value.every(Number.isSafeInteger)

export function LiveTimeline({ place, ...props }: Omit<TimelineProps, 'done'> & { place: string }) {
  const go = useGo()
  const hasSettings = useIsBuilt()('/project/:project/settings')
  const [zoom, keep] = useViewPref(`timeline.zoom.${place}`, (value) => value === 'week' || value === 'quarter' ? value : 'month')
  const [folded, fold] = useViewPref(`timeline.folded.${place}`, (value) => asKept(value, none, numbers))
  const [showUndated, keepUndated] = useViewPref(`timeline.undated.${place}`, (value) => (typeof value === 'boolean' ? value : true))
  // The server counts. This window has only the open issues and those finished lately, and a team's
  // page only those of the team.
  const { answer } = useAnswer('roadmap', { anyIssue: true, parts: ['projects', 'teams', 'names', 'trash'] })
  const done = useMemo(() => new Map(answer?.planned.map((one) => [one.project.id, one.all === 0 ? 0 : one.done / one.all])), [answer])
  return <Timeline {...props} done={done} zoom={zoom} onZoom={keep}
    onDates={hasSettings ? (project) => { go.to(addressOf('/project/:project/settings', { project })) } : undefined}
    folded={folded} onFolded={fold}
    showUndated={showUndated} onShowUndated={keepUndated} />
}
