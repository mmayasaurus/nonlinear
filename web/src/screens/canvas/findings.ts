import type { CanvasNote } from '../../parts/notes/said.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ScreenFault } from '../../wire/ScreenFault.ts'
import type { ScreenFinding } from '../../wire/ScreenFinding.ts'
import type { Preview } from './hand.ts'
import type { checkScreen } from './measure.ts'

export interface Row extends ScreenFinding { id: string; widths: number[]; stamps: string[]; missing: string | undefined; marker?: string | undefined }
export type Layout = Awaited<ReturnType<typeof checkScreen>>
export interface Report {
  key: string
  draft: Preview | null
  rows: Row[]
  layouts: Layout[]
  agentVersion: number
  unknown: boolean
}

export function kind(what: ScreenFault) {
  if ('look' in what) return 'look-' + what.look.property
  if ('overflow' in what) return 'overflow-' + what.overflow.side
  if ('cut_off' in what) return 'cut-' + what.cut_off.side
  return Object.keys(what)[0] ?? ''
}

/** Keep separate occurrences on a part, but count the same problem at several widths once. */
export function together(layouts: Layout[], hidden: ReadonlySet<string>) {
  const rows = new Map<string, Row>()
  for (const { measured: { findings, width }, stamps, sources, missing, markers } of layouts) {
    const seen = new Map<string, number>()
    for (const [i, one] of findings.entries()) {
      const place = JSON.stringify([sources[i], one.part?.path, kind(one.what), 'look' in one.what ? one.what.look : null])
      const index = seen.get(place) ?? 0
      seen.set(place, index + 1)
      const id = place + String(index)
      const was = rows.get(id)
      const stamp = stamps[i] ?? ''
      if (hidden.has(stamp)) continue
      if (was) {
        if ('contrast' in one.what && 'contrast' in was.what && one.what.contrast.is < was.what.contrast.is) was.what = one.what
        was.widths.push(width)
        was.stamps.push(stamp)
      } else rows.set(id, { ...one, id, missing: missing.get(i), marker: markers.get(i), widths: [width], stamps: [stamp] })
    }
  }
  return [...rows.values()].sort((a, b) => importance(a.what).localeCompare(importance(b.what)))
}

export function importance(what: ScreenFault) {
  if ('link' in what || 'cut_off' in what || ('contrast' in what && what.contrast.is < 2)) return 'Check first'
  return 'Worth a look'
}

// Changing the direction of clipping still leaves the words cut off.
const checkOf = (finding: string) => finding.startsWith('cut-') ? 'cut' : finding

/** Only a new measured version can show a request as done. Inspect the underlying
    measurements, including those the owner has put away. */
export function checkedNotes(notes: readonly CanvasNote[], places: readonly { thing: CanvasThing }[], reports: ReadonlyMap<string, Report>) {
  if (!notes.some((note) => note.pin.canvas.spot.on[0]?.preview?.finding)) return notes
  return notes.map((note): CanvasNote => {
    const [on] = note.pin.canvas.spot.on
    const preview = on?.preview
    if (!on || !preview?.finding || note.author !== 'owner' || note.state === 'settled') return note
    const open: CanvasNote = note.state === 'open' ? note : { ...note, state: 'open' }
    const thing = places.find(({ thing }) => thing.n === on.thing)?.thing
    const report = thing && reports.get(thing.id)
    if (!report || !thing.screen) return open
    if (report.draft) return open
    if (note.found !== 'sure' || thing.screen.version <= preview.version ||
      (preview.rejected_through !== undefined && report.agentVersion <= preview.rejected_through)) return open
    const check = checkOf(preview.finding)
    const path = on.part?.path
    if (on.part ? on.html !== thing.screen.html : !check.startsWith('overflow-')) return open
    for (const width of new Set([preview.width, ...preview.widths ?? []])) {
      const layout = report.layouts.find(({ measured }) => measured.width === width)
      if (!layout || layout.measured.version !== thing.screen.version || layout.measured.dark !== preview.dark || layout.appearance !== preview.look) return open
      if (path !== undefined) {
        const tested = layout.tested.get(path)
        if (!tested?.has(check) || (check === 'overlap' && tested.has('overlap-partner'))) return open
      }
      if (check === 'contrast' && layout.uncertain.has(path)) return open
      if (layout.measured.findings.some(({ part, what }) => part?.path === path && checkOf(kind(what)) === check)) return open
    }
    return { ...note, state: 'did' }
  })
}
