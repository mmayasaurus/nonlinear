import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import { NoteList } from '../../parts/notes/notes.tsx'
import { OpenNote } from '../../parts/notes/open-note.tsx'
import { Picker } from '../../parts/picker.tsx'
import { useBasics, useDrafts, useNotNow, useSend, useStore, useUnsaved } from '../../store/hooks.tsx'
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
  const [linked, setLinked] = useWords('note')
  const [open, setOpen] = useState<number | null>(Number(linked) || null)
  const [count, show] = useState(0)
  const [through, keep] = useState(0)
  const first = 5 + Number(open !== null)
  const read = useDocsParts<NoteView>(`page ${String(page.id)}`, Math.max(first, count, through),
    (before, limit) => ({ notes: { page_part: { page: page.id, selected: open, before, limit } } }),
    { parts: ['notes', 'pages', 'trash'] })
  if (read.total !== undefined && through !== read.through) keep(read.through)
  const attention = new Set(read.answers.flatMap((part) => part.attention ?? []))
  const { lines: notes, problem, total } = read
  const visible = useRef<HTMLElement>(null)
  const note = notes.find(({ id }) => id === open)
  const writing = useDrafts(`page-${String(page.id)}`)
  const [resumed, resume] = useState<Passage | null>(() => draftAt(linked)[0] ?? null)
  const chosen = at ?? resumed
  const name = chosen && place(chosen)
  const trouble = (one: Passage) => [place(one), `${place(one)} for`].some((key) => {
    const state = writing.states[key]?.state
    return state === 'refused' || state === 'only_here'
  })
  const drafts = Object.keys(writing.drafts).flatMap(draftAt).filter((one) => place(one) !== name)
  const finish = () => {
    if (linked.startsWith('page note ') && previous.current === linked) choose(null)
    resume(null)
    close()
  }
  const previous = useRef(linked)
  const choose = (id: number | null) => {
    setOpen(id)
    if (linked) {
      const next = id === null ? '' : String(id)
      previous.current = next
      setLinked(next)
    }
  }
  const current = useRef(open)
  useLayoutEffect(() => { current.current = open }, [open])
  const changeLink = useEffectEvent(() => {
    close()
    resume(draftAt(linked)[0] ?? null)
  })
  useLayoutEffect(() => {
    if (previous.current === linked) return
    previous.current = linked
    setOpen(Number(linked) || null)
    changeLink()
  }, [linked])
  return (
    <section className="page-notes" ref={visible} tabIndex={-1}>
      <h3>Notes{total !== undefined && ` (${String(total)})`}</h3>
      {problem && <Refused>{problem}</Refused>}
      {!chosen && offToWrite(off) === undefined && <p>{readOnly ? 'Select words and press N to leave a note.' : 'Select words and choose Note or press ⌥⌘M.'}</p>}
      {drafts.length > 0 && <LongList label="Draft notes" rows={drafts} keep={trouble} step={15}>
        {(shown) => <div className="page-note-drafts">
          {shown.map((one) => (
            <Button key={place(one)} data-key={place(one)} look="text" onPress={() => { close(); resume(one) }}>Continue note · {lines(one)}</Button>
          ))}
        </div>}
      </LongList>}
      {chosen && name && <Composer key={name} {...{ page, chosen, finish, choose }}
        returnTo={() => visible.current?.querySelector<HTMLElement>('.note-thread') ?? visible.current?.querySelector('button') ?? visible.current} />}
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
          onClose={() => { if (visible.current && current.current === note.id) choose(null) }}
        />
      )}
      {notes.length > 0 && total !== undefined && (
        <LongList label="Notes" rows={notes} total={total} first={first} step={15} isLoading={read.isLoading}
          keep={({ id }) => attention.has(id)} active={(note) => note.state !== 'settled'}
          chosen={({ id }) => id === open} onMore={notes.length < total ? show : undefined}>
          {(shown) => <NoteList notes={shown} where={where} now={open} onOpen={(id) => { finish(); choose(id) }} />}
        </LongList>
      )}
    </section>
  )
}

function Composer({ page, chosen, finish, choose, returnTo }: {
  returnTo: ReturnTo
  page: PageView
  chosen: Passage
  finish: () => void
  choose: (id: number) => void
}) {
  const { crew } = useBasics()
  const off = useNotNow()
  const store = useStore()
  const about = `page-${String(page.id)}`
  const writing = useDrafts(about)
  const name = place(chosen)
  const to = `${name} for`
  const text = writing.drafts[name]?.text ?? ''
  const recipient = writing.drafts[to]?.text ?? ''
  const adding = useSend()
  const pending = useUnsaved().some(({ op, needsYou }) => {
    if (needsYou || typeof op !== 'object' || !('add_note' in op)) return false
    const { pin } = op.add_note
    return 'page' in pin && pin.page.page === page.id && place(pin.page) === name
  })
  const box = useGoesAway<HTMLDivElement>(returnTo)
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => { field.current?.focus() }, [chosen])
  return <div ref={box} style={{ display: 'contents' }}>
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
      <Button size="small" look="primary" off={off} isPending={adding.isSaving || pending} isDisabled={!text.trim()} onPress={() => {
        if (pending) return
        const quote = { lines: '', above: '', below: '' }
        adding.send({ add_note: { pin: { page: { page: page.id, ...chosen, quote } }, body: text.trim(), for_who: page.private ? null : recipient || null, picture: null } }, (id) => {
          const now = store.drafts(about).drafts
          if (now[name]?.text !== text || (now[to]?.text ?? '') !== recipient) return
          writing.putAway(name, text)
          writing.putAway(to, recipient)
          if (!field.current) return
          if (id !== undefined) choose(id)
          finish()
        })
      }}>Add note</Button>
      <Button size="small" look="quiet" onPress={finish}>Close</Button>
    </div>
  </div>
}
