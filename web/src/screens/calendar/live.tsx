import { usePref } from '../../store/hooks.tsx'
import { Calendar, type CalendarProps } from './calendar.tsx'

export function LiveCalendar({ place, ...props }: CalendarProps & { place: string }) {
  const [zoom, keep] = usePref<string>(`calendar.zoom.${place}`, 'month')
  return <Calendar {...props} zoom={zoom === 'week' ? zoom : 'month'} onZoom={keep} />
}
