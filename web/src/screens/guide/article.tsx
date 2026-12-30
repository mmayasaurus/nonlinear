import { Link } from 'react-aria-components/Link'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import type { Article as Written } from '../../guide/articles.ts'
import { formOf } from '../../guide/forms.ts'
import { named, type Here } from '../../guide/names.ts'
import { Flag } from '../../icons/marks.tsx'
import { Keys } from '../../parts/keys.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { About } from '../said/about.tsx'
import '../../parts/markdown.css'

interface ArticleProps {
  article: Written
  at?: Here
  onArticle: (id: string) => void
}

/** Only the guide's own text. No issue lookups, outside links or pictures. */
export function Article({ article, at = {}, onArticle }: ArticleProps) {
  const components: Components = {
    h2: ({ children }) => <h3 className="markdown-title markdown-title-2">{children}</h3>,
    h3: ({ children }) => <h4 className="markdown-title markdown-title-3">{children}</h4>,
    table: ({ children }) => (
      <div className="markdown-table" role="group" aria-label="Table" tabIndex={0}>
        <table>{children}</table>
      </div>
    ),
    img: () => null,
    a: ({ node, children }) => {
      const form = formOf(node)
      const to = form && named(form, at)?.href
      return to ? <Link className="link" onPress={() => { onArticle(to) }}>{children}</Link> : children
    },
    code: ({ node, children, className }) => {
      const form = formOf(node)
      const name = form && named(form, at)
      if (!form || !name) return <code className={className}>{children}</code>
      if (name.caps) return <Keys press={name.caps} />
      if (name.flag) return <Flag kind={name.flag} />
      if ('button' in form) return <strong>{name.words}</strong>
      if ('non' in form) return <code>{name.words}</code>
      const label = name.href ? <TextLink href={name.href}>{name.words}</TextLink> : <Words>{name.words}</Words>
      return name.about
        ? <>{label} <About what={`What “${name.words}” means`}>{name.about}</About></>
        : label
    },
  }
  return (
    <article key={article.id} className="markdown">
      <h2 className="markdown-title markdown-title-1"><Words>{article.title}</Words></h2>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components} urlTransform={(url) => url.startsWith('guide:') ? url : undefined}>
        {article.text}
      </ReactMarkdown>
    </article>
  )
}
