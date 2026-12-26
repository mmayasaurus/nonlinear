// The owner sees what agents read. Markdown leaves some words out of what it shows: a good
// place to tell an agent something that nobody else notices.

/** What a text is made of, as the parser gives it. */
interface Node {
  type: string
  value?: string
  children?: Node[]
  identifier?: string
  label?: string | null
  title?: string | null
  alt?: string | null
  lang?: string | null
  meta?: string | null
  align?: unknown[]
  referenceType?: string
  position?: { start: { offset?: number }; end: { offset?: number } }
  data?: { hProperties?: Record<string, unknown> }
}

/** Shows as text what nothing in the text uses, or what would never be seen: a definition, a
    footnote, words behind the language of code, a name that stands only in the brackets of a
    link, and the cells of a row that is longer than the first one. The titles of links are
    shown where the links are. */
export function showAll() {
  return (tree: Node, file: { toString: () => string }) => {
    const source = file.toString()
    const { used, titles } = usedIn(tree)
    const open = [tree]
    for (let next = open.pop(); next; next = open.pop()) {
      next.children = next.children?.flatMap((child) => {
        if ((child.type === 'definition' || child.type === 'footnoteDefinition') && !used.has(child)) {
          return [asText(source.slice(child.position?.start.offset, child.position?.end.offset))]
        }
        if (child.type === 'code') {
          const said = behindCode(child)
          return said ? [asText(said), child] : [child]
        }
        if (child.type === 'table') child.align = everyColumn(child)
        if (child.referenceType === 'full' && /\s/.test(child.label ?? '')) {
          const title = [titles.get(nameOf(child)), child.label].filter(Boolean).join(', ')
          child.data = { ...child.data, hProperties: { title } }
        }
        return [child]
      })
      open.push(...(next.children ?? []))
    }
  }
}

/** The definitions and footnotes that something uses which is shown itself. */
function usedIn(tree: Node) {
  // Of two with the same name the first one counts.
  const known = new Map<string, Node>()
  const titles = new Map<string, string | null | undefined>()
  each(tree, (node) => {
    if (node.type !== 'definition' && node.type !== 'footnoteDefinition') return
    const name = `${node.type} ${nameOf(node)}`
    if (known.has(name)) return
    known.set(name, node)
    if (node.type === 'definition') titles.set(nameOf(node), node.title)
  })
  const used = new Set<Node>()
  const open = [tree]
  for (let next = open.pop(); next; next = open.pop()) {
    each(next, (node) => {
      const what = { linkReference: 'definition', imageReference: 'definition', footnoteReference: 'footnoteDefinition' }[node.type]
      const found = what && known.get(`${what} ${nameOf(node)}`)
      if (!found || used.has(found)) return
      used.add(found)
      // It is shown then, with all that it uses itself.
      if (what === 'footnoteDefinition') open.push({ type: 'footnote', children: found.children ?? [] })
    }, 'footnoteDefinition')
  }
  return { used, titles }
}

/** Every piece of the text once, but nothing of the kind `without`. */
function each(tree: Node, look: (node: Node) => void, without?: string) {
  const open = [tree]
  for (let next = open.pop(); next; next = open.pop()) {
    if (next.type === without) continue
    look(next)
    // The last one first, so that they come in the order of the text.
    open.push(...(next.children ?? []).toReversed())
  }
}

const nameOf = ({ identifier = '' }: Node) => identifier.toUpperCase()

const asText = (value: string): Node => ({ type: 'paragraph', children: [{ type: 'text', value }] })

/** What stands behind the three backticks, but for the name of a language alone. */
function behindCode({ lang, meta }: Node): string | undefined {
  if (meta) return `${lang ?? ''} ${meta}`
  return lang && !/^[\w.+#-]{1,20}$/.test(lang) ? lang : undefined
}

/** Markdown drops the cells for which the first row has no column. */
function everyColumn({ align = [], children = [] }: Node): unknown[] {
  const most = children.reduce((so, row) => Math.max(so, row.children?.length ?? 0), align.length)
  return [...align, ...Array.from({ length: most - align.length }, () => null)]
}
