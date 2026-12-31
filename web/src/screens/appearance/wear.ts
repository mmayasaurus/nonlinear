import { useLayoutEffect, useSyncExternalStore, type CSSProperties } from 'react'
import { iconSets, type IconSet } from '../../icons/ink.tsx'
import { listed } from '../../parts/listed.ts'
import { blocksIn } from '../../theme/blocks.ts'
import { changed, chosen, derive, isDark, type Own } from '../../theme/derive.ts'
import { otherSide } from '../../theme/fix.ts'
import { codeFonts, fonts } from '../../theme/fonts.ts'
import { colors, themes, type Colors } from '../../theme/palettes.ts'
import sheet from '../../theme/themes.css?raw'
import { familyOf } from '../../theme/own-fonts.ts'
import type { Look } from '../../wire/Look.ts'
import type { Sides as Painted } from '../../wire/Sides.ts'
import type { JsonValue } from '../../wire/serde_json/JsonValue.ts'
import type { FontRef, Job, OwnFont, SavedLook, Side, WholeLook } from '../yours/made-of.ts'

// What a look is made of, and how a page or a part of it wears one. A theme by itself is worn by
// its name. Own colors and fonts go over it as style properties, because no style sheet has them.

export const usualWhole: WholeLook = { v: 1, theme: themes[0].id, mode: 'mac', rows: 'roomy', icons: 'pencil', fonts: {}, own: {} }

const blocks = blocksIn(sheet)
/** A theme that isn't known here, from a newer version for example, is the usual one. */
const themeOf = ({ theme }: Pick<WholeLook, 'theme'>) => themes.find(({ id }) => id === theme) ?? themes[0]
export const other = (side: Side): Side => (side === 'light' ? 'dark' : 'light')

/** One side of the theme as it comes with the app. */
export function baseOf(look: Pick<WholeLook, 'theme'>, side: Side): Colors {
  const base = blocks.get(`${themeOf(look).id}-${side}`)
  if (!base) throw new Error('A theme has no colors.')
  return Object.fromEntries(colors.map((color) => [color, base[color]])) as Colors
}

/** What somebody changed on it. */
export const ownOf = (look: Pick<WholeLook, 'theme' | 'own'>, side: Side): Own => look.own[look.theme]?.[side] ?? {}
export const colorsOf = (look: Pick<WholeLook, 'theme' | 'own'>, side: Side): Colors => derive(baseOf(look, side), ownOf(look, side))

/** The look with other own colors on one side of its theme. */
export function withOwn(look: WholeLook, side: Side, own: Own): WholeLook {
  const sides = look.own[look.theme] ?? { light: {}, dark: {} }
  const next = { ...sides, [side]: own }
  const others = Object.entries(look.own).filter(([theme]) => theme !== look.theme)
  const isPlain = Object.keys(next.light).length + Object.keys(next.dark).length === 0
  return { ...look, own: Object.fromEntries(isPlain ? others : [...others, [look.theme, next]]) }
}

export interface Wearing {
  /** For `data-theme` and `data-font`. */
  theme: string
  font: string
  icons: IconSet
  style: CSSProperties & Record<`--${string}`, string>
}

const all = [...fonts, ...codeFonts]
/** The fonts to take for it, the first one that is there. Nothing if there is no such font. */
export function stackOf(ref: FontRef | undefined, own: readonly OwnFont[], or: string): string | undefined {
  if (!ref) return undefined
  if ('built' in ref) return all.some(({ id }) => id === ref.built) ? `var(--stack-${ref.built})` : undefined
  // Never by its own name: one that calls itself "Inter" mustn't push ours out.
  return own.some(({ id }) => id === ref.own) ? `"${familyOf(ref.own)}", ${or}` : undefined
}
const parts: readonly Exclude<Job, 'app'>[] = ['head', 'side', 'list', 'docs', 'button', 'code']

