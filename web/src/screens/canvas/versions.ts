import type { CanvasRow } from '../../wire/CanvasRow.ts'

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

/** Beside the name of a screen: what was picked, in words. */
export const pickedSaid = (isPicked: boolean, canvas: CanvasRow): string => {
  if (!isPicked || !canvas.picked) return ''
  const version = canvas.picked.kept?.version
  if (canvas.picked_now?.changed === true && version !== undefined && version !== canvas.picked_now.version) return `, version ${String(version)} picked`
  return canvas.picked.kept ? ', picked' : ', picked, version unknown'
}
