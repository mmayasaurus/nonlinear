import { useLayoutEffect, useSyncExternalStore } from 'react'
import { fonts } from './fonts.ts'
import { themes } from './palettes.ts'

/** What the owner chose. It comes from the preferences, never from the browser's storage. */
export interface Look {
  theme: string
  /** `mac`: as the Mac is, also when it changes in the evening. */
  mode: 'light' | 'dark' | 'mac'
  font: string
}

export const usualLook: Look = { theme: themes[0].id, mode: 'mac', font: fonts[0].id }

/** Under these names it is kept. The server reads them too: crates/server/src/look.rs. */
export const lookPrefs = { theme: 'look.theme', mode: 'look.mode', font: 'look.font' } as const

/** How high the rows of the lists are. `usualRows` has no name in `<html>`. */
export const rowsPref = 'look.rows'
export type RowHeight = 'roomy' | 'compact'
export const usualRows: RowHeight = 'roomy'
export const isRowHeight = (one: unknown): one is RowHeight => one === 'roomy' || one === 'compact'

export const isMode = (one: unknown): one is Look['mode'] => one === 'light' || one === 'dark' || one === 'mac'

/** What the server has written into `<html>`: what the owner chose, before the page has asked. */
export function lookOf({ theme, mode, font }: DOMStringMap): Look {
  return {
    theme: theme?.replace(/-(light|dark)$/, '') ?? usualLook.theme,
    mode: isMode(mode) ? mode : usualLook.mode,
    font: font ?? usualLook.font,
  }
}
/** Read once, because the page changes it from then on. */
export const firstLook = typeof document === 'undefined' ? usualLook : lookOf(document.documentElement.dataset)

/** What the page's `<html>` says for a look. A name that isn't known here, from a newer
    version for example, gives the usual one: without a theme the page has no colors. */
export function worn(look: Look, macIsDark: boolean): { theme: string; font: string } {
  const theme = themes.find(({ id }) => id === look.theme) ?? themes[0]
  const font = fonts.find(({ id }) => id === look.font) ?? fonts[0]
  const dark = look.mode === 'dark' || (look.mode === 'mac' && macIsDark)
  return { theme: `${theme.id}-${dark ? 'dark' : 'light'}`, font: font.id }
}

const mac = () => window.matchMedia('(prefers-color-scheme: dark)')

function onMacChange(tell: () => void) {
  const query = mac()
  query.addEventListener('change', tell)
  return () => {
    query.removeEventListener('change', tell)
  }
}

/** Puts a look on the whole page. */
export function useLook(look: Look) {
  const macIsDark = useSyncExternalStore(
    onMacChange,
    () => mac().matches,
    () => false, // where there is no window, as in tests
  )
  const { theme, font } = worn(look, macIsDark)
  useLayoutEffect(() => {
    document.documentElement.dataset['theme'] = theme
    document.documentElement.dataset['font'] = font
  }, [theme, font])
}
