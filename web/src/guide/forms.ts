import type { Element, Root, RootContent } from 'hast'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export type Form =
  | { key: string } | { setting: string } | { screen: string } | { button: string }
  | { flag: string } | { non: string } | { word: string } | { article: string } | { picture: string }

export function formOf(node: Element | undefined): Form | undefined {
  if (!node) return undefined
  const { href, src } = node.properties
  if (node.tagName === 'a' && href?.startsWith('guide:') && href.length > 6) return { article: href.slice(6) }
  if (node.tagName === 'img' && src?.startsWith('gallery:') && src.length > 8) return { picture: src.slice(8) }
  const text = node.children[0]
  if (node.tagName !== 'code' || text?.type !== 'text') return undefined
  // A block ends in a newline even when it has only one line.
  const [, kind, name] = /^(key|setting|screen|button|flag|non|word):(.+)$/u.exec(text.value) ?? []
  return kind && name ? { [kind]: name } as Form : undefined
}

// Read after Markdown has found the destination of each link, including one given on
// another line. Keep the pieces before React turns them into elements for the page.
export function markdown(text: string): RootContent[] {
  let pieces: RootContent[] = []
  ReactMarkdown({
    children: text,
    remarkPlugins: [remarkGfm],
    rehypePlugins: [() => (tree: Root) => {
      pieces = tree.children.filter((node) => node.type !== 'text' || node.value.trim())
      tree.children = []
    }],
  })
  return pieces
}

export function formsIn(text: string): Form[] {
  const forms: Form[] = []
  function read(node: RootContent) {
    if (node.type !== 'element' || node.tagName === 'pre') return
    const form = formOf(node)
    if (form) forms.push(form)
    node.children.forEach(read)
  }
  markdown(text).forEach(read)
  return forms
}
