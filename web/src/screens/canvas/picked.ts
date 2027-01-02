import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import type { PickedAs } from '../../wire/PickedAs.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'

// What is picked is what somebody sees, and whoever gets it later gets exactly that: never what the canvas shows by now.

export type ToPick = Pick<PickedAs, 'version' | 'size' | 'dark' | 'look'>

export const sameDesign = (a: ToPick, b: ToPick): boolean =>
  a.version === b.version && a.size.join() === b.size.join() && a.dark === b.dark
  && JSON.stringify(a.look ?? null) === JSON.stringify(b.look ?? null)

/** Whether exactly this was picked: that version, as big, in that mode and with those styles. Only then “Picked” may
    stand beside what is shown. */
export const isAsPicked = (picked: CanvasPick | null | undefined, thing: number, as: ToPick): boolean =>
  picked?.thing === thing && picked.kept !== undefined && sameDesign(picked.kept, as)

/** Why this can't be picked yet. Nobody picks what isn't in front of them. */
export function whyNoPick({ screen }: CanvasThing, shown: { html: number } | undefined, isBroken: boolean, isEdited: boolean): string | undefined {
  if (!screen) return undefined
  if (screen.html === null) return 'This screen is still empty.'
  if (isBroken) return 'This version didn’t load. Try again first.'
  if (isEdited) return 'Save or undo your edits to this screen first.'
  return shown?.html === screen.html ? undefined : 'This version is still loading.'
}

interface Draws {
  getScreen: (thing: number, options: { version: number }) => Promise<ScreenView>
  getCanvas: (change: number) => Promise<CanvasView>
  drawScreen: (view: ScreenView, kept: PickedAs) => Promise<Blob>
  /** One thing with all that lies on it, out of these. */
  drawThings: (things: readonly CanvasThing[], id: string) => Promise<Blob>
}
/** The picture of what was picked, or why there is none. Another one never takes its place. */
export async function pictureOfPick({ thing, kept }: CanvasPick, { getScreen, getCanvas, drawScreen, drawThings }: Draws): Promise<{ picture: Blob } | { why: string }> {
  if (!kept) return { why: 'The version wasn’t saved when this design was picked.' }
  try {
    if (kept.version !== undefined) {
      const view = await getScreen(thing, { version: kept.version })
      if (view.version === kept.version) return { picture: await drawScreen(view, kept) }
    } else {
      const { things } = await getCanvas(kept.change)
      const one = things.find(({ n }) => n === thing)
      if (one) return { picture: await drawThings(things, one.id) }
    }
  } catch {
    // What to do about it is the same for each of them, and is said below.
  }
  return { why: 'The design couldn’t be drawn as it was when it was picked.' }
}

/** The styles of a project in the mode that was picked, a line for each kind. */
export function stylesSaid(look: ProjectLook, dark: boolean): string[] {
  const line = (title: string, all: readonly (readonly [string, string])[]) => (all.length === 0 ? [] : [`- ${title}: ${all.map(([name, value]) => `${name} ${value}`).join(', ')}`])
  const values = (all: ProjectLook['sizes']) => all.map(({ name, value }) => [name, value] as const)
  return [
    ...line('Colors', look.colors.map((one) => [one.name, dark ? one.dark : one.light])),
    ...line('Fonts', values(look.fonts)), ...line('Text sizes', values(look.sizes)), ...line('Corners', values(look.corners)),
  ]
}

/** What an issue says of the design that it is about. */
export function designSaid({ name, why, kept }: CanvasPick, canvas: { id: number; title: string }): string {
  const how = !kept ? '' : `, ${kept.version === undefined ? '' : `version ${String(kept.version)}, `}${kept.size.join(' × ')}${kept.version === undefined ? '' : ` in ${kept.dark ? 'dark' : 'light'} mode`},`
  const styles = kept?.look ? stylesSaid(kept.look, kept.dark) : []
  return [why, `The design is “${name}”${how} on canvas ${String(canvas.id)}, “${canvas.title}”.`, styles.length === 0 ? '' : `Its styles:\n\n${styles.join('\n')}`].filter(Boolean).join('\n\n')
}
