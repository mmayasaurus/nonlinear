// The only part of the Code tab that knows CodeMirror. Keep a byte-faithful
// copy alongside its LF-only document, also for files with mixed line ends.
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab, invertedEffects, undo } from '@codemirror/commands'
import { bracketMatching, defaultHighlightStyle, foldGutter, foldKeymap, LanguageDescription, syntaxHighlighting } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { gotoLine, highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState, StateEffect, StateField, Transaction, type ChangeSpec } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightSpecialChars, keymap, lineNumbers, rectangularSelection } from '@codemirror/view'
import { diffArrays } from 'diff'
import { isKeyFor } from '../../keys.ts'
import { writesAt } from '../shell/own-keys.ts'
import { linesOf } from './compare.ts'
import { nameOf } from './files.ts'

const shown = (text: string) => text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')

// One character per break, indexed by CodeMirror line. Even when deleting
// the text between a CR and an LF, they remain two separate breaks.
const both = '2'
function separators(text: string) {
  return {
    mark: text.startsWith('\uFEFF') ? '\uFEFF' : '',
    ends: text.replace(/\r\n|[^\r\n]+/g, (part) => part === '\r\n' ? both : ''),
    removed: '',
  }
}

const endings = StateEffect.define<string>()
const supplied = StateEffect.define<string>()
const raw = StateField.define<ReturnType<typeof separators>>({
  create: (state) => separators(state.doc.toString()),
  update(previous, tr) {
    // After an undo it fits only if nobody else has changed the text meanwhile.
    const given = tr.effects.filter((effect) => effect.is(supplied)).findLast(({ value }) => shown(value) === tr.newDoc.toString())
    if (!tr.docChanged && !given) return previous
    const restore = tr.effects.find((effect) => effect.is(endings))?.value
    const doc = tr.startState.doc
    const { mark, ends } = previous
    let kept = '', removed = '', at = 0, used = 0
    tr.changes.iterChanges((from, to, _a, _b, insert) => {
      const first = doc.lineAt(from).number - 1
      const after = doc.lineAt(to).number - 1
      const added = insert.lines - 1
      // Split a line with its own ending, or the preceding one at EOF.
      const end = ends[first] ?? ends[first - 1] ?? '\n'
      kept += ends.slice(at, first) + (restore?.slice(used, used + added) ?? end.repeat(added))
      removed += ends.slice(first, after)
      at = after
      used += added
    })
    if (given) return { ...separators(given.value), removed }
    return { mark, ends: kept + ends.slice(at), removed }
  },
})

export function fileText(state: EditorState) {
  const { mark, ends } = state.field(raw)
  const text = state.doc.toString()
  if (!/[^\n]/.test(ends)) return mark + text
  let at = 0
  return mark + text.replaceAll('\n', (_, offset: number) => {
    const end = ends[at++]
    // CR followed immediately by LF would read back as just one break.
    if (end === both || (end === '\r' && text[offset + 1] === '\n' && ends[at] === '\n')) return '\r\n'
    return end ?? '\n'
  })
}

export function fileHistory(initial: string) {
  return [
    raw.init(() => separators(initial)),
    // History reinserts LF-only text. Keep the removed endings with their
    // change in insertion order, even if another writer adds lines above.
    history({ joinToEvent: (tr, adjacent) => adjacent && !tr.state.field(raw).removed }),
    invertedEffects.of((tr) => {
      const removed = tr.docChanged && tr.state.field(raw).removed
      // A version put back can differ only in what isn't shown: its line ends or the mark at its start.
      const before = tr.effects.some((effect) => effect.is(supplied)) ? [supplied.of(fileText(tr.startState))] : []
      return removed ? [endings.of(removed), ...before] : before
    }),
  ]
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
  return { changes: edits(was, shown(now)), effects: supplied.of(now), annotations: Transaction.addToHistory.of(own) }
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
  let applying = false
  let closed = false
  const view = new EditorView({
    root, parent: root,
    state: EditorState.create({
      doc: shown(initial),
      extensions: [
        theme, language.of([]), access.of(mode(readOnly)),
        lineNumbers(), foldGutter(), drawSelection(), rectangularSelection(), highlightActiveLine(), highlightSpecialChars(),
        EditorState.allowMultipleSelections.of(true), fileHistory(initial), bracketMatching(), closeBrackets(),
        syntaxHighlighting(defaultHighlightStyle), search({ top: true }), highlightSelectionMatches(),
        keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap, ...foldKeymap, indentWithTab]),
        EditorView.updateListener.of((update) => {
          if (update.startState.field(raw) === update.state.field(raw) || applying) return
          onChange(fileText(update.state), update.state.selection.main.head)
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
      if (text === fileText(view.state)) return
      const change = showText(view.state.doc.toString(), text, own)
      applying = true
      try {
        view.dispatch(change)
      } finally {
        applying = false
      }
      if (own) onChange(text, view.state.selection.main.head)
    },
  }
}
