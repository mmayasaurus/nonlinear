/** Why a file can't be a font of one's own, by its name and its first four bytes. The core looks at
    all of it once it is there, and may still say no. Nothing if it can. */
export function problemOf(name: string, start: Uint8Array): string | null {
  const ends = name.split('.').at(-1)?.toLowerCase() ?? ''
  if (start.length === 0) return 'It is empty. Try to get it again.'
  const tag = String.fromCharCode(...start.slice(0, 4))
  if (tag === 'wOF2' || tag === 'wOFF' || ends === 'woff' || ends === 'woff2') {
    return 'It is a font for websites. Nonlinear takes fonts that end in .ttf or .otf. The place you got it from often has one of those, too.'
  }
  if (tag === 'ttcf') return 'It has several fonts in it. Nonlinear takes them one by one, in files that end in .ttf or .otf.'
  if (tag === 'OTTO' || tag === 'true' || tag === '\u0000\u0001\u0000\u0000') return null
  if (ends === 'ttf' || ends === 'otf') return 'It is called a font, but there is none in it. It may be damaged. Try to get it again.'
  return 'It isn’t a font. Nonlinear takes fonts that end in .ttf or .otf.'
}
