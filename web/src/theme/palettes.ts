/** What a person picks. Each one has a light and a dark side, two blocks in themes.css. */
export interface Theme {
  id: string
  name: string
}

/** The themes that come with the app, the usual one first. */
export const themes: readonly [Theme, ...Theme[]] = [
  { id: 'fleece', name: 'Fleece' },
  { id: 'black-sheep', name: 'Black Sheep' },
  { id: 'indigo', name: 'Indigo' },
  { id: 'madder', name: 'Madder' },
  { id: 'marigold', name: 'Marigold' },
  { id: 'sea-glass', name: 'Sea Glass' },
]

/** The names of the colors, by their job. Each block in themes.css has them all. */
export const colors = [
  'side', 'panel', 'card', 'well', 'ink', 'mut', 'line', 'sel', 'acc', 'onacc', 'soft',
  'prog', 'rev', 'check', 'done', 'stuck', 'ask',
] as const
export type Color = (typeof colors)[number]
/** One side of a theme, each color as `#rrggbb`. */
export type Colors = Record<Color, string>
