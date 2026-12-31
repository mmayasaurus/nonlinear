import { useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { NoteList } from '../../parts/notes/notes.tsx'
import { OpenNote } from '../../parts/notes/open-note.tsx'
import { Picker } from '../../parts/picker.tsx'
import { useAnswer, useBasics, useDrafts, useNotNow, useSend } from '../../store/hooks.tsx'
import type { NoteView } from '../../wire/NoteView.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { useSendingTold } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import type { PageView, Passage } from './made-of.ts'

const lines = ({ from, to }: Pick<Passage, 'from' | 'to'>) => from === to ? `Line ${String(from)}` : `Lines ${String(from)} to ${String(to)}`
const where = ({ pin, found }: NoteView) => found === 'lost' || !('page' in pin) ? 'Original passage not found' : found === 'guess' ? `Possible match · ${lines(pin.page)}` : lines(pin.page)
const place = ({ version, from, to }: Passage) => `page note ${String(version)} ${String(from)} ${String(to)}`

function draftAt(name: string): Passage[] {
  const match = /^page note (\d+) (\d+) (\d+)$/.exec(name)
  return match ? [{ version: Number(match[1]), from: Number(match[2]), to: Number(match[3]) }] : []
}

export function PageNotes({ page, at, close }: { page: PageView; at: Passage | null; close: () => void }) {
  const { crew, owner_name: owner } = useBasics()
  const off = useNotNow()
  const say = useSaidHere(true)
  const undoing = useUndoing()
  const { send, stateOf } = useSendingTold()
  const { answer: notes = [], problem } = useAnswer({ notes: { page: page.id } }, { parts: ['notes', 'pages', 'trash'] })
  const [linked] = useWords('note')
  const [open, setOpen] = useState<number | null>(Number(linked) || null)
  const visible = useRef<HTMLElement>(null)
  const note = notes.find(({ id }) => id === open)
  const writing = useDrafts(`page-${String(page.id)}`)
  const [resumed, resume] = useState<Passage | null>(null)
  const chosen = at ?? resumed
  const name = chosen && place(chosen)
  const drafts = Object.keys(writing.drafts).flatMap(draftAt).filter((one) => place(one) !== name)
  const text = name ? writing.drafts[name]?.text ?? '' : ''
  const to = `${name ?? ''} for`
  const recipient = writing.drafts[to]?.text ?? ''
  const adding = useSend()
  const finish = () => { resume(null); close() }
  return (
    <section className="page-notes" ref={visible}>
      <h3>Notes</h3>
      {problem && <Refused>{problem}</Refused>}
      {!chosen && <p>Select words on the page and press N to leave a note.</p>}
      {drafts.map((one) => (
        <Button key={place(one)} look="text" onPress={() => { close(); resume(one) }}>Continue note · {lines(one)}</Button>
      ))}
      {chosen && name && (
        <>
          <Field key={name} label={`Note on ${lines(chosen).toLowerCase()} in version ${String(chosen.version)}`}
            autoFocus lines={3} value={text} onChange={(words) => { writing.write(name, words) }} />
          {!page.private && (
            <Picker<string> label="Who gets this note" none="Page owner" value={recipient ? `crew ${recipient}` : 'default'} off={off}
              choices={[{ id: 'default', name: 'Page owner' }, ...crew.map(({ name }) => ({ id: `crew ${name}`, name }))]}
              onChange={(id) => { writing.write(to, id === 'default' ? '' : id.slice(5), undefined, 'choice') }}
            />
          )}
          {adding.refused && <Refused>{adding.refused}</Refused>}
          <div className="page-note-actions">
            <Button size="small" look="primary" off={off} isPending={adding.isSaving} isDisabled={!text.trim()} onPress={() => {
              const quote = { lines: '', above: '', below: '' }
              adding.send({ add_note: { pin: { page: { page: page.id, ...chosen, quote } }, body: text.trim(), for_who: page.private ? null : recipient || null, picture: null } }, (id) => {
                writing.putAway(name, text)
                writing.putAway(to, recipient)
                if (id !== undefined) setOpen(id)
                finish()
              })
            }}>Add note</Button>
            <Button size="small" look="quiet" onPress={finish}>Close</Button>
          </div>
        </>
      )}
      {note && 'page' in note.pin && !chosen && (
        <OpenNote key={note.id}
          {...{ note, useDrafts, send, stateOf, off }}
          where={where(note)}
          about={<blockquote><Words>{note.pin.page.quote.lines}</Words></blockquote>}
          changed={(number) => <>Version <Words>{number}</Words></>}
          people={{ owner: owner ?? 'You', crew }}
          isSeen={() => !!visible.current}
          onAnswer={(id, words) => say({ answer_note: { note: id, text: words, did: false, change_ref: null } })}
          onSettle={(id, settled) => say({ owner: { settle_note: { note: id, settled } } })}
          onTrash={(id) => {
            const answer = say({ owner: { trash: [{ kind: 'note', id: String(id) }] } }, (events) => {
              if (events) undoing.changed(`Note ${String(id)} was moved to Trash.`, events, [])
            })
            undoing.sent(answer)
            return answer
          }}
          onClose={() => { setOpen(null) }}
        />
      )}
      {notes.length > 0 && <NoteList notes={notes} where={where} now={open} onOpen={(id) => { finish(); setOpen(id) }} />}
    </section>
  )
}
