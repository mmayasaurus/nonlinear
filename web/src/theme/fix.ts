import { inGamut, OKLCH, sRGB, to } from 'colorjs.io/fn'
import { hexOf, mixed, partsOf } from './contrast.ts'
import { chosen, derive, isDark, wordsOn, type Own } from './derive.ts'
import { colors, type Color, type Colors } from './palettes.ts'
import { has, rules, under, type Rule } from './rules.ts'

// "Fix it for me": what can't be read gets lighter or darker, by as little as will do, and keeps
// its hue. Lightness is that of OKLCH, where two colors of the same lightness also look alike.

/** What lies behind words and marks. */
const surfaces: readonly Color[] = ['side', 'panel', 'card', 'well', 'sel', 'soft']

/** Words and marks, in the order in which they are looked at. Text comes after the marks, because
    it also stands on bars of their colors. Quiet text comes first: it is the hardest, and if
    nothing can be done for it the rest needn't be tried. */
const movable: readonly Color[] = ['mut', 'acc', 'ask', 'prog', 'rev', 'check', 'done', 'stuck', 'ink']

/** The rules that a color has to see to. Of a background and what is on it, it is what is on it. Of two
    that are mixed for one line it is the second, which is looked at last. */
const rulesOf = (color: Color) =>
  rules.filter(({ text, on, textOver = surfaces.includes(text) ? on : text }) => textOver === color)
const seesTo = new Map(movable.map((color) => [color, rulesOf(color)]))

const isKept = (rule: Rule, all: Colors) => has(rule, all) >= rule.needs

/** How far apart two tries are, in lightness from 0 to 1. */
const STEP = 0.005
/** So many steps are looked at together, see `nearest`. */
const STRETCH = 10

interface Shade {
  lightness: number
  strength: number
  hue: number
}

function shadeOf(hex: string): Shade {
  const [r = 0, g = 0, b = 0] = partsOf(hex).map((part) => part / 255)
  const [lightness, strength, hue] = to({ space: sRGB, coords: [r, g, b], alpha: 1 }, OKLCH).coords
  // A gray has no hue.
  return { lightness: lightness ?? 0, strength: strength ?? 0, hue: hue ?? 0 }
}

/** The other way round. A light or a dark color can't be as strong as one in the middle, so it is as
    strong as a screen can show it. `toGamut` of colorjs.io finds the same with its method
    `oklch.c`, but takes several times as long. */
function shown({ lightness, strength, hue }: Shade): string {
  if (lightness <= 0) return '#000000'
  if (lightness >= 1) return '#ffffff'
  const at = (much: number) => to({ space: OKLCH, coords: [lightness, much, hue], alpha: 1 }, sRGB)
  const fits = (much: number) => inGamut(at(much), sRGB, { epsilon: 0 })
  let [weak, strong] = [0, strength]
  if (fits(strength)) weak = strength
  // Nine halvings leave less than a step of red, green or blue.
  else for (let i = 0; i < 9; i++) {
    const half = (weak + strong) / 2
    if (fits(half)) weak = half
    else strong = half
  }
  return hexOf(at(weak).coords.map((part) => (part ?? 0) * 255))
}

type Shades = (color: string) => (steps: number) => string

/** A color so many steps lighter, or darker with a minus. Past black it is black, and past white
    white. It remembers what it has worked out, for as long as one fix takes. */
function shadesOf(): Shades {
  const known = new Map<string, (steps: number) => string>()
  return (color) => {
    let shade = known.get(color)
    if (!shade) {
      const from = shadeOf(color)
      const made = new Map<number, string>([[0, color]])
      shade = (steps) => {
        const one = made.get(steps) ?? shown({ ...from, lightness: from.lightness + steps * STEP })
        made.set(steps, one)
        return one
      }
      known.set(color, shade)
    }
    return shade
  }
}

/** The nearest shade that breaks none of these rules. */
function nearest(
  shade: (steps: number) => string,
  which: readonly Rule[],
  isBroken: (rule: Rule, color: string) => boolean,
): string | undefined {
  // A lighter shade also gives more light. So a rule that is broken at both ends of a stretch is
  // broken all the way between, and what lies there needn't be looked at. That makes a fix
  // three times as quick.
  for (let from = 0; from * STEP < 1; from += STRETCH) {
    const open = [-1, 1].filter((way) => {
      const ends = [shade(way * from), shade(way * (from + STRETCH))]
      return !which.some((rule) => ends.every((end) => isBroken(rule, end)))
    })
    for (let steps = from + 1; steps <= from + STRETCH; steps++) {
      for (const way of open) {
        const one = shade(way * steps)
        if (!which.some((rule) => isBroken(rule, one))) return one
      }
    }
  }
  return undefined
}

/** Moves the words and marks that can't be read on these backgrounds, and nothing else. If one of
    them can't be read in any lightness, it gives nothing back. */
function mend(from: Colors, shades: Shades): Colors | undefined {
  const all = { ...from }
  for (const color of movable) {
    // In most themes the accent and "waiting on you" are one color. Then they stay one, and move if it
    // can't be read as either of the two.
    const both: readonly Color[] = color === 'acc' && from.ask === from.acc ? ['acc', 'ask'] : [color]
    const must = both.flatMap((one) => seesTo.get(one) ?? [])
    if (must.every((rule) => isKept(rule, all))) continue
    const shade = nearest(shades(from[color]), must, (rule, tried) => {
      for (const one of both) all[one] = tried
      return !isKept(rule, all)
    })
    if (shade === undefined) return undefined
    for (const one of both) all[one] = shade
  }
  if (!rulesOf('onacc').every((rule) => isKept(rule, all))) all.onacc = wordsOn(all.acc)
  return all
}

