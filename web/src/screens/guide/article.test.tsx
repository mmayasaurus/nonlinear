import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { articles } from '../../guide/articles.ts'
import { capsFor } from '../../keys.ts'
import { Article } from './article.tsx'

test('the article uses today’s names and only its own links, even beside HTML and examples of code', () => {
  const article = articles.find((one) => one.id === 'trash')
  if (!article) throw new Error('The guide has no article for the trash.')
  const text = [
    '`key:command` `button:Put back` `screen:/trash` `screen:/issue/:issue/history`',
    '`non:brief` `flag:stuck` [Read more](guide:claims)',
    '![An unseen picture](gallery:prefs?show=Trash) [Elsewhere](https://example.com)',
    '<b>Captain</b> ~~gone~~',
    '', '```', 'key:command', '```',
  ].join('\n')
  const html = renderToStaticMarkup(<Article article={{ ...article, text }} onArticle={() => undefined} />)
  expect(html.match(/<kbd>.*?<\/kbd>/g)).toEqual(capsFor('command').map((key) => `<kbd>${key}</kbd>`))
  expect(html).toContain('<strong>Put back</strong>')
  expect(html).toContain('History of an issue')
  expect(html.match(/href="[^"]+"/g)).toEqual(['href="/trash"'])
  expect(html).toContain('role="link"')
  expect(html).toContain('<code>non brief</code>')
  expect(html).toContain('Stuck')
  expect(html).toContain('&lt;b&gt;Captain&lt;/b&gt;')
  expect(html).toContain('<del>gone</del>')
  expect(html).toContain('<pre><code>key:command')
  expect(html).not.toMatch(/<img|unseen picture|example\.com/)
})
