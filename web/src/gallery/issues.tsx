import { useEffect, useEffectEvent, useState } from 'react'
import { flushSync } from 'react-dom'
import { useClock } from '../parts/ago.tsx'
import { dayAt } from '../parts/days.ts'
import { Empty } from '../parts/empty.tsx'
import { LinksProvider } from '../parts/link.tsx'
import { toast, Toasts } from '../parts/toast.tsx'
import { Issues as Screen } from '../screens/issues/issues.tsx'
import { LookInside, type LookedAt } from '../screens/issues/look-inside.tsx'
import { usualView, type Known, type View } from '../screens/issues/view.ts'
import { usualLook, useLook } from '../theme/look.ts'
import type { Edit } from '../wire/Edit.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { JsonValue } from '../wire/serde_json/JsonValue.ts'
import { howMany } from './asked.ts'
import { samples } from './issue-samples.ts'
import { known as usuallyKnown, madeUp, many } from './made-up.ts'
import './issues.css'

type Diff = { add: (string | number)[]; remove: (string | number)[] }

/** As the server would change it, for the gallery only. */
export function changed(row: IssueRow, edits: readonly Edit[]): IssueRow {
  const its = edits.filter(({ what }) => 'issue' in what && what.issue === row.id).flatMap(({ changes }) => changes)
  return its.reduce((now, { field, to }) => ({ ...now, ...asRow(now, field, to) }), row)
}
function asRow(row: IssueRow, field: string, to: JsonValue): Partial<IssueRow> {
  if (field === 'status') {
    const kind = usuallyKnown.teams[0]?.statuses.find(({ id }) => id === to)?.kind ?? 'todo'
    return { status: Number(to), status_since: row.status === to ? row.status_since : Date.now(), status_kind: kind, finished_at: kind === 'done' ? Date.now() : null }
  }
  if (field === 'flagged') return { flags: [...row.flags.filter((flag) => flag !== 'flagged'), ...(to === true ? ['flagged' as const] : [])] }
  if (field === 'owners' || field === 'labels') {
    const { add, remove } = to as Diff
    return { [field]: [...(row[field] as (string | number)[]).filter((one) => !remove.includes(one)), ...add] }
  }
  return { [field]: to }
}

/** What a look shows: the issue of that number from the page of an issue, or one that nobody has. */
export function MadeUpLook(props: LookedAt) {
  const { id, title } = props.row
  const its = Object.values(samples).find(({ issue }) => issue.id === id)?.issue
  const issue = its ?? (samples['free'] && { ...samples['free'].issue, id, title })
  return <LookInside {...props} issue={issue} />
}

/** What the tests read here and give to the screen, as `window.gallery`. */
interface Gallery {
  /** What the screen sent, one entry for each time. */
  sent: Edit[][]
  trashed: string[][]
  opened: string[]
  searched: string[]
  rows: readonly IssueRow[]
  give: (given: Partial<Given>) => void
}
interface Given {
  rows: readonly IssueRow[]
  view: Partial<View>
  known: Partial<Known>
  off: string | null
}

/** The screen with the list and the board, as big as the window: `gallery.html?only=issues`.
    `layout=board` begins with the board, `rows=5000` has so many issues, with `all` it is
    a place that has the issues of several projects, and with `finished=none` what is finished
    is out of sight from the start. With `hand` cards can be moved. Changes happen here only. The tests make
    some with the event `gallery-edit`, as agents would. With `slow` nothing answers yet, so
    what is changed or put in the trash by hand is only sent. */
