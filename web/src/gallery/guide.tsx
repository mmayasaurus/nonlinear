import { useRef, useState } from 'react'
import { RouterProvider } from 'react-aria-components'
import { articleById, articles, untried } from '../guide/articles.ts'
import { Article } from '../screens/guide/article.tsx'
import { useLook } from '../theme/look.ts'
import { asked } from './asked.ts'
import { NamesPage } from './part.tsx'

export function GuideArticles() {
  useLook(asked())
  const [show, setShow] = useState(() => new URLSearchParams(window.location.search).get('show'))
  const [to, setTo] = useState('')
  const main = useRef<HTMLElement>(null)
  const article = show && articleById(show)
  if (!article) {
    return <NamesPage unknown={show} names={articles.map((one) => ({
      name: one.title, href: `/gallery.html?only=guide&show=${one.id}`,
      about: untried.includes(one) ? 'Not tried by hand yet' : undefined,
    }))} />
  }
  return (
    <main className="gallery" ref={main} tabIndex={-1} style={{ maxWidth: 384 }}>
      <h1>Gallery</h1>
      <RouterProvider navigate={setTo}>
        <Article key={article.id} article={article} onArticle={(id) => {
          setTo('')
          setShow(id)
          main.current?.focus()
        }} />
      </RouterProvider>
      {to && <p role="status">This would open {to}.</p>}
    </main>
  )
}
