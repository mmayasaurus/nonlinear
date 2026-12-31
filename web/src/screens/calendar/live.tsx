import { useViewPref } from '../issues/kept-view.ts'
import type { Begins } from './by-day.ts'
import { Calendar, type CalendarProps } from './calendar.tsx'

const beginsValues: readonly Begins[] = ['sun', 'mon', 'sat']
const readBegins = (value: unknown): Begins | undefined =>
  typeof value === 'string' && beginsValues.includes(value as Begins) ? (value as Begins) : undefined

export function LiveCalendar({ place, ...props }: CalendarProps & { place: string }) {
  const [zoom, keepZoom] = useViewPref(`calendar.zoom.${place}`, (value) => value === 'week' ? value : 'month')
  const [begins, keepBegins] = useViewPref<Begins | undefined>(`calendar.begins.${place}`, readBegins)
  const [showsProjectBars, keepProjectBars] = useViewPref(`calendar.projects.${place}`, (value) => typeof value === 'boolean' ? value : true)
  return (
    <Calendar
      {...props}
      zoom={zoom}
      onZoom={keepZoom}
      begins={begins}
      onBegins={(next) => { keepBegins(next) }}
      showsProjectBars={showsProjectBars}
      onShowsProjectBars={keepProjectBars}
    />
  )
}