/** What to put onto an element so that it wears one side of a look. */
export function wearing(look: WholeLook, side: Side, moreContrast = false, own: readonly OwnFont[] = []): Wearing {
  const theme = themeOf(look).id
  const style: Wearing['style'] = {}
  if (Object.keys(ownOf(look, side)).length > 0) {
    const [base, now] = [baseOf(look, side), colorsOf(look, side)]
    for (const color of colors) {
      // With "Increase contrast" of the Mac, lines are as strong as quiet text. themes.css sees to that.
      if (now[color] !== base[color].toLowerCase() && !(moreContrast && color === 'line')) style[`--${color}`] = now[color]
    }
    style.colorScheme = isDark(now.panel) ? 'dark' : 'light'
  }
  const app = look.fonts.app
  const isBuilt = app && 'built' in app && fonts.some(({ id }) => id === app.built)
  if (app && 'own' in app) {
    const stack = stackOf(app, own, `var(--stack-${fonts[0].id})`)
    if (stack) style['--font-app'] = stack
  }
  for (const part of parts) {
    const stack = stackOf(look.fonts[part], own, part === 'code' ? `var(--stack-${codeFonts[0].id})` : 'var(--font-app)')
    if (stack) style[`--font-${part}`] = stack
  }
  return {
    theme: `${theme}-${side}`,
    font: isBuilt ? app.built : fonts[0].id,
    icons: iconSets.find((one) => one === look.icons) ?? 'pencil',
    style,
  }
}

const sheetOf = (query: string) => window.matchMedia(query)
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (tell) => {
      const it = sheetOf(query)
      it.addEventListener('change', tell)
      return () => {
        it.removeEventListener('change', tell)
      }
    },
    () => sheetOf(query).matches,
    () => false,
  )
}

/** Which side the window shows. */
export function useSide(mode: WholeLook['mode']): Side {
  const macIsDark = useMedia('(prefers-color-scheme: dark)')
  return mode === 'mac' ? (macIsDark ? 'dark' : 'light') : mode
}
export const useMoreContrast = () => useMedia('(prefers-contrast: more)')

/** The file with own colors and fonts that the server made for the first moment of this page. It says how
    the look was then, so it is off as long as the page wears one by itself. */
const first = () => document.querySelector<HTMLLinkElement>('link#look')

/** Puts a whole look on the page, and gives back what the icons need: `<IconsProvider set>`. */
export function useWholeLook(look: WholeLook, own: readonly OwnFont[] = []): IconSet {
  const side = useSide(look.mode)
  const { theme, font, icons, style } = wearing(look, side, useMoreContrast(), own)
  const says = JSON.stringify(style)
  useLayoutEffect(() => {
    const { documentElement: page } = document
    page.dataset['theme'] = theme
    page.dataset['font'] = font
    const { colorScheme, ...properties } = JSON.parse(says) as Record<string, string>
    for (const [name, value] of Object.entries(properties)) page.style.setProperty(name, value)
    if (colorScheme !== undefined) page.style.colorScheme = colorScheme
    const sheet = first()
    if (sheet) sheet.disabled = true
    return () => {
      if (sheet) sheet.disabled = false
      for (const name of Object.keys(properties)) page.style.removeProperty(name)
      page.style.colorScheme = ''
    }
  }, [theme, font, says])
  return icons
}

// ---- As the server keeps it

const isObject = (one: unknown): one is Readonly<Record<string, unknown>> => typeof one === 'object' && one !== null && !Array.isArray(one)
const usualOn: On = { look: usualWhole, on: null }

/** What the server has as the look. The core has checked it, but a newer version may have kept another
    form. Whatever can't be read is the usual one: without its colors nobody could use the window. */
