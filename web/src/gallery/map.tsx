import { useEffect, useEffectEvent, useState } from 'react'
import { Button } from '../parts/button.tsx'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { Segments } from '../parts/segments.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { usualView, type View } from '../screens/issues/view.ts'
import type { Measure } from '../screens/map/chain.ts'
import type { LinkedRow } from '../screens/map/links.ts'
import { IssueMap, type MapOp } from '../screens/map/map.tsx'
import { useLook } from '../theme/look.ts'
import type { Edit } from '../wire/Edit.ts'
import { asked, howMany } from './asked.ts'
import { bigPiece, inCircle, known, linkedRows, manyLinked, today } from './map-samples.ts'
import './issues.css'

/** What the tests read here and give to the screen, as `window.mapped`. */
interface Tests {
  /** What the screen sent, one entry for each time. */
  sent: MapOp[]
  opened: string[]
  links: string[]
  rows: readonly LinkedRow[]
  give: (given: Partial<Given>) => void
}
interface Given {
  rows: readonly LinkedRow[]
  view: Partial<View>
  off: string | null
}

/** As the server would change it, for the gallery only. */
function edited(row: LinkedRow, edits: readonly Edit[]): LinkedRow {
  return edits.filter(({ what }) => 'issue' in what && what.issue === row.id).flatMap(({ changes }) => changes).reduce<LinkedRow>((now, { field, to }) => {
    if (field !== 'status') return { ...now, [field]: to }
    const kind = known.teams[0]?.statuses.find(({ id }) => id === to)?.kind ?? 'todo'
    return { ...now, status: Number(to), status_kind: kind, claim: kind === 'done' ? null : now.claim }
  }, row)
}
function changed(rows: readonly LinkedRow[], op: MapOp): readonly LinkedRow[] {
  if ('edit' in op) return rows.map((row) => edited(row, op.edit))
  const { from, to } = 'relate' in op ? op.relate : op.unrelate
  return rows.map((row) => {
    if (row.id !== to) return row
    const others = (row.blocked_by ?? []).filter((id) => id !== from)
    return { ...row, blocked_by: 'relate' in op ? [...others, from] : others }
  })
}
const back = (op: MapOp): MapOp | null => ('relate' in op ? { unrelate: op.relate } : 'unrelate' in op ? { relate: op.unrelate } : null)

const samples: Record<string, () => LinkedRow[]> = {
  big: bigPiece, circle: inCircle, none: () => linkedRows.map((row) => ({ ...row, blocked_by: [] })), empty: () => [],
}
const others = [
  { id: 'board', name: 'Board', icon: 'board' }, { id: 'list', name: 'List', icon: 'list' }, { id: 'calendar', name: 'Calendar', icon: 'calendar' },
  { id: 'table', name: 'Table', icon: 'table' }, { id: 'timeline', name: 'Timeline', icon: 'timeline' }, { id: 'map', name: 'Map', icon: 'map' },
] as const

/** The map as big as the window: `gallery.html?only=map`. `has=big` is a piece that is too big to
    draw at once, `has=circle` has two circles, `has=none` no lines and `has=empty` no issues.
    `rows=5000` has so many issues, and `lines=3000` so many lines between them. With `off` the
    server is away. Lines and changes happen here only, with an "Undo it" for each line. The tests
    make changes of agents with `window.mapped.give`. */
export function MapPage() {
  const from = new URLSearchParams(window.location.search)
  useLook(asked())
  const count = howMany(from.get('rows'))
  const [rows, setRows] = useState<readonly LinkedRow[]>(() => (count > 0 ? manyLinked(count, howMany(from.get('lines'))) : (samples[from.get('has') ?? ''] ?? (() => linkedRows))()))
  const [view, setView] = useState<View>(usualView)
  const [measure, setMeasure] = useState<Measure>('steps')
  const [off, setOff] = useState<string | null>(from.has('off') ? 'Unavailable while Nonlinear isn’t responding' : null)
  const tests = useForTests(rows, (given) => {
    if (given.rows) setRows(given.rows)
    if (given.view) setView((now) => ({ ...now, ...given.view }))
    if (given.off !== undefined) setOff(given.off)
  })
  const say = (text: string) => {
    toast({ text })
  }
  const send = (op: MapOp) => {
    tests.sent.push(op)
    setRows((now) => changed(now, op))
    const undo = back(op)
    if (undo) toast({ text: 'relate' in op ? 'A line was drawn' : 'A line was taken away', action: { name: 'Undo it', icon: 'undo', onPress: () => { setRows((now) => changed(now, undo)) } } })
    else say('Changed in one step')
  }
  // The project's own issues, and the one of the other team is only there because something waits for
  // it. The big piece is the page "All issues".
  const place = from.get('has') === 'big' ? rows : rows.filter(({ team }) => team === 'TST')
  return (
    <LinksProvider openLink={(address) => { tests.links.push(address) }} issue={() => undefined}>
      <main className="gallery-issues" tabIndex={-1}>
        <h1 className="unseen">Gallery: map</h1>
        <IssueMap
          rows={place}
          all={rows}
          {...{ known, today, view }}
          onView={setView}
          kept="Kept for this project"
          longestBy={measure}
          onLongestBy={setMeasure}
          ways={from.has('ways') && <Segments label="How to look at the issues" size="medium" value="map" onChange={() => undefined} choices={others} />}
          onOpen={(id) => {
            tests.opened.push(id)
            say(`This would open ${id}`)
          }}
          onSend={send}
          {...(off !== null && { off })}
          empty={<Empty title="No issues here yet" icon="map" actions={<Button look="primary" icon="plus">New issue</Button>}>Write down one thing that needs doing. You or an agent can pick it up.</Empty>}
        />
      </main>
      <Toasts />
    </LinksProvider>
  )
}

function useForTests(rows: readonly LinkedRow[], onGiven: (given: Partial<Given>) => void): Tests {
  const give = useEffectEvent(onGiven)
  const [tests] = useState<Tests>(() => ({ sent: [], opened: [], links: [], rows, give: () => undefined }))
  useEffect(() => {
    Object.assign(window, { mapped: Object.assign(tests, { rows, give: (given: Partial<Given>) => { give(given) } }) })
  }, [tests, rows])
  return tests
}
