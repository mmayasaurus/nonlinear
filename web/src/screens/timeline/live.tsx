import { asKept } from '../../store/ops.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { useViewPref } from '../issues/kept-view.ts'
import { useIsBuilt } from '../shell/around.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { Timeline, type TimelineProps } from './timeline.tsx'

const none: number[] = []
const numbers = (value: JsonValue): value is number[] => Array.isArray(value) && value.every(Number.isSafeInteger)

export function LiveTimeline({ place, ...props }: TimelineProps & { place: string }) {
  const go = useGo()
  const hasSettings = useIsBuilt()('/project/:project/settings')
  const [zoom, keep] = useViewPref(`timeline.zoom.${place}`, (value) => value === 'week' || value === 'quarter' ? value : 'month')
  const [folded, fold] = useViewPref(`timeline.folded.${place}`, (value) => asKept(value, none, numbers))
  const [showUndated, keepUndated] = useViewPref(`timeline.undated.${place}`, (value) => (typeof value === 'boolean' ? value : true))
  return <Timeline {...props} zoom={zoom} onZoom={keep}
    onDates={hasSettings ? (project) => { go.to(addressOf('/project/:project/settings', { project })) } : undefined}
    folded={folded} onFolded={fold}
    showUndated={showUndated} onShowUndated={keepUndated} />
}
