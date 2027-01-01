import type { RootContent } from 'hast'
import type { Article } from '../../guide/articles.ts'
import { formOf, markdown } from '../../guide/forms.ts'
import { named } from '../../guide/names.ts'
import { matches, normalize } from '../../parts/find-words.ts'
import { elsewhere } from '../../words/elsewhere.ts'

export function articleFor(address: string, page: string | undefined, all: readonly Article[], choices = '', local = true) {
  // Code and the pages and folders in Docs share their screen’s address.
  if (choices && (address === '/issue/:issue' || address === '/docs')) {
    const params = new URLSearchParams(choices)
    if (address === '/docs') {
      const number = /^[1-9]\d{0,15}$/
      if (number.test(params.get('doc') ?? '')) return all.find(({ id }) => id === 'pages')
      if (local && number.test(params.get('folder') ?? '')) return all.find(({ id }) => id === 'mac-folders')
    } else if (local && params.get('view') === 'code') return all.find(({ id }) => id === 'code-tab')
  }
  const here = page ? address.replace(/:page\??$/, page) : address
  return all.find(({ screens }) => screens.includes(here))
}

export interface Hit {
  article: Article
  why: string
  otherName?: true
}

// Look for the words people read, not the names of links or the marks of Markdown.
function read(node: RootContent): string {
  if (node.type !== 'element') return 'value' in node ? node.value : ''
  if (node.tagName === 'img') return ''
  const form = formOf(node)
  if (form && !('article' in form)) return named(form, {})?.words ?? ''
  const text = node.children.map(read).join('')
  return ['p', 'li'].includes(node.tagName) || /^h[1-6]$/.test(node.tagName) ? text + ' ' : text
}

const readAlready = new WeakMap<Article, { first: string; headings: string[]; rest: string }>()
export function wordsOf(article: Article) {
  const kept = readAlready.get(article)
  if (kept) return kept
  const pieces = markdown(article.text)
  const [first, ...rest] = pieces.map(read)
  const headings = pieces
    .filter((node) => node.type === 'element' && /^h[1-6]$/.test(node.tagName))
    .map((node) => read(node).trim())
    .filter(Boolean)
  const words = { first: first?.trim() ?? '', headings, rest: rest.join(' ') }
  readAlready.set(article, words)
  return words
}

export function findArticles(all: readonly Article[], typed: string, { inBody = true }: { inBody?: boolean } = {}): Hit[] {
  const needle = normalize(typed)
  if (!needle) return []
  const words = needle.split(' ')
  const ranked: { rank: number; hit: Hit }[] = []
  for (const article of all) {
    const hit = (rank: number, why: string) => ranked.push({ rank, hit: { article, why } })
    if (matches(article.title, words)) {
      hit(normalize(article.title).startsWith(needle) ? 0 : 1, 'In the title')
      continue
    }
    const theirs = elsewhere.find(({ opens }) => opens === article.id)?.theirs ?? []
    const terms = [article.title, ...article.words, ...theirs].join(' ')
    const word = article.words.find((one) => matches(one, words))
    const other = theirs.find((one) => matches(one, words))
    const { first, headings, rest } = wordsOf(article)
    const heading = headings.find((one) => matches(one, words))
    if (word) hit(2, `Matches “${word}”`)
    else if (other) ranked.push({ rank: 3, hit: { article, why: `Called “${other}” in other apps`, otherName: true } })
    else if (matches(terms, words)) hit(4, 'In the title and keywords')
    else if (heading) hit(5, `In “${heading}”`)
    else if (matches([terms, ...headings].join(' '), words)) hit(6, 'In the title, keywords, and headings')
    else if (inBody) {
      if (matches(terms + ' ' + first, words)) hit(7, 'In the first paragraph')
      else if (matches([terms, first, rest].join(' '), words)) hit(8, 'In the article')
    }
  }
  return ranked.sort((a, b) => a.rank - b.rank).map(({ hit }) => hit)
}
