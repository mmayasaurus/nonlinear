import type { CanvasStep } from '../../wire/CanvasStep.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { counted } from '../said/said.ts'

// What a thing on a canvas is called, and what a change of the owner's is called in the list of changes.

const kinds: Record<string, string> = {
  rectangle: 'box', ellipse: 'circle', diamond: 'diamond', text: 'text', line: 'line', arrow: 'arrow', frame: 'frame', freedraw: 'drawing', image: 'picture',
}
const drew: Record<string, string> = {
  rectangle: 'Drew a box', ellipse: 'Drew a circle', diamond: 'Drew a diamond', text: 'Added text', line: 'Drew a line', arrow: 'Drew an arrow', frame: 'Added a frame', freedraw: 'Drew by hand', image: 'Added a picture',
}

const bodyOf = ({ body }: CanvasThing) => (typeof body === 'object' && body !== null && !Array.isArray(body) ? body : {})
const cut = (text: string, most = 60) => {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > most ? `${line.slice(0, most - 1).trimEnd()}…` : line
}

/** What it says: its own words, or those that an agent wrote into it. */
export function wordsOf(thing: CanvasThing): string {
  const { text, label } = bodyOf(thing)
  const inside = typeof label === 'object' && label !== null && !Array.isArray(label) ? label['text'] : label
  return [text, inside].find((one) => typeof one === 'string' && one.trim() !== '') as string | undefined ?? ''
}
export const typeOf = (thing: CanvasThing): string => {
  const { type } = bodyOf(thing)
  return typeof type === 'string' ? type : ''
}
export const kindOf = (thing: CanvasThing): string => kinds[typeOf(thing)] ?? 'shape'

/** Its name, else what it says, else what it is. `inside`: the words of a box that are a thing of their own. */
export function nameOf(thing: CanvasThing, inside = ''): { name: string; isNamed: boolean } {
  if (thing.name.trim() !== '') return { name: cut(thing.name), isNamed: true }
  const words = wordsOf(thing) || inside
  if (words !== '') return { name: `“${cut(words)}”`, isNamed: true }
  const kind = kindOf(thing)
  return { name: `${kind.charAt(0).toUpperCase()}${kind.slice(1)} ${String(thing.n)}`, isNamed: false }
}

/** One sentence for one save. */
export function saidOf(steps: readonly CanvasStep[], thing: (id: string) => CanvasThing | undefined): string {
  const [first] = steps
  if (!first) return ''
  if (steps.every((step) => 'remove' in step)) return `Deleted ${counted(steps.length, 'thing')}`
  if ('change' in first) return 'Renamed something'
  const whole = steps.flatMap((step) => ('whole' in step ? [step.whole as { id: string; type: string; text?: string; containerId?: string | null }] : []))
  const added = whole.filter(({ id }) => !thing(id))
  // The words in a box that was just drawn belong to it.
  const ids = new Set(added.map(({ id }) => id))
  const alone = added.filter(({ containerId }) => containerId === undefined || containerId === null || !ids.has(containerId))
  const [one] = alone
  if (one && alone.length === 1) return one.type === 'text' && one.text ? `Wrote “${cut(one.text)}”` : (drew[one.type] ?? 'Drew something')
  if (alone.length > 1) return `Added ${counted(alone.length, 'thing')}`
  const words = whole.find(({ type }) => type === 'text')
  const before = words && thing(words.id)
  if (words?.text && before && wordsOf(before) !== words.text) return `Changed text to “${cut(words.text)}”`
  return `Changed ${counted(whole.length, 'thing')}`
}
