import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { useNextLine } from '../../parts/lines.ts'
import { toast } from '../../parts/toast.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import type { On } from '../../wire/On.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { AskWhom, type Askable } from './talk.tsx'
import { Button } from '../../parts/button.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { NoteSign } from '../../parts/notes/notes.tsx'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import { widths, areaOfPart, elementOf, uniqueNames } from './frames.ts'
import { importance, kind, together, type Layout, type Report, type Row } from './findings.ts'
import type { ScreenFault } from '../../wire/ScreenFault.ts'
import { counted } from '../said/said.ts'
import { titledPart, type targetsOf } from './called.ts'
import { placeOf, within } from './marks.ts'
import { checkScreen, putAway } from './measure.ts'
import { isDark } from './screen-picture.ts'
import { cannotEdit, lockedStyle, preview, type Preview } from './hand.ts'
import { replacement, type Suggestion } from './project-styles.ts'
import type { PartTo } from '../../wire/PartTo.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import type { Shown } from './screens.tsx'
import type { Shape } from './sync.ts'
import './check.css'

type Targets = ReturnType<typeof targetsOf>
type Place = { thing: CanvasThing; shape: Shape }

type Status = 'checking' | 'failed'

export function checkLine(report: Report | undefined, status?: Status) {
  if (status === 'checking') return 'Checking…'
  if (status === 'failed') return 'Couldn’t check this screen'
  if (!report) return 'Not checked yet'
  if (!report.rows.length && report.unknown) return 'Couldn’t check all text contrast'
  return counted(report.rows.length, 'finding')
}

export function handoff(things: readonly CanvasThing[], reports: ReadonlyMap<string, Report>, status: ReadonlyMap<string, Status>, ids: readonly string[] | null) {
  const screens = things.filter(({ id, screen }) => typeof screen?.html === 'number' && (ids === null || ids.includes(id)))
  if (screens.length === 0) return undefined
  const known = screens.flatMap(({ id }) => {
    const report = reports.get(id)
    return report && !report.draft ? [report] : []
  })
  const pending = screens.some(({ id }) => status.get(id) === 'failed') ? 'failed' :
    screens.some(({ id }) => status.get(id) === 'checking') ? 'checking' : undefined
  if (!known.length) return checkLine(undefined, pending)
  const count = known.reduce((sum, one) => sum + one.rows.length, 0)
  const partial = pending === 'failed' ? 'Couldn’t check some screens.' : pending === 'checking' ? 'Checking the rest…' :
    known.length < screens.length ? 'Some screens haven’t been checked yet.' :
    known.some((one) => one.unknown) ? 'Couldn’t check all text contrast.' : ''
  return [`${counted(count, 'finding')}.`, partial].filter(Boolean).join(' ')
}

function reason(what: ScreenFault) {
  if ('look' in what) {
    const { property, name, expected } = what.look
    if (property === 'font-family') return `This font isn’t in the project’s styles. Try “${name}” (${expected}).`
    const which = property === 'font-size' ? 'text size' : property === 'color' ? 'text color' : property === 'background' ? 'background color' : property === 'border-radius' ? 'corner radius' : property
    return `This ${which} isn’t in the project’s styles. The closest match is “${name}” (${expected}).`
  }
  if ('contrast' in what) return 'The text doesn’t stand out enough against the background.'
  if ('cut_off' in what) return 'Part of this is cut off.'
  if ('overflow' in what) return what.overflow.side === 'width' ? 'Content extends beyond the screen’s edge.' : 'Content extends below the screen.'
  if ('small' in what) return 'Too small to tap comfortably.'
  if ('link' in what) return 'This link leads nowhere.'
  if ('picture' in what) return 'This picture has no description.'
  return 'Two parts overlap here.'
}

function where(row: Row) {
  return row.widths.map((width) => widths.find(({ w }) => w === width)?.name ?? `${String(width)} px`).join(', ')
}

/** Keep results only for the layout that produced them. Panning and zooming do not change it. */
export function useChecks(places: readonly Place[], screens: ReadonlyMap<string, Shown>, targets: Targets, look: ProjectLook | null, editing: Preview | null, broken: ReadonlyMap<string, string>) {
  const [all, setAll] = useState(new Map<string, Report | { key: string; draft: Preview | null }>())
  const [tries, setTries] = useState(new Map<string, number>())
  const again = (id: string) => { setTries((was) => new Map(was).set(id, (was.get(id) ?? 0) + 1)) }
  const reports = new Map<string, Report>()
  const status = new Map<string, Status>()
  const appearance = JSON.stringify(look)
  const checks = places.map(({ thing, shape }) => {
    const id = thing.id
    const screen = screens.get(id)
    if (!screen || screen.html !== thing.screen?.html || screen.draft !== (editing?.thing === thing.n ? editing : null)) {
      if (typeof thing.screen?.html === 'number') status.set(id, broken.has(id) ? 'failed' : 'checking')
      return null
    }
    const { w, h } = placeOf(shape)
    const dark = isDark(shape)
    // Play cares only whether each destination on this screen has a unique target.
    const key = JSON.stringify([screen.html, dark, w, h, appearance, screen.links.map((name) => !!targets.get(name)), tries.get(id)])
    const saved = all.get(id)
    if (saved?.key !== key || saved.draft !== screen.draft) status.set(id, 'checking')
    else if (!('layouts' in saved)) status.set(id, 'failed')
    else {
      const hidden = new Set(putAway(shape))
      reports.set(id, hidden.size === 0 ? saved : { ...saved, rows: together(saved.layouts, hidden) })
    }
    return <Measure key={id} layout={key} {...{ screen, w, h, dark, targets, look }}
      onResult={(report) => { setAll((was) => new Map(was).set(id, report ?? { key, draft: screen.draft })) }} />
  })
  return { reports, checks, status, again, tries }
}

