import { useLayoutEffect, useRef } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { Keys } from '../keys.tsx'
import { Words } from '../long-words.tsx'
import type { Kind } from './commands.ts'

/** A line of the menu that / opens. */
export interface InsertLine {
  id: string
  words: string
  /** Other words that find it. */
  also?: string
  note?: string
  icon: IconName
  group: 'Write' | 'Insert' | 'More'
}

/** What a block can be turned into, in the words of every menu that says so. */
export const kinds: readonly { kind: Kind; words: string; also: string; icon: IconName; note?: string }[] = [
  { kind: 'text', words: 'Text', also: 'paragraph plain', icon: 'text' },
  { kind: 'title-1', words: 'Large heading', also: 'h1 title', icon: 'text' },
  { kind: 'title-2', words: 'Heading', also: 'h2 title medium', icon: 'text' },
  { kind: 'title-3', words: 'Small heading', also: 'h3 title subheading', icon: 'text' },
  { kind: 'list', words: 'Bulleted list', also: 'points bullets', icon: 'list' },
  { kind: 'numbers', words: 'Numbered list', also: 'ordered', icon: 'number' },
  { kind: 'boxes', words: 'Checklist', also: 'todo tasks boxes', icon: 'todo' },
  { kind: 'callout', words: 'Callout', also: 'note box warning tip', icon: 'pin', note: 'A box that stands out' },
  { kind: 'toggle', words: 'Toggle', also: 'fold collapse details hide', icon: 'chevron', note: 'A part that folds' },
  { kind: 'quote', words: 'Quote', also: 'blockquote', icon: 'comment' },
  { kind: 'code', words: 'Code block', also: 'pre snippet', icon: 'window' },
]
const first: readonly Kind[] = ['title-2', 'list', 'boxes', 'callout', 'toggle']

export const insertLines: readonly InsertLine[] = [
  ...kinds.filter(({ kind }) => first.includes(kind)).map((one): InsertLine => ({ ...one, id: one.kind, group: 'Write' })),
  { id: 'table', words: 'Table', also: 'grid rows columns', icon: 'table', group: 'Write' },
  { id: 'picture', words: 'Picture…', also: 'image photo screenshot', icon: 'proof', group: 'Insert' },
  { id: 'file', words: 'File…', also: 'attachment pdf upload', icon: 'clip', group: 'Insert' },
  { id: 'diagram', words: 'Diagram', also: 'mermaid flowchart', icon: 'map', group: 'More' },
  { id: 'issues', words: 'Issues', also: 'list tasks tickets live board', note: 'A live list', icon: 'todo', group: 'Insert' },
  { id: 'page', words: 'Link to a page…', also: 'wiki doc', icon: 'docs', group: 'Insert' },
  { id: 'issue', words: 'Link to an issue…', also: 'task ticket', icon: 'link', group: 'Insert' },
  ...kinds.filter(({ kind }) => !first.includes(kind)).map((one): InsertLine => ({ ...one, id: one.kind, group: 'More' })),
  { id: 'line', words: 'Divider', also: 'line rule separator', icon: 'timeline', group: 'More' },
]

/** Shows the rest of them. */
export const moreLines: InsertLine = { id: 'more', words: 'More', note: 'Quote, code, numbered list…', icon: 'chevron', group: 'More' }

/** The lines that fit what was typed: each word of it begins one of theirs. */
export function fitting(typed: string, lines: readonly InsertLine[]): readonly InsertLine[] {
  const asked = typed.toLowerCase().split(/\s+/).filter((word) => word !== '')
  return lines.filter(({ words, also = '' }) => {
    const all = `${words} ${also}`.toLowerCase().split(/\s+/)
    return asked.every((word) => all.some((one) => one.startsWith(word)))
  })
}

interface InsertMenuProps {
  id: string
  label: string
  lines: readonly InsertLine[]
  total: number
  /** Which of them is marked. */
  marked: number
  onPick: (line: InsertLine) => void
  /** Where it stands, seen from what is around the text. */
  at: { left: number; top: number }
}

/** The lines below the cursor. The focus stays in the text, and the text says which one is marked. */
export function InsertMenu({ id, label, lines, total, marked, onPick, at }: InsertMenuProps) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // At the edge of the window there is room only once the page is scrolled.
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [at.top, lines.length])
  useLayoutEffect(() => {
    box.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [marked, lines])
  if (lines.length === 0) {
    return (
      <div ref={box} className="pop page-insert" style={at}>
        <div role="status" className="pop-nothing">No matching {label.toLowerCase()}. Try another search.</div>
      </div>
    )
  }
  const groups = [...new Set(lines.map(({ group }) => group))]
  return (
    <div ref={box} className="pop page-insert" style={at}>
      <div role="listbox" id={id} aria-label={label} className="pop-lines">
        {groups.map((group) => (
          <div key={group} role="group" aria-label={group}>
            {groups.length > 1 && lines.some((line) => line.group === group && line.id !== moreLines.id) && <div className="pop-title" aria-hidden="true">{group}</div>}
            {lines.map((line, i) => line.group === group && (
              <div
                key={line.id}
                id={`${id}-${String(i)}`}
                role="option"
                aria-selected={i === marked}
                data-focused={i === marked || undefined}
                className="pop-line"
                // The cursor stays where it is.
                onMouseDown={(event) => { event.preventDefault() }}
                onClick={() => { onPick(line) }}
              >
                <Icon name={line.icon} size={16} />
                <span className="pop-words"><Words>{line.words}</Words></span>
                {line.note !== undefined && <span className="pop-right"><Words>{line.note}</Words></span>}
              </div>
            ))}
          </div>
        ))}
      </div>
      {total > lines.length && <div className="pop-foot" role="status">Showing {lines.length} of {total}. Type more to narrow the list.</div>}
      <div className="pop-foot page-insert-keys" aria-hidden="true">
        <span><Keys press={['↑', '↓']} /> Choose</span>
        <span><Keys press={['Enter']} /> Insert</span>
        <span><Keys press={['Esc']} /> Close</span>
      </div>
    </div>
  )
}