/** What can be moved behind words and marks: the page, and the other backgrounds so many tenths of
    the way toward it. */
interface Moved {
  panel: string
  tenths: number
}

/** The backgrounds after such a move. Those that nobody chose are worked out from the ones that have
    moved, and are as much weaker: half way, a chosen row has half of its shade. */
function behind(base: Colors, own: Own, { panel, tenths }: Moved): Colors {
  const still = derive(base, own)
  if (tenths === 0 && panel === still.panel) return still
  const share = tenths / 10
  const side = mixed(panel, still.side, share)
  const all = derive(base, { ...own, panel, side })
  for (const color of surfaces) {
    if (!chosen.includes(color)) all[color] = mixed(color === 'sel' ? side : panel, all[color], share)
  }
  return all
}

interface Mended {
  all: Colors
  /** How often a background had to be moved. */
  steps: number
}

/** These colors, moved until everything can be read. `own` says what the backgrounds are worked out
    from, and `before` which words and marks there were. */
function mended(base: Colors, own: Own, before: Colors, shades: Shades): Mended {
  const page = shadeOf(before.panel)
  const away = (isDark(before.panel) ? -1 : 1) * 0.01
  let best: Mended | undefined

  // The page stays as long as that is possible: somebody looks at it most, and mostly chose it.
  // The other backgrounds go toward it, but at most nine tenths of the way, or nobody would see
  // any more where a card ends. Only if that isn't enough does the page go away from the middle
  // between black and white, where neither can be read well. That always ends: on a white page
  // and what is close to it black can be read everywhere, and on a black one white.
  for (let gone = 0; gone <= 100 && (!best || gone < best.steps); gone++) {
    const panel = gone === 0 ? before.panel : shown({ ...page, lightness: page.lightness + away * gone })
    const at = (tenths: number) => {
      const from = { ...before }
      const all = behind(base, own, { panel, tenths })
      for (const color of surfaces) from[color] = all[color]
      return mend(from, shades)
    }
    // If it can't be read even where all backgrounds are the page, the rest needn't be tried.
    if (!at(10)) continue
    for (let tenths = 0; tenths < 10; tenths++) {
      // One step more of the page can save most of the other backgrounds. So the fewest steps win.
      if (best && gone + tenths >= best.steps) break
      const all = at(tenths)
      if (all) best = { all, steps: gone + tenths }
    }
    if (gone === 0 && best) break
  }
  if (!best) throw new Error('These colors can’t be made readable.')
  return best
}

/** The same, and what is worked out from the text and the accent follows them. Otherwise a chosen row
    would keep the shade that it got from a text that nobody could read, and that is none. */
function followed(base: Colors, own: Own, before: Colors): Mended {
  const shades = shadesOf()
  let best = mended(base, own, before, shades)
  // With other grounds the text can have to move a little further, and then they follow again. That
  // gets less each time, or it goes to and fro between shades that lie side by side. What comes out
  // can be read in any case. So a few rounds are enough.
  for (let round = 0, last = before; round < 6; round++) {
    const { ink, acc } = best.all
    if (ink === last.ink && acc === last.acc) break
    last = best.all
    const words: Own = {}
    for (const color of ['ink', 'acc'] as const) if (last[color] !== before[color]) words[color] = last[color]
    const next = mended(base, { ...own, ...words }, before, shades)
    // The first round gets the grounds away from a text that nobody could read. After that, no
    // background moves only so that the others can follow once more.
    if (round > 0 && next.steps > best.steps) break
    best = next
  }
  return best
}

export interface Fixed {
  /** What was changed, with what had to move. */
  own: Own
  /** Every color that looks different now. */
  moved: Color[]
  /** Whether a background had to move for it. One that is worked out from the text or the
      accent and only followed them doesn't count. */
  surfaces: boolean
}

/** Whether a rule asks anything of this color. Of a line none does. */
const isAsked = (color: Color) => rules.some(({ text, on, over }) => [text, on, over].includes(color))

/** Makes everything readable. `base` is the theme's own side, `own` what was changed in it. */
export function fix(base: Colors, own: Own): Fixed {
  const before = derive(base, own)
  if (under(before).length === 0) return { own, moved: [], surfaces: false }
  const { all, steps } = followed(base, own, before)
  const now: Own = {}
  // The nine first, because the others are worked out from them. Of those only what is different
  // from that has to be said. A color that no rule asks about never is, unless somebody chose it: it
  // would keep what it was beside the old text.
  for (const color of [...chosen, ...colors.filter((one) => !chosen.includes(one))]) {
    const mine = own[color]
    if (mine === undefined && !isAsked(color)) continue
    const isSaid = mine !== undefined && chosen.includes(color)
    if (isSaid || derive(base, now)[color] !== all[color]) {
      now[color] = mine?.toLowerCase() === all[color] ? mine : all[color]
    }
  }
  const after = derive(base, now)
  return {
    own: now,
    moved: colors.filter((color) => after[color] !== before[color]),
    surfaces: steps > 0,
  }
}

/** The dark side for a light one, or the other way round: the same hues, each as light as that color
    is in the theme's own other side. `base` is that other side. */
export function otherSide(base: Colors, own: Own): Own {
  const same: Own = {}
  for (const color of chosen) {
    const mine = own[color]
    if (mine) same[color] = shown({ ...shadeOf(mine), lightness: shadeOf(base[color]).lightness })
  }
  return fix(base, same).own
}
