import type { CanvasThing } from '../../wire/CanvasThing.ts'
import { nameKey } from '../files/kinds.ts'
import type { ScreenPart } from '../../wire/ScreenPart.ts'
import { addressOf } from '../shell/screen.ts'

export const canvasHref = (id: number) => addressOf('/canvas/:canvas', { canvas: String(id) })

// Keep addresses out of the destination picker, including in older screens.
const canLink = (name: string) => !!name.trim() && name === name.trim() && !/^[#?]|[\\/]|^[a-z0-9+.-]+:(?! )/iu.test(name)
export const screenKey = (name: string) => nameKey(name.trim().replace(/\s+/gu, ' '))

/** Only local, filled screens. Never choose the first of two with the same name. */
export function targetsOf(things: readonly CanvasThing[]) {
  const targets = new Map<string, CanvasThing | null>()
  for (const thing of things) {
    if (thing.gone || typeof thing.screen?.html !== 'number' || !canLink(thing.name)) continue
    const key = screenKey(thing.name)
    targets.set(key, targets.has(key) ? null : thing)
  }
  return targets
}

// What a part of a screen is called, on the drawing, in the list and in a note.

/** One part, with the thing that is its screen. */
export interface Chosen {
  id: string
  path: string
}
export const lineOf = ({ id, path }: Chosen) => `${id}|${path}`
export const chosenOf = (line: string): Chosen | null => {
  const at = line.lastIndexOf('|')
  return at < 0 ? null : { id: line.slice(0, at), path: line.slice(at + 1) }
}
/** In the list and under the pointer, a shape ID may itself contain "|". None starts with "#". */
export const partKey = (part: Chosen) => `#${lineOf(part)}`
export const partAtKey = (key: string) => key.startsWith('#') ? chosenOf(key.slice(1)) : null

const roles: Record<string, string> = { box: 'area', section: 'area', main: 'area', aside: 'area', article: 'area', figure: 'picture' }
export const roleOf = ({ role }: ScreenPart) => roles[role] ?? role
/** Its own words if it has some, and else the name that an agent gave it. */
export const calledPart = (part: ScreenPart): string => {
  const words = part.text === '' ? (part.name ?? part.id ?? '').replace(/[-_]+/g, ' ') : `“${part.text}”`
  return words === '' ? roleOf(part) : words
}
/** "Button “Keep them”". */
export const titledPart = (part: ScreenPart): string => {
  const [role, words] = [roleOf(part), calledPart(part)]
  const all = words === role ? role : `${role} ${words}`
  return `${all.charAt(0).toUpperCase()}${all.slice(1)}`
}

/** The same in the middle of a sentence. */
export const lower = (words: string) => `${words.charAt(0).toLowerCase()}${words.slice(1)}`
