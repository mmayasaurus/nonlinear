import { hexOf, partsOf } from '../../theme/contrast.ts'
import type { ProjectLook } from '../../wire/ProjectLook.ts'
import type { ScreenFault } from '../../wire/ScreenFault.ts'
import type { PartTo } from '../../wire/PartTo.ts'

export type Suggestion = Extract<ScreenFault, { look: unknown }>['look']

function channels(hex: string) {
  const full = hex.length <= 5 ? hex.replace(/[^#]/g, '$&$&') : hex
  return [...partsOf(full.slice(0, 7)), parseInt(full.slice(7) || 'ff', 16)]
}

function nearest<T>(choices: T[], distance: (one: T) => number) {
  let best = Infinity
  let match: T | undefined
  for (const choice of choices) {
    const by = distance(choice)
    if (by === 0) return undefined
    if (by < best) { best = by; match = choice }
  }
  return match
}

const family = (font: string) => font.split(',').map((name) => name.trim().replace(/^['"]|['"]$/g, '').toLowerCase()).join(',')

/** Compare rendered values, so a literal and a project variable with the same value agree. */
export function projectStyles(look: ProjectLook, dark: boolean, root: number) {
  const colors = look.colors.map((one) => {
    const value = dark ? one.dark : one.light
    return { name: one.name, value, parts: channels(value) }
  })
  const fonts = look.fonts.map((one) => ({ ...one, family: family(one.value) }))
  return {
    color(property: 'color' | 'background', ink: readonly [number, number, number, number]) {
      const [r, g, b, a] = ink
      if (!a) return
      const parts = [r, g, b, a * 255].map(Math.round)
      const match = nearest(colors, (one) => one.parts.reduce((sum, n, i) => sum + (n - (parts[i] ?? 0)) ** 2, 0))
      return match && { property, actual: hexOf(a === 1 ? parts.slice(0, 3) : parts), name: match.name, expected: match.value }
    },
    font(actual: string) {
      const stack = family(actual)
      if (fonts.some((one) => stack === one.family)) return
      const match = fonts.find((one) => one.family.split(',')[0] === stack.split(',')[0]) ?? fonts[0]
      return match && { property: 'font-family', actual, name: match.name, expected: match.value }
    },
    size(actual: string, parent: number) {
      const match = nearest(look.sizes, ({ value }) => {
        const unit = value.endsWith('rem') ? root : value.endsWith('em') ? parent : value.endsWith('%') ? parent / 100 : 1
        const by = Math.abs(parseFloat(actual) - parseFloat(value) * unit)
        return by < 0.01 ? 0 : by
      })
      return match && { property: 'font-size', actual, name: match.name, expected: match.value }
    },
  }
}

export function replacement({ property, name, expected }: Suggestion, style: CSSStyleDeclaration): PartTo | undefined {
  const prefix = property === 'font-family' ? 'font-' : property === 'font-size' ? 'size-' : ''
  const token = `--${prefix}${name}`
  if (style.getPropertyValue(token).trim() !== expected.trim()) return
  const value = `var(${token})`
  if (property === 'color') return { text_color: value }
  if (property === 'background') return { background: value }
  return { style: { property, value } }
}
