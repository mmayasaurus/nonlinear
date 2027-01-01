import { useEffect, useEffectEvent, useState } from 'react'
import { Dialog } from '../../parts/dialog.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import type { CanvasNote } from '../../parts/notes/said.ts'
import type { On } from '../../wire/On.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { AskWhom, type Askable } from './talk.tsx'
import { Button } from '../../parts/button.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { NoteSign } from '../../parts/notes/notes.tsx'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import { widths, areaOfPart, elementOf } from './frames.ts'
import type { ScreenFinding } from '../../wire/ScreenFinding.ts'
import type { ScreenFault } from '../../wire/ScreenFault.ts'
import { counted } from '../said/said.ts'
import { titledPart, type targetsOf } from './called.ts'
import { placeOf } from './marks.ts'
import { checkScreen, putAway } from './measure.ts'
import { isDark } from './screen-picture.ts'
import { cannotEdit, lockedStyle, preview, type Preview } from './hand.ts'
import { replacement, type Suggestion } from './project-styles.ts'
import type { PartTo } from '../../wire/PartTo.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import type { Shown } from './screens.tsx'
import type { Shape } from './sync.ts'
import './check.css'

interface Row extends ScreenFinding { id: string; widths: number[]; stamps: string[] }
type Layout = Awaited<ReturnType<typeof checkScreen>>
interface Report { key: string; draft: Preview | null; rows: Row[]; uncertain: Set<string | undefined>; all: Row[]; widths: number[] }
type Targets = ReturnType<typeof targetsOf>
type Place = { thing: CanvasThing; shape: Shape }

export function checkLine(report: Report | undefined) {
  if (!report) return 'Not checked yet'
  if (!report.rows.length && report.uncertain.size) return 'Some checks are unknown'
  return `${counted(report.rows.length, 'thing')} to look at`
}

export function handoff(things: readonly CanvasThing[], reports: ReadonlyMap<string, Report>, ids: readonly string[] | null) {
  const screens = things.filter(({ id, screen }) => screen && (ids === null || ids.includes(id)))
  if (screens.length === 0) return undefined
  const known = screens.flatMap(({ id }) => {
    const report = reports.get(id)
    return report && !report.draft ? [report] : []
  })
  if (!known.length) return 'Not checked yet'
  const count = known.reduce((sum, one) => sum + one.rows.length, 0)
  const partial = known.length < screens.length ? 'Some screens haven’t been checked yet.' :
    known.some((one) => one.uncertain.size) ? 'Some checks are unknown.' : ''
  return [`${counted(count, 'thing')} to look at.`, partial].filter(Boolean).join(' ')
}

function reason(what: ScreenFault) {
  if ('look' in what) {
    const { property, name, expected } = what.look
    if (property === 'font-family') return `This font isn’t in your project’s look. Try “${name}” (${expected}).`
    const which = property === 'font-size' ? 'text size' : property === 'color' ? 'text color' : 'background color'
    return `This ${which} isn’t in your project’s look. The closest is “${name}” (${expected}).`
  }
  if ('contrast' in what) return 'Hard to read. The text and background are too close in color.'
  if ('cut_off' in what) return 'Part of this is cut off.'
  if ('overflow' in what) return what.overflow.side === 'width' ? 'Content runs past the side of the screen.' : 'Content runs below the screen.'
  if ('small' in what) return 'Too small to press with a finger.'
  if ('link' in what) return 'This link leads nowhere.'
  if ('picture' in what) return 'This picture has no description.'
  return 'Two parts overlap here.'
}

function kind(what: ScreenFault) {
  if ('look' in what) return 'look-' + what.look.property
  if ('overflow' in what) return 'overflow-' + what.overflow.side
  if ('cut_off' in what) return 'cut-' + what.cut_off.side
  return Object.keys(what)[0] ?? ''
}

