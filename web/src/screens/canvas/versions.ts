import type { CanvasChange } from '../../wire/CanvasChange.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import type { ScreenVersion } from '../../wire/ScreenVersion.ts'
import type { StoodAs } from '../../wire/StoodAs.ts'
import type { Comparing, Said, ScreenSide } from './compare.tsx'

// What the owner calls the versions of a screen. A name and a star stand in the shape of the screen, so
// history and undo are those of the drawing, and a deleted screen keeps them for when it comes back.

export interface VersionMark {
  name?: string
  star?: boolean
}
type Marks = Readonly<Record<string, VersionMark>>

/** `custom`: the `customData` of a shape. */
export function versionMarks(custom: unknown): Marks {
  const its = typeof custom === 'object' && custom !== null && 'versions' in custom ? custom.versions : undefined
  if (typeof its !== 'object' || its === null || Array.isArray(its)) return {}
  return Object.fromEntries(Object.entries(its as Record<string, unknown>).flatMap(([version, mark]) => {
    if (typeof mark !== 'object' || mark === null) return []
    const { name, star } = mark as { name?: unknown; star?: unknown }
    return [[version, { ...(typeof name === 'string' && name.trim() !== '' && { name: name.trim() }), ...(star === true && { star: true }) }]]
  }))
}

/** The `customData` with another mark at one version. An empty one goes away. */
export function withMark(custom: unknown, version: number, mark: VersionMark): Record<string, unknown> {
  const all: Record<string, VersionMark> = { ...versionMarks(custom) }
  const name = mark.name?.trim() ?? ''
  const next = Object.entries(all).filter(([one]) => one !== String(version))
  if (name !== '' || mark.star) next.push([String(version), { ...(name !== '' && { name }), ...(mark.star && { star: true }) }])
  return { ...(custom as object | undefined), versions: Object.fromEntries(next) }
}

/** "Version 2", or "Version 2 · Before the big buttons". */
export const versionSaid = (version: number, marks: Marks) => {
  const name = marks[String(version)]?.name
  return name === undefined ? `Version ${String(version)}` : `Version ${String(version)} · ${name}`
}

/** How a frame stands there, as the core says it (`stands`): in whole pixels, and never less than none. */
export function standsAs({ width, height, customData }: { width?: unknown; height?: unknown; customData?: unknown }): StoodAs | undefined {
  const side = (of: number) => Math.min(0xffffffff, Math.max(0, Math.round(of)))
  return typeof width === 'number' && typeof height === 'number'
    ? { size: [side(width), side(height)], dark: typeof customData === 'object' && customData !== null && 'dark' in customData && customData.dark === true } : undefined
}

/** Beside the name of a screen: what was picked, in words. */
export const pickedSaid = (isPicked: boolean, canvas: CanvasRow, acknowledged = false): string => {
  if (!isPicked || !canvas.picked) return ''
  const version = canvas.picked.kept?.version
  if (canvas.picked_now?.changed === true && version !== undefined && (acknowledged || version !== canvas.picked_now.version)) return `, version ${String(version)} picked`
  if (!canvas.picked.kept) return ', picked, version unknown'
  return canvas.picked_now?.changed === true ? ', changed since you picked it' : ', picked'
}

/** A name goes out of the draft only once it is saved. Until then the words stay where they were typed. */
export async function keepName(save: (name: string) => Promise<unknown>, text: string, putAway: (text: string) => void): Promise<void> {
  await save(text.trim())
  putAway(text)
}

/** What one change did, by what stood there right before and right after it. The version before another one
    in the list can have been undone by then. */
export function shownChange(change: CanvasChange, before: CanvasView, after: CanvasView, said: Said | undefined): Comparing {
  const [n] = change.things
  const at = ({ things }: CanvasView): ScreenSide | undefined => {
    const its = things.find((one) => one.n === n)
    if (!its?.screen?.version) return undefined
    // How the frame stood at that change, and not as it stands today.
    const stood = standsAs(its.body as object)
    return { thing: its.n, version: its.screen.version, ...(stood && { stood }) }
  }
  const [was, is] = [at(before), at(after)]
  return change.things.length === 1 && was && is && was.version !== is.version
    ? { what: 'screens', from: was, to: is, said }
    : { what: 'canvas', from: change.n - 1, to: change.n, only: change.things, said }
}

/** Beside the version that came back, by the number that the server gave it. */
export const afterRestoring = (from: ScreenSide, saved: { version: number }): { from: ScreenSide; to: ScreenSide } =>
  ({ from: { thing: from.thing, version: from.version }, to: { thing: from.thing, version: saved.version } })

/** What can be put in the place of the version on the canvas, by the last one that somebody saw there.
    `show`: nobody has seen that one yet, so it has to stand at the right first. */
export function canRestore(from: ScreenSide, to: ScreenSide, current: number | undefined): { seen: number } | { show: number } | undefined {
  if (from.thing !== to.thing || current === undefined || from.version === current) return undefined
  return to.version === current ? { seen: current } : { show: current }
}

/** Each answer has the list of its moment, and versions are only ever added. So the longest is the newest. */
export const newestList = (lists: readonly (readonly ScreenVersion[] | undefined)[]): readonly ScreenVersion[] =>
  lists.reduce<readonly ScreenVersion[]>((best, one) => (one && one.length > best.length ? one : best), [])
