/** Why a file can't be a font of one's own, by its name and its first four bytes. The core looks at
    all of it once it is there, and may still say no. Nothing if it can. */
export function problemOf(name: string, start: Uint8Array): string | null {
  const ends = name.split('.').at(-1)?.toLowerCase() ?? ''
  if (start.length === 0) return 'This file is empty. Download the font again.'
  const tag = String.fromCharCode(...start.slice(0, 4))
  if (tag === 'wOF2' || tag === 'wOFF' || ends === 'woff' || ends === 'woff2') {
    return 'This is a web font. Choose a .ttf or .otf file instead.'
  }
  if (tag === 'ttcf') return 'This file contains several fonts. Add each font as a separate .ttf or .otf file.'
  if (tag === 'OTTO' || tag === 'true' || tag === '\u0000\u0001\u0000\u0000') return null
  if (ends === 'ttf' || ends === 'otf') return 'This font file may be damaged. Download it again and retry.'
  return 'Choose a .ttf or .otf font file.'
}