function where(row: Row) {
  return row.widths.map((width) => widths.find(({ w }) => w === width)?.name ?? `${String(width)} px`).join(', ')
}

/** Keep separate occurrences on a part, but count the same problem at several widths once. */
function together(layouts: Layout[]) {
  const rows = new Map<string, Row>()
  for (const { measured: { findings, width }, stamps } of layouts) {
    const seen = new Map<string, number>()
    for (const [i, one] of findings.entries()) {
      const place = JSON.stringify([one.part?.path, kind(one.what), 'look' in one.what ? one.what.look : null])
      const index = seen.get(place) ?? 0
      seen.set(place, index + 1)
      const id = place + String(index)
      const was = rows.get(id)
      const stamp = stamps[i] ?? ''
      if (was) {
        was.widths.push(width)
        was.stamps.push(stamp)
      } else rows.set(id, { ...one, id, widths: [width], stamps: [stamp] })
    }
  }
  return [...rows.values()].sort((a, b) => importance(a.what).localeCompare(importance(b.what)))
}

function importance(what: ScreenFault) {
  if ('link' in what || 'cut_off' in what || ('contrast' in what && what.contrast.is < 2)) return 'Check first'
  return 'Worth a look'
}

/** Keep results only for the layout that produced them. Panning and zooming do not change it. */
export function useChecks(places: readonly Place[], screens: ReadonlyMap<string, Shown>, targets: Targets, look: ProjectLook | null, editing: Preview | null, tries: number) {
  const [all, setAll] = useState(new Map<string, Report>())
  const reports = new Map<string, Report>()
  const context = JSON.stringify([look, [...targets].map(([name, target]) => [name, !!target]), tries])
  const checks = places.map(({ thing, shape }) => {
    const screen = screens.get(thing.id)
    if (!screen || screen.html !== thing.screen?.html || screen.draft !== (editing?.thing === thing.n ? editing : null)) return null
    const { w, h } = placeOf(shape)
    const dark = isDark(shape)
    const key = JSON.stringify([screen.html, dark, w, h, context])
    const saved = all.get(thing.id)
    if (saved?.key === key && saved.draft === screen.draft) {
      const hidden = new Set(putAway(shape))
      reports.set(thing.id, hidden.size === 0 ? saved : { ...saved, rows: saved.all.flatMap((row) => {
        const widths = row.widths.filter((_, i) => !hidden.has(row.stamps[i] ?? ''))
        return widths.length ? [{ ...row, widths, stamps: row.stamps.filter((stamp) => !hidden.has(stamp)) }] : []
      }) })
    }
    return <Measure key={thing.id} layout={key} {...{ screen, w, h, dark, targets, look }}
      onResult={(report) => { setAll((was) => new Map(was).set(thing.id, report)) }} />
  })
  return { reports, checks }
}

function Measure({ layout, screen, w, h, dark, targets, look, onResult }: {
  layout: string; screen: Shown; w: number; h: number; dark: boolean; targets: Targets
  look: ProjectLook | null; onResult: (report: Report) => void
}) {
  const start = useEffectEvent((signal: AbortSignal) => {
    const read = async () => {
      const layouts: Layout[] = []
      const { draft } = screen
      for (const width of [w, ...widths.map((one) => one.w).filter((one) => one !== Math.round(w))]) {
        signal.throwIfAborted()
        layouts.push(await checkScreen(screen.view, look, dark, width, h, targets, signal, undefined,
          draft ? (doc, parts) => { preview(doc, draft.edits, parts) } : undefined))
      }
      const rows = together(layouts)
      const uncertain = new Set(layouts.flatMap((one) => [...one.uncertain]))
      if (!signal.aborted) onResult({ key: layout, draft, rows, all: rows, uncertain, widths: layouts.map(({ measured }) => measured.width) })
    }
    read().catch(() => { /* Leave the screen unchecked if a width failed. */ })
  })
  useEffect(() => {
    const stop = new AbortController()
    const begin = setTimeout(() => { start(stop.signal) }, 150)
    return () => { clearTimeout(begin); stop.abort() }
  }, [layout, screen.draft])
  return null
}