export function Issues() {
  const today = useClock(dayAt)
  const from = new URLSearchParams(window.location.search)
  const mode = from.get('mode')
  useLook({ theme: from.get('theme') ?? usualLook.theme, mode: mode === 'dark' ? 'dark' : 'light', font: from.get('font') ?? usualLook.font })
  const count = howMany(from.get('rows'))
  const [rows, setRows] = useState<readonly IssueRow[]>(() => (count > 0 ? many(count) : madeUp))
  const [view, setView] = useState<View>({
    ...usualView,
    layout: from.get('layout') === 'board' ? 'board' : 'list',
    ...(from.get('finished') === 'none' && { finished: 'none' }),
  })
  const folds = useState<string[]>([])
  const [who, setWho] = useState<string | null>(null)
  const [known, setKnown] = useState<Known>(usuallyKnown)
  const [off, setOff] = useState<string | null>(from.has('off') ? 'Unavailable while Nonlinear isn’t responding' : null)
  const tests = useForTests(rows, (given) => {
    if (given.rows) setRows(given.rows)
    if (given.view) setView((now) => ({ ...now, ...given.view }))
    if (given.known) setKnown((now) => ({ ...now, ...given.known }))
    if (given.off !== undefined) setOff(given.off)
  })
  const edit = (edits: Edit[]) => {
    tests.sent.push(edits)
    if (from.has('slow')) return
    setRows((now) => now.map((row) => changed(row, edits)))
    toast({ text: `${String(edits.length)} changed in one step` })
  }
  const say = (text: string) => {
    toast({ text })
  }
  useEditsOfOthers((edits) => {
    setRows((now) => now.map((row) => changed(row, edits)))
  })
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      <main className="gallery-issues" tabIndex={-1}>
        <h1 className="unseen">Gallery: issues</h1>
        <Screen
          label="Issues of Claims and status"
          kept="Kept for this project"
          rows={rows}
          known={known}
          today={today}
          view={view}
          onView={setView}
          {...(from.has('folds') && { folds })}
          usual={usualView}
          showsProject={from.has('all')}
          {...(off !== null && { off })}
          empty={<Empty title="There is nothing here yet" icon="list" />}
          looks={MadeUpLook}
          onSearchEverything={(typed) => {
            tests.searched.push(typed)
            say(`This would search everything for ${typed}`)
          }}
          whoIsOpen={who}
          onWho={(crew) => {
            setWho(who === crew ? null : crew)
          }}
          beside={who && <p style={{ padding: 16 }}>Here is what {who} is working on.</p>}
          onOpen={(id) => {
            tests.opened.push(id)
            say(`This would open ${id}`)
          }}
          onEdit={edit}
          {...(from.has('hand') && {
            onPlace: ({ id, from: was, status }) => {
              edit([{ what: { issue: id }, changes: [{ field: 'status', from: was, to: status }] }])
            },
          })}
          onTrash={(ids) => {
            tests.trashed.push(ids)
            if (from.has('slow')) return
            setRows((now) => now.filter(({ id }) => !ids.includes(id)))
            say(`${String(ids.length)} in the trash`)
          }}
          onMove={(ids) => {
            say(`This would ask where to move ${ids.join(', ')}`)
          }}
          onCopy={(ids) => {
            say(`This would copy ${ids.join(', ')}`)
          }}
        />
      </main>
      <Toasts />
    </LinksProvider>
  )
}

/** What the tests do as agents would, with the event `gallery-edit`. */
export function useEditsOfOthers(onEdits: (edits: Edit[]) => void) {
  const take = useEffectEvent(onEdits)
  useEffect(() => {
    // It is drawn at once, or whatever a test does next can come before it.
    const onEvent = (event: Event) => {
      flushSync(() => {
        take((event as CustomEvent<Edit[]>).detail)
      })
    }
    window.addEventListener('gallery-edit', onEvent)
    return () => {
      window.removeEventListener('gallery-edit', onEvent)
    }
  }, [])
}

function useForTests(rows: readonly IssueRow[], onGiven: (given: Partial<Given>) => void): Gallery {
  const give = useEffectEvent(onGiven)
  const [tests] = useState<Gallery>(() => ({ sent: [], trashed: [], opened: [], searched: [], rows, give: () => undefined }))
  useEffect(() => {
    Object.assign(window, { gallery: Object.assign(tests, { rows, give: (given: Partial<Given>) => { give(given) } }) })
  }, [tests, rows])
  return tests
}
