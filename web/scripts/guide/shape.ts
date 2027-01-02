import type { RootContent } from 'hast'
import type { Article } from '../../src/guide/articles.ts'
import { formOf, markdown } from '../../src/guide/forms.ts'
import type { Fault } from './head.ts'

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' })
const blocks = new Set(['p', 'ol', 'ul', 'li', 'blockquote', 'pre', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'table', 'tr', 'th', 'td'])

function words(node: RootContent, prose = false): string {
  if (node.type === 'raw' && node.value === '<br>') return ' '
  if (node.type === 'element') {
    if (node.tagName === 'br') return ' '
    if (prose && (node.tagName === 'pre' || (node.tagName === 'code' && formOf(node)))) return ' '
    return node.children.map((child) => {
      const text = words(child, prose)
      return child.type === 'element' && blocks.has(child.tagName) ? ` ${text} ` : text
    }).join('')
  }
  return 'value' in node ? node.value : ''
}

function heading(node: RootContent, name: string) {
  return node.type === 'element' && node.tagName === 'h2' && words(node) === name
}

export function bodyOf(text: string, screen: boolean): Pick<Article, 'kind' | 'first' | 'text'> {
  const pieces = markdown(text)
  const start = pieces[0]
  const first = start?.type === 'element' && start.tagName === 'p'
    ? text.slice(start.position?.start.offset, start.position?.end.offset) : ''
  const steps = pieces.some((node) => heading(node, 'Steps'))
  return { first, text, kind: screen ? 'screen' : steps ? 'to-do' : 'idea' }
}

export function shapeFaults(article: Article, source?: string): Fault[] {
  const faults: Fault[] = []
  const pieces = markdown(article.text)
  const lines = source?.split('\n')
  const start = lines ? lines.length - article.text.split('\n').length : 0
  const say = (node: RootContent | 'title' | 'tip' | undefined, says: string) => {
    const line = node === 'title' ? (lines?.findIndex((one) => one.startsWith('title:')) ?? 0) + 1
      : node === 'tip' ? (lines?.findIndex((one) => one.startsWith('tip:')) ?? 0) + 1
        : start + (node?.position?.start.line ?? 1)
    faults.push({ file: article.id + '.md', line, says })
  }
  const first = pieces[0]
  if (first?.type !== 'element' || first.tagName !== 'p' || [...sentences.segment(words(first))].length > 3) {
    say(first, 'Begin with one paragraph of up to three sentences.')
  }

  let rest = pieces.slice(1)
  if (article.kind === 'to-do') {
    const [steps, list] = rest
    if (!steps || !heading(steps, 'Steps') || list?.type !== 'element' || list.tagName !== 'ol') {
      say(steps, 'After the first paragraph, write ## Steps and a numbered list.')
    } else {
      const eighth = list.children.filter((node) => node.type === 'element')[7]
      if (eighth) say(eighth, 'Keep at most seven steps. Split a longer task into two articles.')
    }
    rest = rest.slice(2)
  }
  if (article.kind !== 'idea' && rest.length) {
    if (rest[0] && !heading(rest[0], 'Good to know')) say(rest[0], 'Only ## Good to know can follow here.')
    for (const node of rest.slice(1)) {
      if (node.type === 'element' && /^h[1-6]$/.test(node.tagName)) say(node, 'Keep one section after the introduction or the steps.')
    }
  }

  function read(node: RootContent) {
    if (node.type !== 'element' || node.tagName === 'pre') return
    if (node.tagName === 'h1') say(node, 'Use ## for a heading. The article already has a title.')
    if ((node.tagName === 'a' || node.tagName === 'img') && !formOf(node)) {
      say(node, 'Give a link an article ID after guide: or a picture a name after gallery:.')
    }
    node.children.forEach(read)
  }
  function check(node: RootContent | 'title' | 'tip') {
    const text = node === 'title' ? article.title : node === 'tip' ? (article.tip?.says ?? '') : words(node, true)
    for (const [word] of text.matchAll(/\b(?:simply|just|easy|obviously)\b|!/gi)) {
      say(node, `Leave out “${word}”. Say what to do next.`)
    }
    if (/[⌘⌥⇧⌃]|\b[Pp]ress\s+[A-Z]\b/u.test(text)) say(node, 'Write the shortcut as `key:…` so it stays up to date.')
  }
  check('title')
  if (article.tip) check('tip')
  let count = 0
  for (const piece of pieces) {
    read(piece)
    check(piece)
    // Count the period after a bold word together with the word.
    const before = count
    count += words(piece).match(/\S+/g)?.length ?? 0
    if (before <= 400 && count > 400) say(piece, 'Keep the article to 400 words or fewer.')
  }
  return faults
}