function Measure({ layout, screen, w, h, dark, targets, look, onResult }: {
  layout: string; screen: Shown; w: number; h: number; dark: boolean; targets: Targets
  look: ProjectLook | null; onResult: (report: Report | null) => void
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
      const agentVersion = screen.view.versions.findLast((one) => one.version <= screen.view.version && one.by !== 'owner')?.version ?? 0
      if (!signal.aborted) onResult({ key: layout, draft, rows: together(layouts, new Set()), layouts, agentVersion,
        unknown: layouts.some((one) => one.measured.unknown > 0) })
    }
    read().catch(() => { if (!signal.aborted) onResult(null) })
  })
  useEffect(() => {
    const stop = new AbortController()
    const begin = setTimeout(() => { start(stop.signal) }, 150)
    return () => { clearTimeout(begin); stop.abort() }
  }, [layout, screen.draft])
  return null
}

export interface FixRequest {
  key: string
  id: string
  maker: string | null | undefined
  notes: { id: string; on: On; body: string; label: string }[]
}

/** Freeze the exact list and locations before the first send. A data-name from
    the screen is descriptive text only when the server could not follow it. */
function requestFor(thing: CanvasThing, screen: Shown, report: Report, rows: Row[]): FixRequest {
  const names = uniqueNames(screen.doc)
  const notes = rows.map((row) => {
    const width = row.widths[0] ?? 0
    const layout = report.layouts.find((one) => one.measured.width === width)
    const part = row.part
    const ambiguous = part?.name && (!names.get(part.name) || names.get(part.name) !== elementOf(screen.doc, part.path))
    const whereOnScreen = ambiguous ? within(part.at, { x: 0, y: 0, w: width, h: layout?.measured.height ?? 0 }) : null
    const on: On = {
      thing: thing.n, html: screen.html, within: whereOnScreen ?? { x: 0, y: 0, w: 1, h: 1 },
      preview: { width, widths: row.widths, version: screen.view.version, finding: kind(row.what),
        ...(layout && { dark: layout.measured.dark, look: layout.appearance }) },
      ...(part && !ambiguous && { part }),
    }
    const name = ambiguous ? part.name : row.missing
    const label = name ? `Part name: ${JSON.stringify(name)}. ` : ''
    return { id: row.id, on, body: `${label}${reason(row.what)} (${where(row)})`, label: part ? titledPart(part) : name ?? thing.name }
  })
  return { key: report.key, id: thing.id, notes, maker: screen.view.by ?? thing.screen?.by }
}

export function AskFix({ request, onClose, askable, people, off, onNote, stale }: {
  request: FixRequest; onClose: () => void; stale: boolean
  askable: readonly Askable[]
  people: People
  off: string | undefined
  onNote: (on: On, body: string, who: string) => Promise<unknown>
}) {
  const { notes, maker } = request
  const [who, choose] = useState(askable.find(({ name }) => name === maker)?.name ?? null)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('fix')
  const [sent, setSent] = useState(0)
  const active = useRef(false)
  useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const close = () => { if (!isSending) onClose() }
  const submit = () => {
    if (!who || stale || off !== undefined) return
    send('fix', async () => {
      let done = sent
      try {
        for (const { on, body } of notes.slice(sent)) {
          if (!active.current) throw new Error('The canvas closed.')
          await onNote(on, body, who)
          setSent(++done)
        }
      } catch (error) {
        if (!active.current) toast({ text: `${counted(done, 'note')} sent. ${counted(notes.length - done, 'note')} not sent. Reopen the canvas to check the list.`, wrong: true, stays: true })
        throw error
      }
    }, onClose)
  }
  return <Dialog isOpen stays={isSending} title="Ask for a fix" width={420} onClose={close} actions={<>
    <Button isDisabled={isSending} onPress={close}>{problem ? 'Close' : 'Cancel'}</Button>
    <Button look="primary" isPending={isSending} off={off} isDisabled={stale || !askable.some(({ name }) => name === who)} onPress={submit}>
      {notes.length === 1 ? 'Send note' : `Send ${counted(notes.length - sent, 'note')}`}
    </Button>
  </>}>
    <div className="canvas-form">
      {!problem && sent === 0 && <p><Words>{notes.length === 1 && notes[0] ? notes[0].body : `You’ll send ${String(notes.length)} notes, one at the location of each finding.`}</Words></p>}
      {askable.length === 0 ? <p>Add an agent in Crew and accounts first.</p> : <AskWhom label="Send to" {...{ askable, people }} value={who} onChange={choose} />}
      {(sent > 0 || problem) && <p role="status">{counted(sent, 'note')} sent.</p>}
      {stale && !isSending && <p role="status">The screen changed. Close this dialog and review the findings again.</p>}
      {problem && <>
        <p>{counted(notes.length - sent, 'note')} not sent.</p>
        <LongList label="Notes not sent" rows={notes.slice(sent)} first={10} step={15}>
          {(shown) => shown.map((one) => <p key={one.id} data-key={one.id}><Words>{`${one.label}. ${one.body}`}</Words></p>)}
        </LongList>
      </>}
      <Problem>{problem}</Problem>
    </div>
  </Dialog>
}

