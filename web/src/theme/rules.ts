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
  /** What `text` is mixed with, if that is another color than for `on`. */
  textOver?: Color
}

const marks = ['prog', 'rev', 'check', 'done', 'stuck', 'ask'] as const
const grounds = ['side', 'panel', 'card', 'well'] as const
/** The colors that a bar in the calendar and the timeline can have: those of a project, which
    are `pickedColors` in icons/marks.tsx. A test compares the two. */
const bars = ['prog', 'rev', 'check', 'done', 'stuck', 'acc', 'mut'] as const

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
  ...each(4.5, ['ink', 'mut', 'stuck'], ['soft']),
  ...each(4.5, ['acc'], [...grounds, 'soft']),

  // Marks, and edges that say something: the ring around what the keyboard is at, the edge of
  // what is chosen, and an empty box to tick. The ring can stand on any ground.
  ...each(3, marks, ['soft', 'sel']),
  ...each(3, ['acc', 'mut'], [...grounds, 'sel', 'soft']),

  // Bars in charts, and grips. `mixed` works them out as `color-mix` and `opacity` do.
  { what: 'a gray bar on the page', needs: 3, text: 'mut', share: 0.7, over: 'panel', on: 'panel' },
  { what: 'a grip on a card', needs: 3, text: 'mut', share: 0.7, over: 'card', on: 'card' },
  ...(['panel', 'well', 'card'] as const).flatMap((over): Rule[] => [
    { what: `a blue bar on its track over ${over}`, needs: 3, text: 'rev', on: 'rev', onShare: 0.18, over },
    { what: `a red bar on its track over ${over}`, needs: 3, text: 'stuck', on: 'stuck', onShare: 0.18, over },
  ]),

  // The line of what is done in a graph is the blue with some of the text's color, and lies at the edge
  // of its own band, 34% of the blue over the page.
  { what: 'the completed portion of the progress bar', needs: 3, text: 'rev', share: 0.5, textOver: 'ink', on: 'rev', onShare: 0.34, over: 'panel' },

  // A project's bar in the calendar is 16% of its color over the page, with the project's mark and
  // its name on it. In the timeline it is 12%, and has an edge of the full color.
  ...bars.flatMap((bar): Rule[] => [
    { what: `ink on a bar of ${bar}`, needs: 4.5, text: 'ink', on: bar, onShare: 0.16, over: 'panel' },
    { what: `${bar} on a bar of ${bar}`, needs: 3, text: bar, on: bar, onShare: 0.16, over: 'panel' },
    { what: `the edge of a bar of ${bar}`, needs: 3, text: bar, on: bar, onShare: 0.12, over: 'panel' },
  ]),
]

/** What only has to hold in the themes that we made. The part of a project's bar that is done is 33%
    of its color, and the bar's own words can stand on it. "Fix it for me" doesn't go by this: it
    would have to change a person's text and backgrounds far more often for the sake of these few
    words, and take twice as long. The same goes for a line of code that is new or gone: its ground
    has 11% and 10% of a color. */
export const inOurThemes: readonly Rule[] = [
  ...bars.map((bar): Rule => ({
    what: `ink on the finished part of a bar of ${bar}`, needs: 4.5, text: 'ink', on: bar, onShare: 0.33, over: 'panel',
  })),
  ...(['ink', 'mut', 'check', 'rev', 'done'] as const).flatMap((text): Rule[] => {
    const ink = text === 'ink' || text === 'mut' ? {} : { share: 0.8, textOver: 'ink' as const }
    return [
      { what: `${text} on a new line of code`, needs: 4.5, text, ...ink, on: 'done', onShare: 0.11, over: 'card' },
      { what: `${text} on a removed line of code`, needs: 4.5, text, ...ink, on: 'stuck', onShare: 0.1, over: 'card' },
    ]
  }),
  { what: 'cursor on a new line of code', needs: 3, text: 'prog', on: 'done', onShare: 0.11, over: 'card' },
]

/** How well the two colors of a rule can be told apart. Never rounded: 4.499 is not enough. */
export function has({ text, on, share, onShare, over = on, textOver = over }: Rule, colors: Colors): number {
  const seen = (color: Color, behind: Color, much?: number) =>
    much === undefined ? colors[color] : mixed(colors[color], colors[behind], much)
  return contrast(seen(text, textOver, share), seen(on, over, onShare))
}

/** Every rule that these colors don't keep, and what they have instead. */
export function under(colors: Colors, which = rules): { rule: Rule; has: number }[] {
  return which.map((rule) => ({ rule, has: has(rule, colors) })).filter(({ rule, has }) => has < rule.needs)
}
