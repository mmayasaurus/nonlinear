import { listed } from '../../parts/listed.ts'
import { chosen, isDark } from '../../theme/derive.ts'
import { hueOf, isLighter } from '../../theme/hues.ts'
import type { Color, Colors } from '../../theme/palettes.ts'
import { has, rules, under, type Rule } from '../../theme/rules.ts'

// Whether what somebody colored can be read, in words. The rules are those of the themes.

/** The nine that somebody chooses, in the order of the page. */
export const wells: readonly { id: Color; name: string }[] = [
  { id: 'acc', name: 'Accent' }, { id: 'panel', name: 'Background' }, { id: 'side', name: 'Sidebar' }, { id: 'ink', name: 'Text' },
  { id: 'prog', name: 'In progress' }, { id: 'rev', name: 'In review' }, { id: 'check', name: 'Needs a check' }, { id: 'done', name: 'Done' }, { id: 'stuck', name: 'Stuck' },
]
const nameOf = (color: Color) => wells.find(({ id }) => id === color)?.name ?? color
const isGround = (color: Color) => color === 'panel' || color === 'side'

/** Whether a rule is about this color, or about one that hangs on it. */
const from: Partial<Record<Color, Color>> = { ask: 'acc', onacc: 'acc', mut: 'ink' }
const about = ({ text, on }: Rule, color: Color) => (isGround(color) ? on === color : (from[text] ?? text) === color)

const places: Partial<Record<Color, string>> = { side: 'the sidebar', panel: 'the page', card: 'cards', well: 'quiet boxes', sel: 'what is chosen', soft: 'notes' }

/** Never rounded up: 4.49 says 4.4, because it isn't enough. */
const said = (number: number) => (Math.floor(number * 10) / 10).toFixed(1)

const isWords = ({ needs }: Rule) => needs === 4.5
/** Words that can't be read, then marks that can't be told. Then words, and marks last: they need less. */
const rank = (rule: Rule, much: number) => (much < rule.needs ? 0 : 2) + (isWords(rule) ? 0 : 1)
/** On a light ground a color that can't be read is too pale, and on a dark one it is too dark. */
const isOnDark = ({ on, over = on }: Rule, colors: Colors) => isDark(colors[over])

/** How well one color can be read, where that is hardest. */
export function looked(color: Color, colors: Colors): { isGood: boolean; says: string } {
  const [worst] = rules
    .filter((rule) => about(rule, color))
    .map((rule) => ({ rule, much: has(rule, colors) }))
    // Words first. Marks need less, and say something only if they are the ones that fail.
    .sort((a, b) => rank(a.rule, a.much) - rank(b.rule, b.much) || a.much / a.rule.needs - b.much / b.rule.needs)
  if (!worst) return { isGood: true, says: '' }
  const isGood = worst.much >= worst.rule.needs
  if (isGood) return { isGood, says: `Easy to read: ${said(worst.much)} to 1` }
  const how = isGround(color) ? 'Hard to read on' : `${isOnDark(worst.rule, colors) ? 'Too dark' : 'Too pale'} for ${isWords(worst.rule) ? 'words' : 'marks'}`
  return { isGood, says: `${how}: ${said(worst.much)} to 1` }
}

/** Which of the nine can't be read well, and where. */
export function troubled(colors: Colors): { colors: Color[]; says: string } {
  const bad = under(colors)
  if (bad.length === 0) return { colors: [], says: '' }
  const asked = (color: Color) => bad.filter(({ rule }) => about(rule, color))
  // If most of what stands on a ground can't be read there, the ground is what is wrong.
  const grounds = chosen.filter((color) => isGround(color) && asked(color).length > rules.filter((rule) => about(rule, color)).length / 2)
  const texts = wells.map(({ id }) => id).filter((id) => !isGround(id) && asked(id).some(({ rule }) => !grounds.includes(rule.on)))
  const named = [...grounds, ...texts]
  const all = named.length > 0 ? named : wells.map(({ id }) => id).filter((id) => asked(id).length > 0)
  if (grounds.length > 0) return { colors: all, says: `Most things can’t be told from ${listed(grounds.map((one) => places[one] ?? one))}.` }
  const on = (['side', 'panel', 'card', 'well', 'soft', 'sel'] as const).filter((ground) => bad.some(({ rule }) => rule.on === ground)).slice(0, 2)
  const where = on.length > 0 ? ` ${listed(on.map((one) => `on ${places[one] ?? one}`))}` : ''
  const onDark = new Set(bad.filter(({ rule }) => on.length === 0 || on.some((ground) => ground === rule.on)).map(({ rule }) => isOnDark(rule, colors)))
  // On a light and on a dark ground at once, no one word is true of both.
  const how = onDark.size > 1 ? 'hard to read' : onDark.has(true) ? 'too dark' : 'too pale'
  return { colors: all, says: `${all.length === 1 ? 'It is' : 'They are'} ${how}${where}.` }
}

/** What the mending did. Only the nine are named: the others follow them. */
export function fixedWords(before: Partial<Colors>, after: Partial<Colors>, moved: readonly Color[], surfaces: boolean): string {
  const its = wells.map(({ id }) => id).filter((id) => !isGround(id) && moved.includes(id))
  const lighter = its.filter((id) => isLighter(after[id], before[id]))
  const names = listed(its.map(nameOf))
  const how = lighter.length === 0 ? 'darker' : lighter.length === its.length ? 'lighter' : 'different'
  const hues = [...new Set(its.map((id) => hueOf(after[id])))]
  const words = its.length === 0 ? '' : `${names} ${its.length === 1 ? 'is' : 'are'} a little ${how}, and still ${listed(hues)}.`
  return [words, surfaces ? 'The background color changed too.' : ''].filter(Boolean).join(' ')
}
