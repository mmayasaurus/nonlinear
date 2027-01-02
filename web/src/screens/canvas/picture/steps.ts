import type { Area } from '../../../wire/Area.ts'

// What was done to a picture. Its original stays as it came, and these steps are done to it anew each time.
// So everything can be taken back, also after months. They stand in the picture's own shape on the canvas,
// in `customData.touched`: whoever adds a kind of step here gives it a name that no other had.

export type Way = readonly (readonly [number, number])[]
export type Cut = 'circle' | 'rounded' | 'diamond' | 'heart' | 'star'
export type ShapeKind = 'box' | 'ellipse' | 'line' | 'arrow'

/** Places are in pixels of the picture as it is right before the step. */
export type Step =
  /** Quarters of a turn to the right. */
  | { turn: 1 | 3 }
  | { mirror: 'x' | 'y' }
  | { crop: Area }
  | { size: { w: number; h: number } }
  | { cut: Cut }
  | { stroke: { way: Way; width: number; color: string } }
  | { erase: { way: Way; width: number } }
  | { fill: { x: number; y: number; color: string } }
  /** `from` one corner or end `to` the other. */
  | { shape: { kind: ShapeKind; from: readonly [number, number]; to: readonly [number, number]; width: number; color: string; isFull: boolean } }
  | { text: { words: string; x: number; y: number; size: number; color: string } }

export type Filter = 'none' | 'gray' | 'sepia' | 'warm' | 'cool' | 'vivid' | 'faded' | 'negative'
/** How the picture itself looks, below everything that was drawn on it. All from -100 to 100, 0 is as it
    came, and only `strength` and `blur` begin at 0. */
export interface Look {
  filter: Filter
  strength: number
  brightness: number
  contrast: number
  saturation: number
  warmth: number
  blur: number
}
export const plain: Look = { filter: 'none', strength: 100, brightness: 0, contrast: 0, saturation: 0, warmth: 0, blur: 0 }

export interface Touched {
  /** The hash of the original. */
  from: string
  /** The hash of the original without its background, while that is taken out. */
  cut?: string | undefined
  look: Look
  steps: readonly Step[]
}

const kinds: ReadonlySet<string> = new Set(['turn', 'mirror', 'crop', 'size', 'cut', 'stroke', 'erase', 'fill', 'shape', 'text'])

/** What stands in a shape. `null`: this picture was never touched up, or by a newer version with steps
    that this one doesn't know. Then it counts as an original, and nothing of it is written over. */
export function readTouched(customData: unknown): Touched | null {
  const its = (customData as { touched?: Partial<Touched> } | null | undefined)?.touched
  if (typeof its?.from !== 'string' || !Array.isArray(its.steps)) return null
  if (!its.steps.every((step: object) => Object.keys(step).every((kind) => kinds.has(kind)))) return null
  return { from: its.from, ...(typeof its.cut === 'string' && { cut: its.cut }), look: { ...plain, ...its.look }, steps: its.steps }
}

const LINES = 'image/svg+xml'
/** How much bigger than its own size a picture opens here. One that is made of lines has no pixels to keep. */
export const opensAt = (type: string | undefined, { w, h }: { w: number; h: number }) => (type === LINES ? Math.max(1, 1600 / Math.max(w, h)) : 1)

/** Where touching up a picture begins. One that was cropped on the canvas is its whole self, and cropped: also
    if that was done after it was touched up. `type`: of the file that it shows. */
export function startOf(shape: Readonly<Record<string, unknown>>, type: string | undefined): Touched {
  const was = readTouched(shape['customData']) ?? { from: String(shape['fileId']), look: plain, steps: [] }
  const crop = shape['crop'] as Record<'x' | 'y' | 'width' | 'height' | 'naturalWidth' | 'naturalHeight', number> | null | undefined
  if (!crop) return was
  const all = { w: crop.naturalWidth, h: crop.naturalHeight }
  const by = opensAt(type, all)
  return { ...was, steps: [...was.steps, { crop: inside({ x: crop.x * by, y: crop.y * by, w: crop.width * by, h: crop.height * by }, { w: all.w * by, h: all.h * by }) }] }
}

export const isPlain = (look: Look) => (look.filter === 'none' || look.strength === 0) && look.brightness === 0 && look.contrast === 0 && look.saturation === 0 && look.warmth === 0 && look.blur === 0
/** Whether it still is its original. */
export const isUntouched = ({ cut, look, steps }: Touched) => cut === undefined && steps.length === 0 && isPlain(look)

/** How big a picture is after a step. */
export function sizeAfter({ w, h }: { w: number; h: number }, step: Step): { w: number; h: number } {
  if ('turn' in step) return { w: h, h: w }
  if ('crop' in step) return { w: step.crop.w, h: step.crop.h }
  return 'size' in step ? step.size : { w, h }
}

/** The same step for a copy of the picture that is smaller by this. */
export function scaled(step: Step, by: number): Step {
  const at = ([x, y]: readonly [number, number]) => [x * by, y * by] as const
  if ('crop' in step) return { crop: { x: step.crop.x * by, y: step.crop.y * by, w: step.crop.w * by, h: step.crop.h * by } }
  if ('size' in step) return { size: { w: step.size.w * by, h: step.size.h * by } }
  if ('stroke' in step) return { stroke: { ...step.stroke, way: step.stroke.way.map(at), width: step.stroke.width * by } }
  if ('erase' in step) return { erase: { way: step.erase.way.map(at), width: step.erase.width * by } }
  if ('fill' in step) return { fill: { ...step.fill, x: step.fill.x * by, y: step.fill.y * by } }
  if ('shape' in step) return { shape: { ...step.shape, from: at(step.shape.from), to: at(step.shape.to), width: step.shape.width * by } }
  if ('text' in step) return { text: { ...step.text, x: step.text.x * by, y: step.text.y * by, size: step.text.size * by } }
  return step
}

/** An area inside of the picture, in whole pixels, and at least one of them. */
export function inside({ x, y, w, h }: Area, of: { w: number; h: number }): Area {
  const [left, top] = [Math.min(of.w - 1, Math.max(0, Math.round(x))), Math.min(of.h - 1, Math.max(0, Math.round(y)))]
  return { x: left, y: top, w: Math.max(1, Math.min(of.w, Math.round(x + w)) - left), h: Math.max(1, Math.min(of.h, Math.round(y + h)) - top) }
}
/** The biggest area of this shape in the middle of a picture. `ratio` is its width by its height. */
export function middleOf({ w, h }: { w: number; h: number }, ratio: number): Area {
  const wide = Math.min(w, h * ratio)
  return inside({ x: (w - wide) / 2, y: (h - wide / ratio) / 2, w: wide, h: wide / ratio }, { w, h })
}
