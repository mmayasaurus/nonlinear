import { useEffect, useState } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import { Markdown } from '../parts/markdown.tsx'
import { renew } from '../parts/share.ts'

/** Nothing but the texts that a test wants to see: `gallery.html?only=texts`, and then the
    event `gallery-texts` with them. */
export function AnyTexts() {
  const [texts, setTexts] = useState<string[]>([])
  useEffect(() => {
    const onTexts = (event: Event) => {
      // As if nothing had been drawn for a while.
      renew()
      setTexts((event as CustomEvent<string[]>).detail)
    }
    window.addEventListener('gallery-texts', onTexts)
    return () => {
      window.removeEventListener('gallery-texts', onTexts)
    }
  }, [])
  return (
    <LinksProvider openLink={() => undefined} issue={() => undefined}>
      <h1>Gallery</h1>
      <main tabIndex={-1} style={{ width: 700 }}>
        {texts.map((text, i) => (
          <Markdown key={i} text={text} />
        ))}
      </main>
    </LinksProvider>
  )
}
