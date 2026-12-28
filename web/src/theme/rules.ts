import { contrast, mixed } from './contrast.ts'
import type { Color, Colors } from './palettes.ts'

/** One thing that has to be told from what lies behind it. */
export interface Rule {
  /** For whoever reads a failing test: "mut on side". */
  what: string
  /** To 1. 4.5 for words, 3 for marks and for edges that say something: WCAG 2.2, 1.4.3 and 1.4.11. */
  needs: 4.5 | 3
  text: Color
  on: Color
  /** Only this much of `text`, over the color `over`. */
  share?: number
  /** Only this much of `on`, over the color `over`. */
  onShare?: number
  over?: Color
}

const marks = ['prog', 'rev', 'check', 'done', 'stuck', 'ask'] as const
const grounds = ['side', 'panel', 'card', 'well'] as const

const each = (needs: 4.5 | 3, texts: readonly Color[], ons: readonly Color[]): Rule[] =>
  texts.flatMap((text) => ons.map((on) => ({ what: `${text} on ${on}`, needs, text, on })))

/** What has to be readable in every theme, in a person's own colors too. The tests of the
    themes, the page and "Fix it for me" all go by this one list. */
export const rules: readonly Rule[] = [
  // Words.
  ...each(4.5, ['ink', 'mut', ...marks], grounds),
  ...each(4.5, ['onacc'], ['acc']),
  ...each(4.5, ['panel'], ['stuck']),
  ...each(4.5, ['ink', 'mut'], ['sel']),
  ...each(4.5, ['ink', 'mut'], ['soft']),
  ...each(4.5, ['acc'], ['side', 'panel', 'card', 'soft']),

  // Marks, and edges that say something: the ring around what the keyboard is at, the edge of
  // what is chosen, and an empty box to tick. The ring can stand on any ground.
  ...each(3, marks, ['soft', 'sel']),
  ...each(3, ['acc', 'mut'], [...grounds, 'sel', 'soft']),

  // Bars in charts, and grips. `mixed` works them out as `color-mix` and `opacity` do.
  { what: 'a gray bar on the page', needs: 3, text: 'mut', share: 0.7, over: 'panel', on: 'panel' },
  { what: 'a grip on a card', needs: 3, text: 'mut', share: 0.7, over: 'card', on: 'card' },
  { what: 'a blue bar on its track', needs: 3, text: 'rev', on: 'rev', onShare: 0.18, over: 'panel' },
  { what: 'a red bar on its track', needs: 3, text: 'stuck', on: 'stuck', onShare: 0.18, over: 'panel' },
]

/** How well the two colors of a rule can be told apart. Never rounded: 4.499 is not enough. */
export function has({ text, on, share = 1, onShare = 1, over = on }: Rule, colors: Colors): number {
  return contrast(mixed(colors[text], colors[over], share), mixed(colors[on], colors[over], onShare))
}

/** Every rule that these colors don't keep, and what they have instead. */
export function under(colors: Colors): { rule: Rule; has: number }[] {
  return rules.map((rule) => ({ rule, has: has(rule, colors) })).filter(({ rule, has }) => has < rule.needs)
}
