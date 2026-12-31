import { I18nProvider } from 'react-aria-components/I18nProvider'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { known, projects, today, undated } from '../../gallery/plan-samples.ts'
import { Empty } from '../../parts/empty.tsx'
import { usualView } from '../issues/view.ts'
import { Calendar, type CalendarProps } from './calendar.tsx'

const nothing = () => undefined

function renderCalendar(more: Partial<CalendarProps>) {
  const props: CalendarProps = {
    rows: [],
    projects: [],
    known,
    today,
    view: usualView,
    onView: nothing,
    usual: usualView,
    kept: 'Kept for this project',
    onOpen: nothing,
    onEdit: nothing,
    onTrash: nothing,
    empty: <Empty title="There is nothing here yet" icon="calendar" />,
    ...more,
  }
  return renderToStaticMarkup(
    <I18nProvider locale="en-US">
      <Calendar {...props} />
    </I18nProvider>,
  )
}

test('a project with dates still shows its band when there are no issues', () => {
  const dated = projects.slice(0, 1)
  const html = renderCalendar({ rows: [], projects: dated })
  expect(html).toContain('Claims and status, from December 14')
  expect(html).toContain('December 2026')
  expect(html).not.toContain('There is nothing here yet')
})

test('a place with no issues and no dated projects shows its empty state', () => {
  const withoutDates = projects.slice(0, 1).map((one) => ({ ...one, starts_on: null, due_on: null }))
  expect(renderCalendar({ rows: [], projects: [] })).toContain('There is nothing here yet')
  expect(renderCalendar({ rows: [], projects: withoutDates })).toContain('There is nothing here yet')
  expect(renderCalendar({ rows: undated, projects: withoutDates })).toContain('No due dates yet')
  const snoozing = { of: new Map(), going: new Set<string>(), onSnooze: nothing, onWake: nothing }
  expect(renderCalendar({ rows: undated, snoozing, view: { ...usualView, snoozed: 'only' } })).toContain('No issue fits these filters')
})
