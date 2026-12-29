import { contrast, mixed } from './contrast.ts'
import { colors, type Color, type Colors } from './palettes.ts'

/** What somebody changed on one side of a theme. Mostly some of the nine in `chosen`. The
    others are only there if "Fix it for me" had to move them. */
export type Own = Partial<Colors>

/** Whether white can be read better than black on this color. A page is light or dark by
    itself and not by the name of the side: somebody can choose a white page for the dark one. */
export const isDark = (color: string) => contrast('#ffffff', color) > contrast('#000000', color)

/** What words on a button of this color are written in. One of the two always has 4.5 to 1. */
export const wordsOn = (color: string) => (isDark(color) ? '#ffffff' : '#000000')

interface WorkedOut {
  from: readonly Color[]
  how: (colors: Colors) => string
}

/** The colors that nobody chooses. */
const workedOut: Partial<Record<Color, WorkedOut>> = {
  card: { from: ['panel'], how: ({ panel }) => mixed('#ffffff', panel, isDark(panel) ? 0.06 : 0.6) },
  well: { from: ['panel', 'ink'], how: ({ panel, ink }) => mixed(ink, panel, 0.035) },
  mut: { from: ['ink', 'panel'], how: ({ panel, ink }) => mixed(panel, ink, 0.26) },
  line: { from: ['panel', 'ink'], how: ({ panel, ink }) => mixed(ink, panel, 0.15) },
  sel: { from: ['side', 'ink'], how: ({ side, ink }) => mixed(ink, side, 0.1) },
  onacc: { from: ['acc'], how: ({ acc }) => wordsOn(acc) },
  soft: { from: ['panel', 'acc'], how: ({ panel, acc }) => mixed(acc, panel, 0.13) },
  ask: { from: ['acc'], how: ({ acc }) => acc },
}

/** The nine that a person chooses. */
export const chosen: readonly Color[] = colors.filter((color) => !(color in workedOut))

/** All the colors of one side: those of the theme, and over them what was changed. Only what
    hangs on a changed color is worked out anew. So another accent doesn't move the cards. */
export function derive(base: Colors, own: Own): Colors {
  const all = Object.fromEntries(
    colors.map((color) => [color, (own[color] ?? base[color]).toLowerCase()]),
  ) as Colors
  for (const color of colors) {
    const rule = workedOut[color]
    if (rule && !own[color] && rule.from.some((one) => own[one])) all[color] = rule.how(all)
  }
  return all
}

/** Somebody chooses a color. What was worked out from the old one goes away, or old cards would
    stay behind on a new page. */
export function changed(own: Own, color: Color, to: string): Own {
  const kept = colors.filter((one) => own[one] !== undefined && !workedOut[one]?.from.includes(color))
  return { ...Object.fromEntries(kept.map((one) => [one, own[one]])), [color]: to }
}
