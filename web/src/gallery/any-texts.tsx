import { useEffect, useMemo, useState } from 'react'
import { LinksProvider } from '../parts/link.tsx'
import type { ChangedPlace } from '../parts/changed.ts'
import { Markdown } from '../parts/markdown.tsx'
import { ChangedText } from '../parts/page/changed-text.tsx'
import { PageText } from '../parts/page/page-text.tsx'
import { renew } from '../parts/share.ts'
import { useLook } from '../theme/look.ts'
import { asked } from './asked.ts'

/** Nothing but the texts that a test wants to see: `gallery.html?only=texts`, and then the
    event `gallery-texts` with them. With `as=page` they look as the text of a page does, and with
    `as=changed` somebody has just changed many lines of them. The event `gallery-title` gives the issue TST-14 a title,
    which anybody could have written too. Until then there is no such issue. */
export function AnyTexts() {
  // In the fonts of the window. In a browser's own font some letters take less than half as long.
  const [look] = useState(asked)
  useLook(look)
  const [as] = useState(() => new URLSearchParams(window.location.search).get('as'))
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
          as === null ? <Markdown key={i} text={text} /> : <AsPage key={i} text={text} isChanged={as === 'changed'} />
        ))}
      </main>
    </LinksProvider>
  )
}

const nothing = () => undefined
const none = {}

function AsPage({ text, isChanged }: { text: string; isChanged: boolean }) {
  const places = useMemo(() => (isChanged ? changedLines(text) : []), [text, isChanged])
  return isChanged ? (
    <ChangedText name="A page" text={text} places={places} />
  ) : (
    <PageText name="A page" text={text} onText={nothing} readOnly blocks={none} />
  )
}

/** Every other line, up to 200 of them: its last word is new, and another one is gone. */
function changedLines(text: string): ChangedPlace[] {
  return text
    .split('\n')
    .flatMap((now, line) => (now.trim() === '' || line % 2 === 1 ? [] : [{ line, was: now.replace(/\S+\s*$/, 'gone'), now }]))
    .slice(0, 200)
}
