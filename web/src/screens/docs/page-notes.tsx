import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { NoteList } from '../../parts/notes/notes.tsx'
import { OpenNote } from '../../parts/notes/open-note.tsx'
import { Picker } from '../../parts/picker.tsx'
import { useBasics, useDrafts, useNotNow, useSend } from '../../store/hooks.tsx'
import type { NoteView } from '../../wire/NoteView.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { useSendingTold } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { useDocsParts } from './use-docs-parts.ts'
import type { PageView, Passage } from './made-of.ts'

const lines = ({ from, to }: Pick<Passage, 'from' | 'to'>) => from === to ? `Line ${String(from)}` : `Lines ${String(from)} to ${String(to)}`
const where = ({ pin, found }: NoteView) => found === 'lost' || !('page' in pin) ? 'Original passage not found' : found === 'guess' ? `Possible match · ${lines(pin.page)}` : lines(pin.page)
const place = ({ version, from, to }: Passage) => `page note ${String(version)} ${String(from)} ${String(to)}`

function draftAt(name: string): Passage[] {
  const match = /^page note (\d+) (\d+) (\d+)$/.exec(name)
  return match ? [{ version: Number(match[1]), from: Number(match[2]), to: Number(match[3]) }] : []
}

export function PageNotes({ page, at, close, readOnly }: { page: PageView; readOnly: boolean; at: Passage | null; close: () => void }) {
  const { crew, owner_name: owner } = useBasics()
  const off = useNotNow()
  const say = useSaidHere(true)
  const undoing = useUndoing()
  const { send, stateOf } = useSendingTold()
  const [linked] = useWords('note')
  const [open, setOpen] = useState<number | null>(Number(linked) || null)
  const [extra, show] = useState(0)
  const [needed, keep] = useState(0)
  const first = Math.max(5, needed)
  const read = useDocsParts<NoteView>(`page ${String(page.id)} note ${String(open)}`, first + extra,
    (before, limit) => ({ notes: { page_part: { page: page.id, selected: open, before, limit } } }),
    { parts: ['notes', 'pages', 'trash'] })
  if (read.total !== undefined && needed !== read.needed) keep(read.needed)
  const { lines: notes, problem, total } = read
  const visible = useRef<HTMLElement>(null)
  const note = notes.find(({ id }) => id === open)
  const writing = useDrafts(`page-${String(page.id)}`)
  const [resumed, resume] = useState<Passage | null>(null)
  const chosen = at ?? resumed
  const name = chosen && place(chosen)
  const trouble = (one: Passage) => [place(one), `${place(one)} for`].some((key) => {
    const state = writing.states[key]?.state
    return state === 'refused' || state === 'only_here'
  })
  const drafts = Object.keys(writing.drafts).flatMap(draftAt).filter((one) => place(one) !== name)
    .sort((a, b) => Number(trouble(b)) - Number(trouble(a)))
  const text = name ? writing.drafts[name]?.text ?? '' : ''
  const to = `${name ?? ''} for`
  const recipient = writing.drafts[to]?.text ?? ''
  const adding = useSend()
  const active = useRef({ chosen, text, recipient })
  const previous = useRef(linked)
  const field = useRef<HTMLTextAreaElement>(null)
  const finish = () => { adding.forget(); resume(null); close() }
  const changePassage = useEffectEvent(() => { adding.forget() })
  const changeLink = useEffectEvent(finish)
  useLayoutEffect(() => {
    if (active.current.chosen !== chosen) changePassage()
    active.current = { chosen, text, recipient }
    if (previous.current !== linked) {
      previous.current = linked
      setOpen(Number(linked) || null)
      changeLink()
    }
  }, [chosen, text, recipient, linked])
  useLayoutEffect(() => {
    if (chosen) field.current?.focus()
  }, [chosen])
  const [moreDrafts, expand] = useState(0)
  const take = Math.max(5, drafts.filter(trouble).length) + moreDrafts
  const left = (total ?? 0) - notes.length
  return (
    <section className="page-notes" ref={visible}>
      <h3>Notes{total !== undefined && ` (${String(total)})`}</h3>
      {problem && <Refused>{problem}</Refused>}
      {!chosen && <p>{readOnly ? 'Select words and press N to leave a note.' : 'Select words and choose Note or press ⌥⌘M.'}</p>}
      {drafts.length > 5 && <h3>Draft notes ({String(drafts.length)})</h3>}
      {drafts.length > 0 && <div className="page-note-drafts">
        {drafts.slice(0, take).map((one) => (
          <Button key={place(one)} look="text" onPress={() => { adding.forget(); close(); resume(one) }}>Continue note · {lines(one)}</Button>
        ))}
      </div>}
      <More left={drafts.length - take} extra={moreDrafts} show={expand} />
      {chosen && name && (
        <>
          <Field key={name} label={`Note on ${lines(chosen).toLowerCase()} in version ${String(chosen.version)}`}
            inputRef={field} lines={3} value={text} onChange={(words) => { adding.changed(); writing.write(name, words) }} />
          {!page.private && (
            <Picker<string> label="Who gets this note" search={crew.length >= 12 ? 'Find a person' : undefined} none="Page owner" value={recipient ? `crew ${recipient}` : 'default'} off={off}
              choices={[{ id: 'default', name: 'Page owner' }, ...crew.map(({ name }) => ({ id: `crew ${name}`, name }))]}
              onChange={(id) => { adding.changed(); writing.write(to, id === 'default' ? '' : id.slice(5), undefined, 'choice') }}
            />
          )}
          {adding.refused && <Refused>{adding.refused}</Refused>}
          <div className="page-note-actions">
            <Button size="small" look="primary" off={off} isPending={adding.isSaving} isDisabled={!text.trim()} onPress={() => {
              const quote = { lines: '', above: '', below: '' }
              adding.send({ add_note: { pin: { page: { page: page.id, ...chosen, quote } }, body: text.trim(), for_who: page.private ? null : recipient || null, picture: null } }, (id) => {
                writing.putAway(name, text)
                writing.putAway(to, recipient)
                const now = active.current
                if (!visible.current || now.chosen !== chosen || now.text !== text || now.recipient !== recipient) return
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
          about={<blockquote data-open-note={note.id}><Words>{note.pin.page.quote.lines}</Words></blockquote>}
          changed={(number) => <>Version <Words>{number}</Words></>}
          people={{ owner: owner ?? 'You', crew }}
          isSeen={() => !!visible.current?.querySelector(`[data-open-note="${String(note.id)}"]`)}
          onAnswer={(id, words) => say({ answer_note: { note: id, text: words, did: false, change_ref: null } })}
          onSettle={(id, settled) => say({ owner: { settle_note: { note: id, settled } } })}
          onTrash={(id) => {
            const answer = say({ owner: { trash: [{ kind: 'note', id: String(id) }] } }, (events) => {
              if (events) undoing.changed(`Note ${String(id)} was moved to Trash.`, events, [])
            })
            undoing.sent(answer)
            return answer
          }}
          onClose={() => { setOpen((now) => now === note.id ? null : now) }}
        />
      )}
      {notes.length > 0 && <NoteList notes={notes} where={where} now={open} onOpen={(id) => { finish(); setOpen(id) }} />}
      <More left={left} extra={extra} show={show} />
    </section>
  )
}

function More({ left, extra, show }: { left: number; extra: number; show: (count: number) => void }) {
  const count = Math.min(left, 15)
  return <>
    {left > 0 && <Button size="small" look="text" again onPress={() => { show(extra + count) }}>Show {String(count)} more</Button>}
    {extra > 0 && <Button size="small" look="text" onPress={() => { show(0) }}>Show fewer</Button>}
  </>
}
