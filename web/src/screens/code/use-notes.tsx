import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { OpenNote } from '../../parts/notes/open-note.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import { isOnCode, type CodeNote } from '../../parts/notes/said.ts'
import { useAnswer, useBasics, useDrafts, useNotNow, useStanding, useStore } from '../../store/hooks.tsx'
import type { CodeChange } from '../../wire/CodeChange.ts'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeFolder } from '../../wire/CodeFolder.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import type { CodeSpot } from '../../wire/CodeSpot.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { NoteView } from '../../wire/NoteView.ts'
import { useSendingTold } from '../panes/sending.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { useKept } from '../shell/around.ts'
import { useUndoing } from '../shell/undoing.tsx'
import type { Marked, NotesHere } from './changes.tsx'
import { linesOf } from './compare.ts'
import { Became, LineSign, LostNotes, NotesAside, whereOf, Writing } from './notes.tsx'

// Notes on the code of an issue, with what the store has.

const none: readonly CodeNote[] = []

/** The draft of a new note. They are drafts of the issue, so they go along when its ID changes. */
const [TEXT, PLACE, TO] = ['code note', 'code note place', 'code note for']

type Draft = Pick<CodeSpot, 'folder' | 'path'> & Marked

function readPlace(text: string | undefined): Draft | null {
  if (!text) return null
  try {
    const it = JSON.parse(text) as Partial<Draft>
    const isWhole = typeof it.path === 'string' && typeof it.folder === 'string' && typeof it.from === 'number' && typeof it.to === 'number' &&
      (it.side === 'now' || it.side === 'before') && typeof it.quote?.lines === 'string'
    return isWhole ? it as Draft : null
  } catch {
    return null
  }
}

/** All notes on the code of an issue, each with where its lines are after the last look at the folder. */
function useNotesOf(id: string, look: CodeLook | undefined): readonly CodeNote[] {
  const store = useStore()
  const { answer } = useAnswer({ notes: { issue: id } }, { parts: ['notes', 'names', 'trash'] })
  const [placed, place] = useState<{ of: readonly NoteView[]; notes: readonly NoteView[] }>()
  useEffect(() => {
    if (!look || !answer?.some(isOnCode)) return
    let here = true
    store.call({ notes: { issue: id } }).then(
      (notes) => { if (here) place({ of: answer, notes }) },
      // The last places stay. The page says by itself that the folder can't be read.
      () => undefined,
    )
    return () => { here = false }
  }, [store, id, look, answer])
  return useMemo(() => (placed && placed.of === answer ? placed.notes : answer)?.filter(isOnCode) ?? none, [placed, answer])
}

