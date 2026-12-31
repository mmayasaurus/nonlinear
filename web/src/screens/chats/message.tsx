import { useRef, useState, type ClipboardEvent, type KeyboardEvent, type RefObject } from 'react'
import { Button } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { textOf } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { AllOff } from '../../parts/off.tsx'
import type { ChatSaid } from '../../wire/ChatSaid.ts'
import { WORDS, type ChatWriting } from './props.ts'

// The draft always holds the whole message. Losing the folds just opens the text.
const FOLDS = 'pasted'
interface Fold { at: number; length: number }

function foldsOf(writing: ChatWriting, text: string): Fold[] {
  const saved = textOf(writing, FOLDS)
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
      folds.push({ at, length })
      end = at + length
    }
    return folds
  } catch {
    return []
  }
}

export function useMessage(writing: ChatWriting, field: RefObject<HTMLTextAreaElement | null>, said: readonly ChatSaid[]) {
  const text = textOf(writing, WORDS)
  const folds = foldsOf(writing, text)
  const [show, setShow] = useState<number | null>(null)
  const history = useRef<{ entries: string[]; index: number }>(null)
  let end = 0
  let visible = ''
  for (const { at, length } of folds) {
    visible += text.slice(end, at)
    end = at + length
  }
  visible += text.slice(end)

  const keep = (words: string, pieces: Fold[]) => {
    if (words === '') writing.throwAway(WORDS)
    else writing.write(WORDS, words)
    if (pieces.length) writing.write(FOLDS, JSON.stringify([words.length, ...pieces.map(({ at, length }) => [at, length])]), '', 'choice')
    else if (writing.drafts[FOLDS]) writing.throwAway(FOLDS)
  }
  const recall = (event: KeyboardEvent) => {
    if (event.target !== field.current || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || isComposing(event)) return
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    let past = history.current
    if (past && text !== past.entries[past.index]) past = history.current = null
    if (!past) {
      if (text || event.key !== 'ArrowUp') return
      const entries = said.filter((one) => one.by === 'owner' && one.state !== 'waits' && one.words !== '').map((one) => one.words)
      if (!entries.length) return
      past = history.current = { entries, index: entries.length }
    }
    event.preventDefault()
    past.index = Math.max(0, past.index + (event.key === 'ArrowUp' ? -1 : 1))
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
    if (!line || event.target !== line) return
    const words = event.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n')
    if (words.length < 5000 && words.split('\n').length < 60) return
    event.preventDefault()
    const { selectionStart: start, selectionEnd: finish } = line
    edit(visible.slice(0, start) + visible.slice(finish), start, finish, words)
    requestAnimationFrame(() => { if (document.activeElement === line) line.setSelectionRange(start, start) })
  }
  const pieces = folds.length > 0 && (
    <AllOff value={undefined}>
      <div className="chat-pastes">
        {folds.map(({ at, length }, i) => {
          const value = text.slice(at, at + length)
          const lines = value.split('\n').length
          return (
            <div key={i}>
              {lines === 1 ? '1 line' : `${String(lines)} lines`} pasted
              <Button look="text" size="small" onPress={() => { setShow(i) }}>Show</Button>
              <Button look="text" size="small" onPress={() => {
                keep(text, folds.filter((_, index) => index !== i))
                const start = at - folds.slice(0, i).reduce((n, piece) => n + piece.length, 0)
                field.current?.focus()
                requestAnimationFrame(() => field.current?.setSelectionRange(start, start + length))
              }}>Put it into the text</Button>
              {show === i && (
                <Dialog title="Pasted text" isOpen onClose={() => { if (!length) keep(text, folds.filter((_, index) => index !== i)); setShow(null) }} returnTo={() => field.current} close="Close and keep changes">
                  <Field label="Pasted text" hideLabel lines={10} autoFocus value={value} onChange={(next) => {
                    const delta = next.length - length
                    keep(text.slice(0, at) + next + text.slice(at + length), folds.map((piece, index) =>
                      index < i ? piece : index === i ? { at, length: next.length } : { ...piece, at: piece.at + delta },
                    ))
                  }} />
                </Dialog>
              )}
            </div>
          )
        })}
      </div>
    </AllOff>
  )
  return { visible, onChange, paste, recall, pieces, sent: () => {
    writing.takeOut(WORDS, text)
    if (writing.drafts[FOLDS]) writing.putAway(FOLDS, writing.drafts[FOLDS].text)
  } }
}
