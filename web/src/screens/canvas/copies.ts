import type { Shape } from './sync.ts'

/** The same shapes once more, with IDs of their own: a copy on this canvas, or a drawing from a file.
    With the old IDs they would take the place of the first ones. What belongs together stays together.
    `keeps`: whether a copy may still belong to something that isn't copied, as a box on a screen
    does. A drawing from elsewhere may not, because nothing here is what it names. */
export function anew(shapes: readonly Shape[], by: { x: number; y: number }, keeps: boolean): Record<string, unknown>[] {
  const names = new Map(shapes.map(({ id }) => [id, crypto.randomUUID() as string]))
  const groups = new Map<string, string>()
  const groupOf = (id: string) => {
    const its = groups.get(id) ?? crypto.randomUUID()
    groups.set(id, its)
    return its
  }
  const nameOf = (id: unknown) => (typeof id === 'string' ? (names.get(id) ?? (keeps ? id : null)) : null)
  const end = (binding: unknown) => {
    const id = nameOf((binding as { elementId?: unknown } | null | undefined)?.elementId)
    return id === null ? null : { ...(binding as object), elementId: id }
  }
  return shapes.map((shape) => ({
    ...structuredClone(shape), id: names.get(shape.id), index: null, version: 1,
    x: Number(shape['x']) + by.x, y: Number(shape['y']) + by.y,
    groupIds: ((shape['groupIds'] as string[] | undefined) ?? []).map(groupOf),
    frameId: nameOf(shape['frameId']),
    ...('containerId' in shape && { containerId: nameOf(shape['containerId']) }),
    ...('startBinding' in shape && { startBinding: end(shape['startBinding']) }),
    ...('endBinding' in shape && { endBinding: end(shape['endBinding']) }),
    // An arrow that isn't copied leads to the first one, and not to its copy.
    boundElements: ((shape['boundElements'] as { id: string }[] | null | undefined) ?? []).flatMap((one) => (names.has(one.id) ? [{ ...one, id: names.get(one.id) }] : [])),
  }))
}