/** Only a new measured version can show a request as done. Dismissing a line is not a fix.
    The owner still decides whether to resolve the note. */
export function checkedNotes(notes: readonly CanvasNote[], places: readonly Place[], reports: ReadonlyMap<string, Report>) {
  if (!notes.some((note) => note.pin.canvas.spot.on[0]?.preview?.finding)) return notes
  return notes.map((note): CanvasNote => {
    const [on] = note.pin.canvas.spot.on
    const finding = on?.preview?.finding
    if (note.replies.at(-1)?.author === 'owner') return note
    if (!on || !finding || note.author !== 'owner' || note.state !== 'open' || note.found !== 'sure') return note
    const thing = places.find(({ thing }) => thing.n === on.thing)?.thing
    const report = thing && reports.get(thing.id)
    if (!report || report.draft || !thing.screen || !on.preview || on.preview.version >= thing.screen.version || (on.part && on.html !== thing.screen.html)) return note
    if (!report.widths.includes(on.preview.width)) return note
    if (finding === 'contrast' && report.uncertain.has(on.part?.path)) return note
    if (report.all.some(({ part, what }) => part?.path === on.part?.path && kind(what) === finding)) return note
    return { ...note, state: 'did' }
  })
}

interface Requests {
  askable: readonly Askable[]
  people: People
  off: string | undefined
  onNote: (on: On, body: string, who: string) => Promise<unknown>
}
function AskFix({ rows, thing, screen, onClose, askable, people, off, onNote }: Requests & {
  rows: Row[]; thing: CanvasThing; screen: Shown; onClose: () => void
}) {
  const maker = screen.view.versions.findLast((one) => one.by !== 'owner')?.by ?? thing.screen?.by
  const [who, choose] = useState(askable.find(({ name }) => name === maker)?.name ?? null)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('fix')
  const [sent, setSent] = useState(0)
  const close = () => { if (!isSending) onClose() }
  const submit = () => {
    if (!who) return
    send('fix', async () => {
      for (const row of rows.slice(sent)) {
        const on: On = {
          thing: thing.n, html: screen.html, within: { x: 0, y: 0, w: 1, h: 1 },
          preview: { width: row.widths[0] ?? 0, version: screen.view.version, finding: kind(row.what) },
          ...(row.part && { part: row.part }),
        }
        await onNote(on, `${reason(row.what)} (${where(row)})`, who)
        setSent((n) => n + 1)
      }
    }, onClose)
  }
  return <Dialog isOpen stays={isSending} title="Ask for a fix" width={420} onClose={close} actions={<>
    <Button isDisabled={isSending} onPress={close}>Cancel</Button>
    <Button look="primary" isPending={isSending} off={off} isDisabled={!askable.some(({ name }) => name === who)} onPress={submit}>
      {rows.length === 1 ? 'Send note' : `Send ${counted(rows.length - sent, 'note')}`}
    </Button>
  </>}>
    <div className="canvas-form">
      <p><Words>{rows.length === 1 && rows[0] ? reason(rows[0].what) : `Each of the ${String(rows.length)} findings gets a note where it was found.`}</Words></p>
      {askable.length === 0 ? <p>Add an agent in Crew and accounts first.</p> : <AskWhom label="Who is it for?" {...{ askable, people }} value={who} onChange={choose} />}
      {sent > 0 && <p role="status">{counted(sent, 'note')} sent.</p>}
      <Problem>{problem}</Problem>
    </div>
  </Dialog>
}

interface Change {
  onUse: (part: ScreenPart, to: PartTo) => void
  editingOff: string | undefined
}

