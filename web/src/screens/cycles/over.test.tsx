import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { Empty } from '../../parts/empty.tsx'
import { known } from '../../gallery/made-up.ts'
import { after, overFlow, overRows, past, running } from '../../gallery/planning-samples.ts'
import { usualView } from '../issues/view.ts'
import { CycleOver } from './over.tsx'

const noop = () => undefined

test('an older finished cycle stays in the list, while cycles below it still fold behind Show more', () => {
  const fourth = past[3]?.cycle
  expect(fourth).toBeDefined()
  if (!fourth) return
  const html = renderToStaticMarkup(
    <CycleOver
      nowHref="#now"
      nextHref="#next"
      finishedHref="#finished"
      cycle={fourth}
      past={past}
      cycleHref={(id) => `#cycle-${String(id)}`}
      running={running}
      next={after}
      flow={overFlow}
      moved={{ to: running, issues: [], rows: [] }}
      canceled={[]}
      reopened={[]}
      issues={{
        label: 'Issues of this cycle',
        kept: 'Kept for this team',
        rows: overRows,
        known,
        view: usualView,
        onView: noop,
        usual: usualView,
        empty: <Empty title="None" icon="cycle" />,
        onOpen: noop,
        onEdit: noop,
        onTrash: noop,
        onSearchEverything: noop,
      }}
      issueHref={(id) => `#${id}`}
      onTakeOut={() => Promise.resolve()}
      today="2026-12-16"
      onShow={noop}
      onShowIssues={noop}
    />,
  )
  expect(html).toMatch(/Cycle 6.*Cycle 5.*Cycle 4.*Cycle 3/)
  expect(html).not.toContain('Cycle 2')
  expect(html).toContain('Show 2 more')
})
