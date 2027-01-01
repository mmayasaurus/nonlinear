import { use, useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { restAfter, textOf, type Draft } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { AllOff, StillWrites } from '../../parts/off.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import { WORDS, type ChatWriting } from './props.ts'

const FIRST = 3
interface Fold { at: number; length: number }

// The draft always holds the whole message. Losing the folds just opens the text.
function foldsOf(saved: string | undefined, text: string, editingEmpty?: number): Fold[] {
  if (!saved) return []
  try {
    const value: unknown = JSON.parse(saved)
    if (!Array.isArray(value) || value[0] !== text.length) return []
    const folds: Fold[] = []
    let end = 0
    for (const line of value.slice(1)) {
      if (!Array.isArray(line)) return []
      const [at, length] = line as number[]
      if (at === undefined || length === undefined || !Number.isSafeInteger(at) || !Number.isSafeInteger(length) || at < end || length < 0 || at + length > text.length) return []
      // An empty paste only belongs to the editor that just cleared it.
      if (length > 0 || folds.length === editingEmpty) folds.push({ at, length })
      end = at + length
    }
    return folds
  } catch {
    return []
  }
}

function positions(text: string, folds: Fold[]) {
  return folds.length ? JSON.stringify([text.length, ...folds.map(({ at, length }) => [at, length])]) : ''
}

/** A paste added while Send was waiting stays folded after the sent words and blank lines go. */
export function messageAfter(now: Draft | undefined, sent: string) {
  const rest = restAfter(now, sent)
  if (!now?.from || !rest || rest === now) return rest
  const cut = now.text.length - rest.text.length
  const folds = foldsOf(now.from, now.text).flatMap(({ at, length }) => {
    const start = Math.max(at, cut)
    return at + length > start ? [{ at: start - cut, length: at + length - start }] : []
  })
  return { ...rest, from: positions(rest.text, folds) }
}

export function useMessage(writing: ChatWriting, field: RefObject<HTMLTextAreaElement | null>, said: readonly ChatSaid[]) {
  const text = textOf(writing, WORDS)
  const [show, setShow] = useState<{ index: number; empty: boolean } | null>(null)
  const folds = offToWrite(use(AllOff)) ? [] : foldsOf(writing.drafts[WORDS]?.from, text, show?.empty ? show.index : undefined)
  if (show && show.index >= folds.length) setShow(null)
  const [limit, setLimit] = useState(FIRST)
  const list = useRef<HTMLUListElement>(null)
  if (limit > FIRST && folds.length <= FIRST) setLimit(FIRST)
  const history = useRef<{ entries: string[]; index: number }>(null)
  let end = 0
  let visible = ''
  for (const { at, length } of folds) {
    visible += text.slice(end, at)
    end = at + length
  }
  visible += text.slice(end)

  const keep = (words: string, pieces: Fold[]) => {
    if (words === '' && !pieces.length) writing.throwAway(WORDS)
    else if (pieces.length || writing.drafts[WORDS]?.from) {
      writing.write(WORDS, words, positions(words, pieces), 'message')
    } else writing.write(WORDS, words)
  }
  const recall = (event: KeyboardEvent) => {
    const line = field.current
    if (!line || line.readOnly || line.disabled || event.target !== line) return
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || isComposing(event)) return
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    let past = history.current
    if (past && text !== past.entries[past.index]) past = history.current = null
    if (past) {
      const { selectionStart, selectionEnd } = line
      if (selectionStart !== selectionEnd) return
      if (event.key === 'ArrowUp' && (past.index === 0 || text.slice(0, selectionStart).includes('\n'))) return
      if (event.key === 'ArrowDown' && text.slice(selectionEnd).includes('\n')) return
    } else {
      if (text || event.key !== 'ArrowUp') return
      const entries = said.filter((one) => one.by === 'owner' && one.state !== 'waits' && one.words !== '').map((one) => one.words)
      if (!entries.length) return
      past = history.current = { entries, index: entries.length }
    }
    event.preventDefault()
    past.index += event.key === 'ArrowUp' ? -1 : 1
    keep(past.entries[past.index] ?? '', [])
    if (past.index === past.entries.length) history.current = null
  }

  // Edits in the field never delete a folded piece, even when they span its position.
  const edit = (now: string, start: number, finish: number, pasted = '') => {
    history.current = null
    const change = now.length - visible.length
    const pieces: Fold[] = []
    let words = ''
    let from = 0
    let hidden = 0
    const insert = (at: number, value: string) => {
      words += now.slice(from, at)
      pieces.push({ at: words.length, length: value.length })
      words += value
      from = at
    }
    for (const piece of folds) {
      const pos = piece.at - hidden
      hidden += piece.length
      // At the same place the new one comes after: two pastes in a row stay in their order.
      if (pasted && pos > finish) {
        insert(start, pasted)
        pasted = ''
      }
      insert(pos <= start ? pos : pos <= finish ? start : pos + change, text.slice(piece.at, piece.at + piece.length))
    }
    if (pasted) insert(start, pasted)
    keep(words + now.slice(from), pieces)
  }
  const onChange = (now: string) => {
    if (!folds.length) { history.current = null; keep(now, []); return }
    let start = 0
    const caret = field.current?.selectionStart ?? now.length
    while (start < caret && start < visible.length && visible[start] === now[start]) start++
    let finish = visible.length
    while (finish > start && finish + now.length - visible.length > caret && visible[finish - 1] === now[finish + now.length - visible.length - 1]) finish--
    edit(now, start, finish)
  }
  const paste = (event: ClipboardEvent) => {
    const line = field.current
    if (!line || line.readOnly || line.disabled || event.target !== line) return
    const words = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    if (words.length < 5000 && words.split('\n').length < 60) return
    event.preventDefault()
    const { selectionStart: start, selectionEnd: finish } = line
    edit(visible.slice(0, start) + visible.slice(finish), start, finish, words)
    requestAnimationFrame(() => { if (document.activeElement === line) line.setSelectionRange(start, start) })
  }
  const more = Math.min(100, folds.length - limit)
  const resize = (next: number) => {
    setLimit(next)
    const index = next > limit ? limit : 0
    requestAnimationFrame(() => { list.current?.children[index]?.querySelector('button')?.focus() })
  }
  const pieces = folds.length > 0 && (
    <StillWrites>
      <Scroller className="chat-pastes" label="Pasted text">
        <ul ref={list}>
          {folds.slice(0, limit).map(({ at, length }, i) => {
            const value = text.slice(at, at + length)
            const lines = value.split('\n').length
            // Of several each button says for VoiceOver which one it means.
            const named = (does: string) => (folds.length > 1 ? { label: `${does}, paste ${String(i + 1)}` } : {})
            return (
              <li key={i}>
                {lines === 1 ? '1 line' : `${String(lines)} lines`} pasted
                <Button look="text" size="small" {...named('Show')} onPress={() => { setShow({ index: i, empty: false }) }}>Show</Button>
                <Button look="text" size="small" {...named('Put it into the text')} onPress={() => {
                  keep(text, folds.filter((_, index) => index !== i))
                  const start = at - folds.slice(0, i).reduce((n, piece) => n + piece.length, 0)
                  field.current?.focus()
                  requestAnimationFrame(() => field.current?.setSelectionRange(start, start + length))
                }}>Put it into the text</Button>
                {show?.index === i && (
                  <Dialog title="Pasted text" isOpen onClose={() => { if (!length) keep(text, folds.filter((_, index) => index !== i)); setShow(null) }} returnTo={() => field.current} close="Close and keep changes">
                    <Field label="Pasted text" hideLabel lines={10} autoFocus value={value} onChange={(next) => {
                      if (show.empty !== (next === '')) setShow({ index: i, empty: next === '' })
                      const delta = next.length - length
                      keep(text.slice(0, at) + next + text.slice(at + length), folds.map((piece, index) =>
                        index < i ? piece : index === i ? { at, length: next.length } : { ...piece, at: piece.at + delta },
                      ))
                    }} />
                  </Dialog>
                )}
              </li>
            )
          })}
        </ul>
      </Scroller>
      {folds.length > FIRST && (
        <div className="chat-pastes-foot">
          {String(Math.min(limit, folds.length))} of {String(folds.length)}
          {more > 0 && <Button size="small" onPress={() => { resize(limit + more) }}>Show {String(more)} more</Button>}
          {limit > FIRST && <Button size="small" onPress={() => { resize(FIRST) }}>Show fewer</Button>}
        </div>
      )}
    </StillWrites>
  )
  return { visible, onChange, paste, recall, pieces }
}
