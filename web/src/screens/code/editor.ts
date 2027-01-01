// The only part of the Code tab that knows CodeMirror. Keep a byte-faithful
// copy alongside its LF-only document, also for files with mixed line ends.
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab, undo } from '@codemirror/commands'
import { bracketMatching, defaultHighlightStyle, foldGutter, foldKeymap, LanguageDescription, syntaxHighlighting } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { gotoLine, highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState, Transaction, type ChangeSpec } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightSpecialChars, keymap, lineNumbers, rectangularSelection } from '@codemirror/view'
import { diffArrays } from 'diff'
import { isKeyFor } from '../../keys.ts'
import { writesAt } from '../shell/own-keys.ts'
import { linesOf } from './compare.ts'
import { nameOf } from './files.ts'

const shown = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')

/** Offsets in a document are UTF-16, but a CRLF is just one character. */
export function withChanges(text: string, changes: { from: number; to: number; insert: string }[]) {
  const end = /\r\n?|\n/.exec(text)?.[0] ?? '\n'
  let at = text.startsWith('\uFEFF') ? 1 : 0
  let position = 0
  const through = (to: number) => {
    const start = at
    while (position < to) {
      if (text[at] === '\r' && text[at + 1] === '\n') at++
      position++
      at++
    }
    return text.slice(start, at)
  }
  let out = text.slice(0, at)
  for (const change of changes) {
    out += through(change.from) + change.insert.replaceAll('\n', end)
    through(change.to)
  }
  return out + text.slice(at)
}

/** Map selections and undo over only the lines that actually moved. */
function edits(was: string, now: string): ChangeSpec {
  const parts = diffArrays(linesOf(was), linesOf(now), { timeout: 200 })
  if (!parts) return { from: 0, to: was.length, insert: now }
  let from = 0
  const changes: ChangeSpec[] = []
  for (const part of parts) {
    const words = part.value.join('')
    if (part.added) changes.push({ from, insert: words })
    else {
      if (part.removed) changes.push({ from, to: from + words.length })
      from += words.length
    }
  }
  return changes
}

export function showText(was: string, now: string, own: boolean) {
  return { changes: edits(was, shown(now)), annotations: Transaction.addToHistory.of(own) }
}

const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--ink)', backgroundColor: 'var(--card)', fontSize: '13px' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--font-code)', lineHeight: '1.6', overflow: 'auto' },
  '.cm-content': { caretColor: 'var(--acc)', paddingBottom: '30vh' },
  '.cm-cursor': { borderLeftColor: 'var(--acc)' },
  '.cm-gutters': { color: 'var(--mut)', backgroundColor: 'var(--card)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'var(--well)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': { backgroundColor: 'var(--sel)' },
  '.cm-panels, .cm-panel input, .cm-panel button': { color: 'var(--ink)', background: 'var(--card)', fontFamily: 'var(--font-list)', borderColor: 'var(--line)' },
  '.cm-searchMatch': { backgroundColor: 'var(--sel)', outline: '1px solid var(--acc)' },
})

export interface TextEditor {
  readOnly: (on: boolean) => void
  close: () => void
  undo: () => void
  find: () => void
  line: () => void
  show: (text: string, own: boolean) => void
  focus: () => void
}

export function openText(element: HTMLElement, path: string, initial: string, line: number | undefined, place: number,
  readOnly: boolean, onChange: (text: string, at: number) => void, onProblem: (message: string) => void): TextEditor {
  const root = element.shadowRoot ?? element.attachShadow({ mode: 'open' })
  const language = new Compartment()
  const access = new Compartment()
  const mode = (on: boolean) => [
    EditorState.readOnly.of(on), EditorView.editable.of(!on),
    EditorView.contentAttributes.of({ 'aria-label': 'File contents', 'aria-readonly': String(on), tabindex: '0', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
  ]
  let raw = initial
  let applying = false
  let closed = false
  const view = new EditorView({
    root, parent: root,
    state: EditorState.create({
      doc: shown(raw),
      extensions: [
        theme, language.of([]), access.of(mode(readOnly)),
        lineNumbers(), foldGutter(), drawSelection(), rectangularSelection(), highlightActiveLine(), highlightSpecialChars(),
        EditorState.allowMultipleSelections.of(true), history(), bracketMatching(), closeBrackets(),
        syntaxHighlighting(defaultHighlightStyle), search({ top: true }), highlightSelectionMatches(),
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged || applying) return
          const changes: { from: number; to: number; insert: string }[] = []
          update.changes.iterChanges((from, to, _a, _b, insert) => changes.push({ from, to, insert: insert.toString() }))
          raw = withChanges(raw, changes)
          onChange(raw, update.state.selection.main.head)
        }),
      ],
    }),
  })
  const description = LanguageDescription.matchFilename(languages, nameOf(path))
  if (description) void description.load().then((support) => {
    if (!closed) view.dispatch({ effects: language.reconfigure(support) })
  }).catch(() => { if (!closed) onProblem('Couldn’t load syntax colors. You can still edit the file.') })
  // Outside the shadow root a key would appear to come from a plain div.
  const through = ['save-code', 'find-code', 'command', 'guide'] as const
  const local = (event: Event) => {
    if (!(event instanceof KeyboardEvent)) return
    if (event.key === 'Backspace' && !writesAt(event.composedPath()[0] ?? null)) event.preventDefault()
    if (!through.some((id) => isKeyFor(id, event, { repeats: true }))) event.stopPropagation()
  }
  root.addEventListener('keydown', local)
  const doc = view.state.doc
  const anchor = line === undefined ? Math.min(place, doc.length) : doc.line(Math.max(1, Math.min(line, doc.lines))).from
  view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'center' }) })
  view.focus()
  return {
    readOnly: (on) => {
      if (view.state.readOnly !== on) view.dispatch({ effects: access.reconfigure(mode(on)) })
    },
    close: () => { closed = true; root.removeEventListener('keydown', local); view.destroy() },
    undo: () => { undo(view); view.focus() },
    find: () => { openSearchPanel(view) },
    line: () => { gotoLine(view) },
    focus: () => { view.focus() },
    show: (text, own) => {
      if (text === raw) return
      const change = showText(view.state.doc.toString(), text, own)
      applying = true
      try {
        view.dispatch(change)
        raw = text
      } finally {
        applying = false
      }
      if (own) onChange(text, view.state.selection.main.head)
    },
  }
}
