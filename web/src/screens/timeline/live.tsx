import { usePref } from '../../store/hooks.tsx'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import { Timeline, type TimelineProps } from './timeline.tsx'

const none: number[] = []
const numbers = (value: JsonValue): value is number[] => Array.isArray(value) && value.every(Number.isSafeInteger)

export function LiveTimeline({ place, ...props }: TimelineProps & { place: string }) {
  const [zoom, keep] = usePref<string>(`timeline.zoom.${place}`, 'month')
  const [folded, fold] = usePref<number[]>(`timeline.folded.${place}`, none, numbers)
  return <Timeline {...props} zoom={zoom === 'week' || zoom === 'quarter' ? zoom : 'month'} onZoom={keep}
    folded={folded} onFolded={fold} />
}
