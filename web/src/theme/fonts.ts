export interface Font {
  /** What `data-font` says, see fonts.css. */
  id: string
  name: string
}

/** What a person can pick for the whole app, the usual one first. */
export const fonts: readonly [Font, ...Font[]] = [
  { id: 'atkinson', name: 'Atkinson Hyperlegible Next' },
  { id: 'inter', name: 'Inter' },
  { id: 'lexend', name: 'Lexend' },
  { id: 'nunito', name: 'Nunito' },
  { id: 'literata', name: 'Literata' },
  { id: 'shantell-sans', name: 'Shantell Sans' },
  { id: 'mac', name: 'Your Mac’s own font' },
]

/** For code and files: in these every letter is equally wide. The usual one first. */
export const codeFonts: readonly [Font, ...Font[]] = [
  { id: 'jetbrains-mono', name: 'JetBrains Mono' },
  { id: 'atkinson-mono', name: 'Atkinson Hyperlegible Mono' },
]
