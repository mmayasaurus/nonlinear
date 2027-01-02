import { inDark } from './look-values.ts'
import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { CanvasRow } from '../../wire/CanvasRow.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { CanvasView } from '../../wire/CanvasView.ts'
import type { PickedAs } from '../../wire/PickedAs.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenView } from '../../wire/ScreenView.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'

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

/** What was picked, out of the canvas of that change: the screen as big and in the mode in which it was picked, because
    an older version of it can have been. What lies on it stays as it was, and so does all of a drawing. */
export const asPicked = (things: readonly CanvasThing[], picked: number, kept: PickedAs | undefined): readonly CanvasThing[] => things.map((thing) => {
  if (thing.n !== picked || kept?.version === undefined) return thing
  const { size: [width, height], dark } = kept
  const body = thing.body as { customData?: Record<string, JsonValue> }
  return { ...thing, body: { ...body, width, height, customData: { ...body.customData, dark } } }
})

interface Draws {
  getScreen: (thing: number, options: { version: number }) => Promise<ScreenView>
  getCanvas: (change: number) => Promise<CanvasView>
  drawScreen: (view: ScreenView, kept: PickedAs) => Promise<Blob>
  /** One thing with all that lies on it, out of these. */
  drawThings: (things: readonly CanvasThing[], id: string) => Promise<Blob>
}
/** The picture of what was picked, or why there is none. Another one never takes its place. */
export async function pictureOfPick({ thing, kept }: CanvasPick, { getScreen, getCanvas, drawScreen, drawThings }: Draws): Promise<{ picture: Blob } | { why: string }> {
  if (!kept) return { why: 'This pick doesn’t say which version it was. To include the picture and files, clear it and pick the design again.' }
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

/** So many of a kind stand in the text of an issue. The brief says how to read the others. */
const NAMED = 60

/** The styles of a project in the mode that was picked, a line for each kind. */
export function stylesSaid(look: ProjectLook, dark: boolean): string[] {
  const line = (title: string, all: readonly (readonly [string, string])[]) => (all.length === 0 ? [] : [`- ${title}: ${all.slice(0, NAMED).map(([name, value]) => value ? `${name} ${value}` : name).join(', ')}${all.length > NAMED ? `, and ${String(all.length - NAMED)} more` : ''}`])
  const values = (all: ProjectLook['sizes']) => all.map((one) => [one.name, inDark(one, dark)] as const)
  return [
    ...line('Colors', look.colors.map((one) => [one.name, dark && one.dark ? one.dark : one.light])),
    ...line('Fonts', values(look.fonts)), ...line('Text sizes', values(look.sizes)), ...line('Corners', values(look.corners)),
    ...line('Spacing', values(look.spacing ?? [])), ...line('Shadows', values(look.shadows ?? [])),
    ...line('Logos', (look.logos ?? []).map((one) => [one.name, `var(--logo-${one.name})`])),
    ...line('HTML parts', (look.parts ?? []).map((one) => [one.name, ''])),
  ]
}

/** What to know before an issue is made of a pick: the canvas shows something else by now, and the issue gets what was
    picked. Nothing if it is still the same. */
export function sinceSaid({ picked, picked_now: now }: Pick<CanvasRow, 'picked' | 'picked_now'>): string | undefined {
  if (!picked?.kept || !now?.changed) return undefined
  const { version } = picked.kept
  const gets = version === undefined ? 'The issue gets the design as you picked it.' : `The issue gets version ${String(version)}.`
  if (now.gone) return `Your chosen design was removed from the canvas. ${gets}`
  const shows = now.version === null || now.version === version ? '' : ` The canvas now shows version ${String(now.version)}.`
  return `Changed since you picked it.${shows} ${gets}`
}

/** What an issue says of the design that it is about. `withStyles`: unless they go along as a file. */
export function designSaid({ name, why, kept }: CanvasPick, canvas: { id: number; title: string }, withStyles = true): string {
  const how = !kept ? '' : `, ${kept.version === undefined ? '' : `version ${String(kept.version)}, `}${kept.size.join(' × ')}${kept.version === undefined ? '' : ` in ${kept.dark ? 'dark' : 'light'} mode`},`
  const styles = withStyles && kept?.look ? stylesSaid(kept.look, kept.dark) : []
  return [why, `Build “${name}”${how} from canvas ${String(canvas.id)}, “${canvas.title}”.`, styles.length === 0 ? '' : `Its styles:\n\n${styles.join('\n')}`].filter(Boolean).join('\n\n')
}