function UseStyle({ change, screen, path, onUse, editingOff }: Change & {
  change: Suggestion; screen: Shown; path: string | undefined
}) {
  const part = path === undefined ? undefined : screen.parts.get(path)
  const element = part && elementOf(screen.doc, part.path)
  const style = element && screen.doc.defaultView?.getComputedStyle(element)
  const to = style && replacement(change, style)
  const off = editingOff ?? (part ? cannotEdit(screen, part) : 'This part needs a unique name before you can edit it.') ??
    (!to ? 'This screen overrides the project value. Ask the designer to change it.' :
      lockedStyle((element as HTMLElement).style, change.property) ? 'This style is locked. Ask the designer to change it.' : undefined)
  return <Button size="small" off={off} onPress={() => { if (part && to) onUse(part, to) }}>Use that one</Button>
}

export function CheckPanel({ thing, screen, report, onPick, onAgain, onDismiss, onUse, editingOff, ...requests }: Requests & Change & {
  screen: Shown | undefined
  onDismiss: (stamps: string[]) => void
  thing: CanvasThing; report: Report | undefined; onPick: (row: Row) => void; onAgain: () => void
}) {
  const [asking, ask] = useState<{ key: string; rows: Row[] }>()
  return <div className="canvas-check">
    <h3>{checkLine(report)}</h3>
    <p><Words>{thing.name}</Words>{` · Version ${String(thing.screen?.version)}`}</p>
    {report?.draft && <p>Checking unsaved changes.</p>}
    {!report && <Button onPress={onAgain}>Check again</Button>}
    {!!report?.uncertain.size && <p>Contrast isn’t known for some text.</p>}
    {report && <LongList label="Things to look at" rows={report.rows} first={10} step={15}>
      {(shown) => shown.map((row, i) => <div key={row.id} data-key={row.id}>
        <Button look="plain" onPress={() => { onPick(row) }}>
          <NoteSign number={i + 1} state="open" found="sure" />
          <span><strong><Words>{row.part ? titledPart(row.part) : thing.name}</Words></strong>
            <span><Words>{reason(row.what)}</Words></span>
            {'look' in row.what && <small><Words>{`Now ${row.what.look.actual}`}</Words></small>}<small>{importance(row.what)} · {where(row)}</small>
          </span>
        </Button>
        <div className="canvas-check-actions">
          {screen && 'look' in row.what && <UseStyle {...{ screen, onUse, editingOff }} change={row.what.look} path={row.part?.path} />}
          <Button look="text" size="small" off={requests.off} onPress={() => { ask({ key: report.key, rows: [row] }) }}>Ask for a fix…</Button>
          <Button look="quiet" size="small" off={requests.off} onPress={() => { onDismiss(row.stamps) }}>Not a problem</Button>
        </div>
      </div>)}
    </LongList>}
    {report && report.rows.length > 1 && <Button look="primary" off={requests.off} onPress={() => { ask({ key: report.key, rows: report.rows }) }}>Ask for a fix for all…</Button>}
    {asking && report?.key !== asking.key && <p role="status">The screen changed. Check the findings before asking again.</p>}
    {asking && screen && report?.key === asking.key && <AskFix {...requests} rows={asking.rows} thing={thing} screen={screen} onClose={() => { ask(undefined) }} />}
  </div>
}

export function Locations({ report, screen, at, zoom, selected, width }: {
  selected: string | undefined; width: number
  report: Report; screen: Shown; at: { x: number; y: number }; zoom: number
}) {
  return report.rows.map(({ id, part, widths }, i) => {
    if (!widths.includes(Math.round(width)) || (i >= 10 && (!part || selected !== part.path))) return null
    const box = part && areaOfPart(screen.doc, part.path)
    if (part && !box) return null
    return <span key={id} className="canvas-location" style={{ left: at.x + (box ? box.x + box.w : 0) * zoom, top: at.y + (box?.y ?? 0) * zoom }}>
      <NoteSign number={i + 1} state="open" found="sure" />
    </span>
  })
}