export function useCodeNotes({ id, issue, folder, look, goTo }: {
  id: string
  issue: Pick<IssueView, 'claim' | 'team'> | undefined
  folder: CodeFolder
  look: CodeLook | undefined
  /** Opens a file, in another work folder too. */
  goTo: (path: string, folder: string) => void
}) {
  const { crew, owner_name: owner } = useBasics()
  const say = useSaidHere(true)
  const undoing = useUndoing()
  const { send, stateOf } = useSendingTold()
  const standing = useStanding()
  const notNow = useNotNow()
  const off = standing.is === 'here' ? undefined : notNow
  const notes = useNotesOf(id, look)
  const drafting = useDrafts(id)
  const [open, setOpen] = useKept<number | null>('code-note', null)
  const [isListed, list] = useKept('code-notes', false)
  /** The note that the owner shows the right lines for. */
  const [placing, setPlacing] = useState<number | null>(null)
  const [isPaused, pause] = useState(false)
  const shows = useRef(open)
  useLayoutEffect(() => { shows.current = open }, [open])

  const people: People = { owner: owner ?? 'You', crew }
  const askable = crew
    .filter(({ teams, teams_in_trash: gone }) => teams.length + gone.length === 0 || (issue !== undefined && teams.includes(issue.team)) || folder.crew.includes(issue?.claim?.crew ?? ''))
    .map(({ name, on_shift: isHere }) => ({ name, says: isHere ? 'On shift. Will read your note at the next step.' : 'Off shift. Will read your note on the next shift.' }))
  const text = drafting.drafts[TEXT]?.text ?? ''
  const placeText = drafting.drafts[PLACE]?.text
  const place = useMemo(() => readPlace(placeText), [placeText])
  const holder = issue?.claim?.kind === 'work' ? issue.claim.crew : undefined
  const to = [drafting.drafts[TO]?.text, holder, ...folder.crew].find((name) => askable.some((one) => one.name === name)) ?? null

  const show = (note: CodeNote) => {
    pause(true)
    setOpen(note.id)
    goTo(note.pin.lines.path, note.pin.lines.folder)
  }
  const close = () => { setOpen(null) }
  const placeAt = (note: number, at: CodeSpot) => {
    send(`note ${String(note)}`, { no: `Note ${String(note)} wasn’t moved.`, isKept: true }, () => say({ owner: { place_note: { note, at } } }), () => { setPlacing(null) })
  }
  const add = () => {
    if (!place || placeText === undefined || text.trim() === '' || off !== undefined) return
    const { folder: of, path, side, from, to: last, quote } = place
    send('new', { no: 'Your note wasn’t sent.', isKept: true }, async () => {
      await say({ add_note: { pin: { lines: { issue: id, folder: of, path, side, from, to: last, quote } }, body: text.trim(), for_who: to, picture: null } }, () => {
        drafting.putAway(TEXT, text)
        drafting.putAway(PLACE, placeText)
        const chosen = drafting.drafts[TO]?.text
        if (chosen !== undefined) drafting.putAway(TO, chosen)
      })
    })
  }

  const isFile = (path: string, change: CodeChange) => path === change.path || path === change.was
  const forFile = (change: CodeChange, file: CodeFile | undefined): NotesHere => {
    const byId = new Map(notes.map((note) => [note.id, note]))
    // The places came with the text, so they fit it whatever the list of notes says by now.
    const all = (file?.notes ?? []).flatMap((at) => {
      const note = byId.get(at.note)
      return note && (note.state !== 'settled' || note.id === open) ? [{ at, note: { ...note, found: at.found, pin: { lines: { ...note.pin.lines, from: at.from, to: at.to } } } }] : []
    })
    const its = all.find(({ note }) => note.id === open)
    const now = its && its.at.found !== 'lost'
      ? linesOf((its.at.side === 'now' ? file?.now : file?.before) ?? '').slice(its.at.from - 1, its.at.to).join('') : ''
    const isHere = !isPaused && placing === null && place !== null && place.folder === folder.n && isFile(place.path, change)
    return {
      places: all.flatMap(({ at }) => at.found === 'lost' ? [] : [at]),
      sign: (id) => {
        const one = all.find(({ note }) => note.id === id)?.note
        return one && <LineSign note={one} isOpen={id === open} onOpen={() => { setOpen(id === open ? null : id) }} />
      },
      open: its ? {
        note: its.note.id,
        thread: (
          <OpenNote
            key={its.note.id}
            {...{ note: its.note, people, useDrafts, send, stateOf, off }}
            where={whereOf(its.note)}
            about={its.at.side === 'now' && <Became note={its.note} now={now} />}
            isSeen={() => shows.current === its.note.id}
            onAnswer={(note, words) => say({ answer_note: { note, text: words, did: false, change_ref: null } })}
            onSettle={(note, settled) => say({ owner: { settle_note: { note, settled } } })}
            onTrash={(note) => {
              const answer = say({ owner: { trash: [{ kind: 'note', id: String(note) }] } }, (events) => {
                if (events) undoing.changed(`Note ${String(note)} was moved to Trash.`, events, [id])
              })
              undoing.sent(answer)
              return answer
            }}
            onClose={close}
          />
        ),
      } : null,
      lost: all.some(({ at }) => at.found === 'lost') && (
        <LostNotes notes={all.flatMap(({ at, note }) => at.found === 'lost' ? [note] : [])} open={open} onOpen={setOpen} />
      ),
      writing: isHere ? {
        spot: place,
        form: (
          <Writing
            {...{ spot: place, text, to, askable, people, off }}
            onWrite={(words) => { drafting.write(TEXT, words) }}
            onTo={(name) => { drafting.write(TO, name, undefined, 'choice') }}
            onSend={add}
            onCancel={() => {
              if (text === '') for (const name of [PLACE, TO]) drafting.throwAway(name)
              else pause(true)
            }}
            isSending={stateOf('new').isSending}
            problem={stateOf('new').problem}
          />
        ),
      } : null,
      act: placing === null ? 'Add note' : `Move note ${String(placing)} here`,
      onMark: (marked) => {
        const at = { folder: folder.n, path: change.path, ...marked }
        if (placing !== null) {
          placeAt(placing, { issue: id, ...at })
          return
        }
        if (stateOf('new').isSending) return
        drafting.write(PLACE, JSON.stringify(at), undefined, 'choice')
        setOpen(null)
        pause(false)
      },
      off,
    }
  }

  const openNotes = notes.filter(({ state }) => state !== 'settled')
  return {
    forFile,
    count: openNotes.length,
    countIn: (change: CodeChange) => openNotes.filter(({ pin: { lines } }) => isFile(lines.path, change)).length,
    isListed,
    list,
    /** What stands above the file: a note that waits for its text, or for its place. */
    waits: placing !== null
      ? { says: `Mark the lines that note ${String(placing)} belongs to, then press N.`, act: 'Cancel', does: () => { setPlacing(null) } }
      : place !== null && isPaused && text !== ''
        ? { says: 'You have an unsent note.', act: 'Continue writing', does: () => { setOpen(null); pause(false); goTo(place.path, place.folder) } }
        : null,
    aside: isListed ? (
      <NotesAside
        {...{ notes, open, off }}
        onOpen={show}
        // Without the words of the lines the server takes those that are there now.
        onRight={({ id: note, pin: { lines: { folder: of, path, side, from, to: last } } }) => { placeAt(note, { issue: id, folder: of, path, side, from, to: last, quote: { lines: '', above: '', below: '' } }) }}
        onPlace={(note) => { setPlacing(note.id); setOpen(null); goTo(note.pin.lines.path, note.pin.lines.folder) }}
        onClose={() => { list(false) }}
        stateOf={(note) => stateOf(`note ${String(note.id)}`)}
      />
    ) : undefined,
  }
}

export type CodeNotes = ReturnType<typeof useCodeNotes>
