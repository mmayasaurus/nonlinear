import type { Colors } from './palettes.ts'

/** The blocks of themes.css by their names, such as `fleece-light`. The colors stand in that
    file only, so whoever works something out from a theme reads them there. */
export function blocksIn(sheet: string): Map<string, Colors> {
  return new Map(
    [...sheet.matchAll(/\[data-theme='([^']+)'\] \{([^}]*)\}/g)].map(([, name = '', body = '']) => [
      name,
      Object.fromEntries(
        [...body.matchAll(/--([a-z]+): ([^;]+);/g)].map(([, color = '', value = '']) => [color, value]),
      ) as Colors,
    ]),
  )
}