interface Change {
  onUse: (part: ScreenPart, to: PartTo) => void
  editingOff: string | undefined
}

function UseStyle({ change, screen, path, onUse, editingOff, finding }: Change & {
  finding: string
  change: Suggestion; screen: Shown; path: string | undefined
}) {
  const part = path === undefined ? undefined : screen.parts.get(path)
  const element = part && elementOf(screen.doc, part.path)
  const style = element && screen.doc.defaultView?.getComputedStyle(element)
  const to = style && replacement(change, style)
  const off = editingOff ?? (part ? cannotEdit(screen, part) : 'This part needs a unique name before you can edit it.') ??
    (!to ? 'This screen uses its own style. Ask the designer to change it.' :
      lockedStyle((element as HTMLElement).style, change.property) ? 'This style is locked. Ask the designer to change it.' : undefined)
  return <Button size="small" label={`Use suggested style for ${finding}`} off={off} onPress={() => { if (off === undefined && part && to) onUse(part, to) }}>Use suggested style</Button>
}

export function CheckPanel({ thing, screen, report, onPick, onAgain, onDismiss, onUse, editingOff, off, onAsk, status }: Change & {
  status: Status | undefined
  off: string | undefined
  onAsk: (request: FixRequest) => void
  screen: Shown | undefined
  onDismiss: (stamps: string[]) => void
  thing: CanvasThing; report: Report | undefined; onPick: (row: Row) => void; onAgain: () => void
}) {
  const list = useNextLine()
  return <div className="canvas-check" ref={list} tabIndex={-1}>
    <h3 aria-live="polite">{checkLine(report, status)}</h3>
    <p><Words>{thing.name}</Words>{` · Version ${String(thing.screen?.version)}`}</p>
    {report?.draft && <p>These results include unsaved changes.</p>}
    {!report && status !== 'checking' && <Button onPress={onAgain}>Check again</Button>}
    {report?.unknown && report.rows.length > 0 && <p>Nonlinear couldn’t measure the contrast of some text.</p>}
    {report && <LongList label="Findings" rows={report.rows} first={10} step={15}>
      {(shown) => shown.map((row, i) => {
        const title = row.part ? titledPart(row.part) : row.missing ?? thing.name
        const why = reason(row.what)
        const finding = `finding ${String(i + 1)}, ${title}. ${why}`
        return <div key={row.id} data-key={row.id}>
          <Button look="plain" onPress={() => { onPick(row) }}>
            <NoteSign number={i + 1} state="open" found="sure" />
            <span><strong><Words>{title}</Words></strong>
              <span><Words>{why}</Words></span>
              {'look' in row.what && <small><Words>{`Current value: ${row.what.look.actual}`}</Words></small>}<small>{importance(row.what)} · {where(row)}</small>
            </span>
          </Button>
          <div className="canvas-check-actions">
            {screen && 'look' in row.what && <UseStyle {...{ screen, onUse, editingOff, finding }} change={row.what.look} path={row.part?.path} />}
            <Button look="text" size="small" label={`Ask for a fix… ${finding}`} off={off} onPress={() => { if (off === undefined && screen) onAsk(requestFor(thing, screen, report, [row])) }}>Ask for a fix…</Button>
            <Button look="quiet" size="small" label={`Not a problem, ${finding}`} off={off} onPress={() => { if (off === undefined) onDismiss(row.stamps) }}>Not a problem</Button>
          </div>
        </div>
      })}
    </LongList>}
    {report && report.rows.length > 1 && <Button look="primary" off={off} onPress={() => { if (off === undefined && screen) onAsk(requestFor(thing, screen, report, report.rows)) }}>Ask to fix all…</Button>}
  </div>
}

export function Locations({ report, screen, at, zoom, selected, width }: {
  selected: string | undefined; width: number
  report: Report; screen: Shown; at: { x: number; y: number }; zoom: number
}) {
  return report.rows.map(({ id, part, widths, marker }, i) => {
    if (!widths.includes(Math.round(width)) || (i >= 10 && (!part || selected !== part.path))) return null
    const path = part?.path ?? marker
    if (path === undefined) return null
    const box = areaOfPart(screen.doc, path)
    if (!box) return null
    return <span key={id} className="canvas-location" style={{ left: at.x + (box.x + box.w) * zoom, top: at.y + box.y * zoom }}>
      <NoteSign number={i + 1} state="open" found="sure" />
    </span>
  })
}
