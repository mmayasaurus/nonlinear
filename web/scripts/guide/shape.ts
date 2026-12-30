import type { RootContent } from 'hast'
import type { Article } from '../../src/guide/articles.ts'
import { formOf, markdown } from '../../src/guide/forms.ts'
import type { Fault } from './head.ts'

const sentences = new Intl.Segmenter('en', { granularity: 'sentence' })

function words(node: RootContent): string {
  if (node.type === 'element') return node.children.map(words).join('')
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

export function shapeFaults(article: Article): Fault[] {
  const faults: Fault[] = []
  const pieces = markdown(article.text)
  const say = (node: RootContent | undefined, says: string) => {
    faults.push({ file: article.id + '.md', line: node?.position?.start.line ?? 1, says })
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
    if (node.type === 'element' && node.tagName !== 'code') {
      if ((node.tagName === 'a' || node.tagName === 'img') && !formOf(node)) {
        say(node, 'Link to another article with guide: or name a picture with gallery:.')
      }
      node.children.forEach(read)
    }
    if (node.type !== 'text') return
    for (const [word] of node.value.matchAll(/\b(?:simply|just|easy|obviously)\b|!/gi)) {
      say(node, `Leave out “${word}”. Say what to do next.`)
    }
    if (/[⌘⌥⇧⌃]|\b[Pp]ress [A-Z]\b/u.test(node.value)) say(node, 'Write the shortcut as `key:…` so it stays up to date.')
  }
  let count = 0
  for (const piece of pieces) {
    read(piece)
    // Count the period after a bold word together with the word.
    const before = count
    count += words(piece).match(/\S+/g)?.length ?? 0
    if (before <= 400 && count > 400) say(piece, 'Keep the article to 400 words or fewer.')
  }
  return faults
}
