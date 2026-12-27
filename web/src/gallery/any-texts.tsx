import { useEffect, useState } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import { Markdown } from '../parts/markdown.tsx'
import { renew } from '../parts/share.ts'
import { useLook } from '../theme/look.ts'
import { asked } from './asked.ts'

/** Nothing but the texts that a test wants to see: `gallery.html?only=texts`, and then the
    event `gallery-texts` with them. The event `gallery-title` gives the issue TST-14 a title,
    which anybody could have written too. Until then there is no such issue. */
export function AnyTexts() {
  // In the fonts of the window. In a browser's own font some letters take less than half as long.
  const [look] = useState(asked)
  useLook(look)
  const [texts, setTexts] = useState<string[]>([])
  const [title, setTitle] = useState<string>()
  useEffect(() => {
    const onTexts = (event: Event) => {
      // As if nothing had been drawn for a while.
      renew()
      setTexts((event as CustomEvent<string[]>).detail)
    }
    const onTitle = (event: Event) => {
      setTitle((event as CustomEvent<string>).detail)
    }
    window.addEventListener('gallery-texts', onTexts)
    window.addEventListener('gallery-title', onTitle)
    return () => {
      window.removeEventListener('gallery-texts', onTexts)
      window.removeEventListener('gallery-title', onTitle)
    }
  }, [])
  return (
    // A new function each time that this is drawn, as a screen may well have it.
    <LinksProvider
      openLink={() => undefined}
      issue={(id) => (id === 'TST-14' && title !== undefined ? { title, href: '#TST-14' } : undefined)}
    >
      <h1>Gallery</h1>
      <main tabIndex={-1} style={{ width: 700 }}>
        {texts.map((text, i) => (
          <Markdown key={i} text={text} />
        ))}
      </main>
    </LinksProvider>
  )
}
