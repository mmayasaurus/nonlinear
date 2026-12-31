import { useViewPref } from '../issues/kept-view.ts'
import { Calendar, type CalendarProps } from './calendar.tsx'

export function LiveCalendar({ place, ...props }: CalendarProps & { place: string }) {
  const [zoom, keep] = useViewPref(`calendar.zoom.${place}`, (value) => value === 'week' ? value : 'month')
  return <Calendar {...props} zoom={zoom} onZoom={keep} />
}
