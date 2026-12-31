import { useEffect, useState } from 'react'
import type { OwnFont } from '../wire/OwnFont.ts'

// The owner's own fonts. The page's policy lets no style sheet name a file with a key, so each file
// is fetched as every other one is and handed to the browser as bytes.

/** What the page calls a font of the owner's. Never by its own name: one that calls itself "Inter"
    mustn't push ours out. */
export const familyOf = (id: number) => `own-${String(id)}`

type Fetch = (sha: string) => Promise<{ blob: Blob }>

/** By font and file. A file stays what it is, so each is fetched once for a window. */
const loading = new Map<string, Promise<void>>()

function load(id: number, { sha, weight: [from, to], italic }: OwnFont['files'][number], fetch: Fetch): Promise<void> {
  const name = `${String(id)} ${sha}`
  const known = loading.get(name)
  if (known) return known
  const face = fetch(sha)
    .then(({ blob }) => blob.arrayBuffer())
    .then((bytes) =>
      new FontFace(familyOf(id), bytes, {
        weight: from === to ? String(from) : `${String(from)} ${String(to)}`,
        style: italic ? 'italic' : 'normal',
      }).load(),
    )
    .then((one) => {
      document.fonts.add(one)
    })
  loading.set(name, face)
  // The disk or the server may only have been away for a moment, so the next time it is tried again.
  face.catch(() => loading.delete(name))
  return face
}

/** Gets these fonts ready, and says which can't be shown: none of their files could be read. Whoever
    draws with one of those gets what stands behind it in `stackOf`. `isHere`: Nonlinear answers. While
    it doesn't, no font is called broken, and those that couldn't be fetched are tried again after it. */
export function useOwnFonts(fonts: readonly OwnFont[], fetch: Fetch, isHere: boolean): readonly number[] {
  const [broken, setBroken] = useState<readonly number[]>([])
  // By what they are: an answer that says the same is another object.
  const asked = JSON.stringify(fonts)
  useEffect(() => {
    if (!isHere) return
    let isOver = false
    const all = (JSON.parse(asked) as OwnFont[]).map(async ({ id, files }) => {
      const each = await Promise.allSettled(files.map((file) => load(id, file, fetch)))
      return each.some(({ status }) => status === 'fulfilled') ? [] : [id]
    })
    Promise.all(all).then((ids) => {
      if (!isOver) setBroken((now) => (now.join() === ids.flat().join() ? now : ids.flat()))
    }).catch(() => {
      // Each of them has said by itself how it went.
    })
    return () => {
      isOver = true
    }
  }, [asked, fetch, isHere])
  return broken
}