export function asLook(kept: JsonValue): On {
  if (!isObject(kept)) return usualOn
  const { v, theme, mode, rows, icons, fonts: chosen, own, on } = kept
  const isOne = <T extends string>(one: unknown, all: readonly T[], usual: T): T => all.find((it) => it === one) ?? usual
  const part = (one: unknown) => (isObject(one) ? one : {})
  const colorsIn = (side: unknown): Own => Object.fromEntries(Object.entries(part(side)).filter(([color, hex]) => (colors as readonly string[]).includes(color) && typeof hex === 'string' && /^#[0-9a-f]{6}$/i.test(hex)))
  const isRef = (one: unknown): one is FontRef => isObject(one) && (typeof one['built'] === 'string' || typeof one['own'] === 'number')
  return {
    look: {
      v: typeof v === 'number' ? v : usualWhole.v,
      theme: typeof theme === 'string' ? theme : usualWhole.theme,
      mode: isOne(mode, ['light', 'dark', 'mac'], usualWhole.mode),
      rows: isOne(rows, ['roomy', 'compact'], usualWhole.rows),
      icons: isOne(icons, iconSets, usualWhole.icons),
      fonts: Object.fromEntries(Object.entries(part(chosen)).filter(([, ref]) => isRef(ref))),
      own: Object.fromEntries(Object.entries(part(own)).map(([one, sides]) => [one, { light: colorsIn(part(sides)['light']), dark: colorsIn(part(sides)['dark']) }])),
    },
    on: typeof on === 'number' ? on : null,
  }
}

/** The look as the server keeps it. With the colors as they were worked out here: the server writes them
    into the page before any of its code runs, and can't work them out by itself. */
export function asKept(look: WholeLook, on: number | null): Look {
  const paint = (side: Side): Painted[Side] =>
    Object.fromEntries(Object.entries(wearing(look, side).style).filter(([name]) => (colors as readonly string[]).includes(name.slice(2))).map(([name, hex]) => [name.slice(2), hex]))
  return { ...look, fonts: { ...look.fonts }, own: Object.fromEntries(Object.entries(look.own).flatMap(([theme, sides]) => (sides ? [[theme, { light: { ...sides.light }, dark: { ...sides.dark } }]] : []))), on, paint: { light: paint('light'), dark: paint('dark') } }
}

// ---- Looks that are saved

const sorted = (one: object = {}) => Object.entries(one).sort(([a], [b]) => (a < b ? -1 : 1))

/** What makes two looks the same: all but light or dark, and the colors of other themes. */
export function sameAs({ theme, rows, icons, fonts: chosen, own }: WholeLook): string {
  const sides = own[theme]
  return JSON.stringify([theme, rows, icons, sorted(chosen), sorted(sides?.light), sorted(sides?.dark)])
}

/** What the look that is on is called. `on`: the saved one that was chosen last. `isAsSaved`: it is that
    saved one, and not one that was changed since. */
export function nameOfLook(look: WholeLook, saved: readonly SavedLook[], on: number | null): { name: string; id: number | null; isAsSaved: boolean } {
  const says = sameAs(look)
  const it = saved.find((one) => one.id === on && sameAs(one.look) === says) ?? saved.find((one) => sameAs(one.look) === says)
  if (it) return { name: it.name, id: it.id, isAsSaved: true }
  const from = saved.find(({ id, look: its }) => id === on && its.theme === look.theme)
  if (from) return { name: `${from.name}, changed`, id: from.id, isAsSaved: false }
  const { name } = themeOf(look)
  return { name: sameAs({ ...usualWhole, theme: look.theme }) === says ? name : `${name}, changed`, id: null, isAsSaved: false }
}

const inWords: Record<Job, string> = { app: 'everywhere', head: 'for headings', side: 'for the sidebar', list: 'for lists', docs: 'for docs', button: 'for buttons', code: 'for code' }

/** What is special about a look, in a few words. */
export function noteOfLook(look: WholeLook, own: readonly OwnFont[]): string {
  const sides = look.own[look.theme]
  const refs = Object.values(look.fonts)
  const fontsSaid = (['app', ...parts] as const).flatMap((job) => {
    const ref = look.fonts[job]
    if (!ref || (job === 'app' && 'built' in ref && ref.built === fonts[0].id)) return []
    const name = 'own' in ref ? own.find(({ id }) => id === ref.own)?.name : all.find(({ id }) => id === ref.built)?.name
    return name === undefined ? [] : [`${name} ${inWords[job]}`]
  })
  const words = [
    ...(sides && Object.keys(sides.light).length + Object.keys(sides.dark).length > 0 ? ['custom colors'] : []),
    ...(fontsSaid.length > 2 ? ['several fonts'] : fontsSaid),
    // The page shows the usual one then, so this is the only place that says it.
    ...(refs.some((ref) => 'own' in ref && !own.some(({ id }) => id === ref.own)) ? ['a font that is gone'] : []),
    ...(refs.some((ref) => 'built' in ref && !all.some(({ id }) => id === ref.built)) ? ['a font that isn’t here'] : []),
    ...(look.icons === 'pencil' ? [] : [`${look.icons === 'stamp' ? 'stamp' : 'yarn'} icons`]),
    ...(look.rows === 'compact' ? ['compact rows'] : []),
  ].join(', ')
  return words === '' ? `${themeOf(look).name} as it is` : words.charAt(0).toUpperCase() + words.slice(1)
}

/** A saved look is put on. Light or dark stays as it is, and so do the colors of other themes. */
export function chooseSaved(now: WholeLook, { theme, rows, icons, fonts: chosen, own }: WholeLook): WholeLook {
  const others = Object.entries(now.own).filter(([one]) => one !== theme)
  return { ...now, theme, rows, icons, fonts: chosen, own: Object.fromEntries([...others, ...(own[theme] ? [[theme, own[theme]] as const] : [])]) }
}

/** All that a saved look sets and somebody can have made their own. The theme itself is none of it:
    it comes with the app, and its tile puts it on again. */
type Setting = Exclude<keyof WholeLook, 'v' | 'theme' | 'mode'>
interface SettingOfLook {
  /** The single things in it, by a name for each. What nobody set isn't there. `theme`: the one whose
      colors count. */
  has: (look: WholeLook, theme: string) => object
  /** What it is called in a sentence. `count`: how many things go. */
  words: (theme: string, count: number) => string
  isMany: (count: number) => boolean
}
/** Whoever gives looks a new setting adds it here, or this doesn't compile. In the order in which it is said. */
const settings: Readonly<Record<Setting, SettingOfLook>> = {
  own: {
    has: ({ own }, theme) => Object.fromEntries((['light', 'dark'] as const).flatMap((side) => Object.entries(own[theme]?.[side] ?? {}).map(([color, hex]) => [`${side} ${color}`, hex]))),
    words: (theme) => `colors for ${themeOf({ theme }).name}`,
    isMany: () => true,
  },
  fonts: { has: ({ fonts: chosen }) => chosen, words: (_, count) => (count === 1 ? 'font' : 'fonts'), isMany: (count) => count > 1 },
  icons: { has: ({ icons }) => ({ icons }), words: () => 'icons', isMany: () => true },
  rows: { has: ({ rows }) => ({ rows }), words: () => 'row height', isMany: () => false },
}

export interface Lost {
  setting: Setting
  words: string
  isMany: boolean
}

/** What goes of somebody's own if the saved look `to` is put on. One's own is what differs from the
    saved look that is on, or from the theme as it comes. `on`: the look that was chosen last.

    Colors stay with their theme while another one is on. So they can also be from a while ago, and
    then a saved look can have them although it isn't on: that is no loss. */
export function lostBy(now: WholeLook, to: WholeLook, saved: readonly SavedLook[], on: number | null): Lost[] {
  const { theme } = to
  const from = saved.find(({ id }) => id === nameOfLook(now, saved, on).id)?.look ?? usualWhole
  const haveColors = saved.some((one) => one.look.theme === theme && JSON.stringify(sorted(settings.own.has(one.look, theme))) === JSON.stringify(sorted(settings.own.has(now, theme))))
  return (Object.keys(settings) as Setting[]).flatMap((setting) => {
    if (setting === 'own' && haveColors) return []
    const { has, words, isMany } = settings[setting]
    const [before, after] = [from, to].map((look) => new Map(Object.entries(has(look, theme)).map(([name, value]) => [name, JSON.stringify(value)])))
    const goes = Object.entries(has(now, theme)).filter(([name, value]) => {
      const says = JSON.stringify(value)
      return says !== after?.get(name) && says !== before?.get(name)
    })
    return goes.length === 0 ? [] : [{ setting, words: words(theme, goes.length), isMany: isMany(goes.length) }]
  })
}

/** "Your colors for Fleece and font weren’t saved as a look." */
export function saidLost(lost: readonly Lost[]): string {
  return `Your ${listed(lost.map(({ words }) => words))} ${lost.length > 1 || lost[0]?.isMany ? 'weren’t' : 'wasn’t'} saved as a look.`
}

/** The theme of a look by itself, without anything that the look brought along. Light or dark stays,
    and so do the colors of other themes. */
export function themeAlone({ theme, mode, own }: WholeLook): WholeLook {
  return { ...usualWhole, theme, mode, own: Object.fromEntries(Object.entries(own).filter(([one]) => one !== theme)) }
}

/** What is on: a look, and the saved one that it comes from. */
export interface On {
  look: WholeLook
  on: number | null
}
/** What one press changed: how all of it was before, and how that press left it. */
export interface Step {
  before: On
  after: On
}

/** Takes one step back, for every "Undo" of a look. Each single thing that the step changed is again as it was, but only if
    it still stands as the step left it. What somebody chose since stays, and so does a saved look that they put on since. */
export function takeBack(now: On, { before, after }: Step): On {
  const back = <T>(of: (one: On) => T): T => (JSON.stringify(of(now)) === JSON.stringify(of(after)) ? of(before) : of(now))
  /** The same for what a saved look sets as a whole. */
  const isOther = now.on !== null && now.on !== after.on
  const backOfLook: typeof back = (of) => (isOther ? of(now) : back(of))
  const [its, was, left] = [now.look, before.look, after.look]
  const jobs = new Set([...Object.keys(was.fonts), ...Object.keys(its.fonts)] as Job[])
  const dressed = new Set([...Object.keys(was.own), ...Object.keys(its.own)])
  const look: WholeLook = {
    v: its.v,
    theme: backOfLook((one) => one.look.theme),
    mode: back((one) => one.look.mode),
    rows: backOfLook((one) => one.look.rows),
    icons: backOfLook((one) => one.look.icons),
    fonts: Object.fromEntries([...jobs].flatMap((job) => {
      const font = backOfLook((one) => one.look.fonts[job])
      return font ? [[job, font]] : []
    })),
    own: Object.fromEntries([...dressed].flatMap((theme) => {
      const side = (which: Side) => ownBack(ownOf({ ...its, theme }, which), ownOf({ ...was, theme }, which), ownOf({ ...left, theme }, which))
      const [light, dark] = [side('light'), side('dark')]
      return Object.keys(light).length + Object.keys(dark).length > 0 ? [[theme, { light, dark }]] : []
    })),
  }
  return { look, on: back((one) => one.on) }
}

/** The same for the colors of one side: those from before, and over them each that is another one since. A color that
    was worked out from that one doesn't come back, as when it was picked. */
function ownBack(now: Own, before: Own, after: Own): Own {
  const since = [...chosen, ...colors.filter((color) => !chosen.includes(color))].filter((color) => now[color] !== after[color])
  return since.reduce<Own>((own, color) => {
    const to = now[color]
    const next = changed(own, color, to ?? '')
    return to === undefined ? Object.fromEntries(Object.entries(next).filter(([one]) => one !== color)) : next
  }, before)
}

/** Every look that is saved has two sides: the one that nobody colored is worked out. */
export function withBothSides(look: WholeLook): WholeLook {
  const sides = look.own[look.theme]
  if (!sides) return look
  const [light, dark] = [Object.keys(sides.light).length > 0, Object.keys(sides.dark).length > 0]
  if (light === dark) return look
  const to: Side = light ? 'dark' : 'light'
  return withOwn(look, to, otherSide(baseOf(look, to), sides[other(to)]))
}
