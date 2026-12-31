import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { articles } from '../../guide/articles.ts'
import { capsFor } from '../../keys.ts'
import { Article } from './article.tsx'
import { Panel } from './panel.tsx'
import { useGuide } from './use-guide.ts'

test('the article uses today’s names and only its own links, even beside HTML and examples of code', () => {
  const article = articles.find((one) => one.id === 'trash')
  if (!article) throw new Error('The guide has no article for the trash.')
  const text = [
    '`key:command` `button:Restore` `screen:/trash` `screen:/issue/:issue/history`',
    '`non:brief` `flag:stuck` [Read more](guide:claims)',
    '![An unseen picture](gallery:prefs?show=Trash) [Elsewhere](https://example.com)',
    '<b>Captain</b> ~~gone~~',
    '', '```', 'key:command', '```',
  ].join('\n')
  const html = renderToStaticMarkup(<Article article={{ ...article, text }} onArticle={() => undefined} />)
  expect(html.match(/<kbd>.*?<\/kbd>/g)).toEqual(capsFor('command').map((key) => `<kbd>${key}</kbd>`))
  expect(html).toContain('<strong>Restore</strong>')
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

test('the panel gives the screen’s own actions first and has a way to search without an article', () => {
  const trash = articles.find(({ id }) => id === 'trash')
  if (!trash) throw new Error('There is no article for the trash.')
  function Screen({ here, off }: { here: boolean; off?: string }) {
    const guide = useGuide({ to: 'nowhere', why: 'address' })
    return <Panel guide={{ ...guide, article: here && trash ? { ...trash, keys: ['anywhere', 'list'] } : undefined }} at={{}} off={off} />
  }
  const missing = renderToStaticMarkup(<Screen here={false} />)
  expect(missing).toContain('Search the guide')
  expect(missing).toContain('doesn’t have a guide article')
  expect(missing).not.toContain('The guide is part of this window')
  const panel = renderToStaticMarkup(<Screen here off="Nonlinear isn’t responding." />)
  expect(panel).toMatch(/About this screen.*Trash.*Actions.*Restore an item from Trash.*Keyboard shortcuts.*Open guide for this screen.*<kbd>⌘<\/kbd><kbd>\?<\/kbd>.*Related.*Claims/s)
  expect(panel).toContain('The guide is part of this window, so it still works.')
  expect(panel).not.toMatch(/Show me|Ask the guide|<img/)
})
