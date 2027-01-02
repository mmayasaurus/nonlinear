import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { OpenNote } from '../../parts/notes/open-note.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import { isOnCode, type CodeNote } from '../../parts/notes/said.ts'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { useAllDrafts, useAnswer, useBasics, useDrafts, useNotNow, useStore } from '../../store/hooks.tsx'
import type { CodeChange } from '../../wire/CodeChange.ts'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { CodeFolder } from '../../wire/CodeFolder.ts'
import type { CodeLook } from '../../wire/CodeLook.ts'
import type { CodeSpot } from '../../wire/CodeSpot.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { NoteView } from '../../wire/NoteView.ts'
import { useSendingTold } from '../panes/sending.tsx'
import { useSaidHere } from '../panes/said-here.ts'
import { useKept } from '../shell/around.ts'
import { useWords } from '../shell/router.tsx'
import { useUndoing } from '../shell/undoing.tsx'
import { LostAmongAll } from '../waiting/lost.tsx'
import { WithoutLines, type Marked, type NotesHere } from './changes.tsx'
import { linesOf } from './compare.ts'
import { Boxes } from './note-box.tsx'
import { AsWritten, Became, LineSign, LostNotes, NotesAside, whereOf, Writing } from './notes.tsx'

// Notes on the code of an issue, with what the store has.

const none: readonly CodeNote[] = []

export function agentsForNote(crew: readonly CrewView[], issue: Pick<IssueView, 'claim' | 'team'> | undefined) {
  return crew
    .filter(({ name, teams, teams_in_trash: gone }) => teams.length + gone.length === 0 || (issue !== undefined && teams.includes(issue.team)) || name === issue?.claim?.crew)
    .map(({ name, on_shift: isHere }) => ({ name, says: isHere ? 'On shift. Gets your note at the next step.' : 'Not on shift. Gets your note next shift.' }))
}

/** The draft of a new note. They are drafts of the issue, so they go along when its ID changes. */
const [TEXT, PLACE, TO] = ['code note', 'code note place', 'code note for']

/** A draft must stay with its work folder, even if only another folder is left. */
export function UnplacedNote({ id, drop, isGone = true }: { id: string; drop: (name: string) => void; isGone?: boolean }) {
  const drafting = useDrafts(id)
  return <YouWereWriting {...drafting} drop={drop} gone={(name) => (isGone && name === TEXT ? 'on lines of code that are no longer here' : null)} />
}

type Draft = Pick<CodeSpot, 'folder' | 'path'> & Marked

const isFile = (path: string, change: CodeChange) => path === change.path || path === change.was

/** The form and "Continue writing" must agree, even after a rename or a switch of folders. */
export function noteOnFile(place: Pick<CodeSpot, 'folder' | 'path'> | null, folder: string, change: CodeChange | undefined) {
  return place?.folder === folder && change !== undefined && isFile(place.path, change)
}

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
function useNotesOf(id: string, look: CodeLook | undefined) {
  const store = useStore()
  const { answer, problem } = useAnswer({ notes: { issue: id } }, { parts: ['notes', 'names', 'trash'] })
  const [placed, place] = useState<{ of: readonly NoteView[]; notes: readonly NoteView[] }>()
  const looked = useRef<CodeLook>(undefined)
  useEffect(() => {
    // The answer itself says where the lines are. Only what changed in the folder since is news.
    const isNews = look !== undefined && looked.current !== undefined && looked.current !== look
    if (look) looked.current = look
    if (!isNews || !answer?.some(isOnCode)) return
    let here = true
    store.call({ notes: { issue: id } }).then(
      (notes) => { if (here) place({ of: answer, notes }) },
      // The last places stay. The page says by itself that the folder can't be read.
      () => undefined,
    )
    return () => { here = false }
  }, [store, id, look, answer])
  const notes = useMemo(() => (placed && placed.of === answer ? placed.notes : answer)?.filter(isOnCode) ?? none, [placed, answer])
  return { notes, problem, isLoading: answer === undefined && problem === undefined }
}

export function useCodeNotes({ id, issue, folder, folders, look, path, goTo, drop }: {
  id: string
  issue: Pick<IssueView, 'claim' | 'team'> | undefined
  folder: CodeFolder | undefined
  folders: readonly CodeFolder[]
  path: string | undefined
  look: CodeLook | undefined
  /** Opens a file, in another work folder too. */
  goTo: (path: string, folder: string) => void
  /** Discards a draft. The page above holds its Undo. */
  drop: (name: string) => void
}) {
  const store = useStore()
  const { crew, owner_name: owner } = useBasics()
  const say = useSaidHere(true)
  const undoing = useUndoing()
  const { send, stateOf } = useSendingTold()
  const off = useNotNow()
  const { notes, problem, isLoading } = useNotesOf(id, look)
  const drafting = useDrafts(id)
  const [open, setOpen] = useKept<number | null>('code-note', null)
  // Reply drafts belong to notes, not issues. Remember which threads were opened here.
  const [threads, remember] = useKept<readonly number[]>('code-threads', [])
  const [isListed, list] = useKept('code-notes', false)
  /** The note that the owner shows the right lines for. */
  const [placing, setPlacing] = useState<number | null>(null)
  const [isPaused, pause] = useState(false)
  /** What is on the page now: a refusal that has no place there becomes a message. */
  const [boxes] = useState(() => new Boxes())
  const lists = useRef(isListed)
  useLayoutEffect(() => { lists.current = isListed }, [isListed])
  const isShown = (note: number) => lists.current || boxes.has(note)
  const openIt = (note: number | null) => {
    if (note !== null) {
      boxes.opens(note)
      if (!threads.includes(note)) remember([...threads, note])
    }
    setOpen(note)
  }
  const write = () => {
    boxes.opens('new')
    setOpen(null)
    pause(false)
  }

  const people: People = { owner: owner ?? 'You', crew }
  const askable = agentsForNote(crew, issue)
  const text = drafting.drafts[TEXT]?.text ?? ''
  const placeText = drafting.drafts[PLACE]?.text
  const place = useMemo(() => readPlace(placeText), [placeText])
  const hasPlace = place !== null && folders.some(({ n }) => n === place.folder)
  const holder = issue?.claim?.kind === 'work' ? issue.claim.crew : undefined
  const chosen = drafting.drafts[TO]?.text
  const to = [chosen, holder, ...(folder?.crew ?? [])].find((name) => askable.some((one) => one.name === name)) ?? null

  const show = (note: CodeNote) => {
    pause(true)
    openIt(note.id)
    goTo(note.pin.lines.path, note.pin.lines.folder)
  }
  const [target, clear] = useWords('note')
  const resumeReply = useEffectEvent((note: CodeNote) => { show(note); clear('') })
  const found = notes.find(({ id }) => String(id) === target)
  useEffect(() => {
    if (!found) return
    const frame = requestAnimationFrame(() => { resumeReply(found) })
    return () => { cancelAnimationFrame(frame) }
  }, [found])
  const close = () => { setOpen(null) }
  const placeAt = (note: number, at: CodeSpot) => {
    send(`note ${String(note)}`, { no: `Note ${String(note)} wasn’t moved.`, isSeen: () => isShown(note), isKept: true }, () => say({ owner: { place_note: { note, at } } }), () => { setPlacing((now) => (now === note ? null : now)) })
  }
  const add = () => {
    if (!place || placeText === undefined || text.trim() === '' || off !== undefined) return
    const { folder: of, path, side, from, to: last, quote } = place
    send('new', { no: 'Your note wasn’t sent.', isSeen: () => boxes.has('new'), isKept: true }, async () => {
      await say({ add_note: { pin: { lines: { issue: id, folder: of, path, side, from, to: last, quote } }, body: text.trim(), for_who: to, picture: null } }, () => {
        // Asked of the store: somebody can have left the page meanwhile, and written on after coming back.
        const { drafts } = store.drafts(id)
        const isSame = drafts[TEXT]?.text === text
        drafting.putAway(TEXT, text)
        // What was written since keeps its lines, or nobody could find it again.
        if (!isSame) return
        drafting.putAway(PLACE, placeText)
        if (chosen !== undefined) drafting.putAway(TO, chosen)
      })
    })
  }

  const threadOf = (note: CodeNote, about: ReactNode) => (
    <OpenNote
      key={note.id}
      {...{ note, people, useDrafts, send, stateOf, off, about }}
      where={whereOf(note)}
      isSeen={() => boxes.has(note.id)}
      onAnswer={(to, words) => say({ answer_note: { note: to, text: words, did: false, change_ref: null } })}
      onSettle={(to, settled) => say({ owner: { settle_note: { note: to, settled } } })}
      onTrash={(which) => {
        const answer = say({ owner: { trash: [{ kind: 'note', id: String(which) }] } }, (events) => {
          if (events) undoing.changed(`Note ${String(which)} was moved to Trash.`, events, [id])
        })
        undoing.sent(answer)
        return answer
      }}
      onClose={close}
    />
  )
  const opened = notes.find((note) => note.id === open)

  const writingHere = (change: CodeChange | undefined) => !isPaused && placing === null &&
    folder !== undefined && (change ? noteOnFile(place, folder.n, change) : place?.folder === folder.n && place.path === path)
  const resume = () => {
    if (!place || !folder) return
    write()
    goTo(place.path, place.folder)
  }
  const writing = (change: CodeChange | undefined) => place && writingHere(change) ? {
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
  } : null
  const belongs = (lines: CodeSpot, change: CodeChange) => (folder !== undefined && noteOnFile(lines, folder.n, change)) ||
    (!folders.some(({ n }) => n === lines.folder) && isFile(lines.path, change))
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
    return {
      places: all.flatMap(({ at }) => at.found === 'lost' ? [] : [at]),
      sign: (id) => {
        const one = all.find(({ note }) => note.id === id)?.note
        return one && <LineSign note={one} isOpen={id === open} onOpen={() => { openIt(id === open ? null : id) }} />
      },
      open: its ? { note: its.note.id, thread: threadOf(its.note, its.at.side === 'now' && <Became note={its.note} now={now} />) }
        // The server gives no place in what is no text, or can't be read now.
        : opened && belongs(opened.pin.lines, change) ? { note: opened.id, thread: threadOf(opened, <AsWritten note={opened} />) } : null,
      lost: all.some(({ at }) => at.found === 'lost') && (
        <LostNotes notes={all.flatMap(({ at, note }) => at.found === 'lost' ? [note] : [])} open={open} onOpen={openIt} />
      ),
      writing: writing(change),
      boxes,
      act: placing === null ? 'Add note' : `Move note ${String(placing)} here`,
      onMark: (marked) => {
        if (!folder) return
        const at = { folder: folder.n, path: change.path, ...marked }
        if (placing !== null) {
          placeAt(placing, { issue: id, ...at })
          return
        }
        if (stateOf('new').isSending) return
        drafting.write(PLACE, JSON.stringify(at), undefined, 'choice')
        write()
      },
      off,
    }
  }

  const openNotes = notes.filter(({ state }) => state !== 'settled')
  return {
    forFile,
    missing: target && !isLoading && !found
      ? problem ?? 'That note is no longer here.' : undefined,
    count: openNotes.length,
    countIn: (change: CodeChange) => openNotes.filter(({ pin: { lines } }) => belongs(lines, change)).length,
    isListed,
    list,
    lost: <>
      <UnplacedNote id={id} drop={drop} isGone={!hasPlace} />
      <LostAmongAll useAllDrafts={useAllDrafts} write={store.write} gone={(about, name) => {
        if (isLoading || problem !== undefined || name !== 'answer' || !about.startsWith('note-')) return null
        const note = Number(about.slice(5))
        if (!threads.includes(note) || notes.some((one) => one.id === note)) return null
        return `a reply to note ${String(note)}, which is no longer here`
      }} />
    </>,
    /** What stands above the file: a note that waits for its text, or for its place. */
    waits: (current: CodeChange | undefined) => placing !== null
      ? { says: `Select the lines for note ${String(placing)}, then press N.`, act: 'Cancel', does: () => { setPlacing(null) } }
      : hasPlace && text !== '' && !writingHere(current)
        ? { says: 'You have an unsent note.', act: 'Continue writing', does: resume }
        : null,
    aside: isListed ? (
      <NotesAside
        {...{ notes, problem, isLoading, open, off }}
        onOpen={show}
        onRight={({ id: note, pin: { lines: { folder: of, path, side, from, to: last } } }, now) => { placeAt(note, { issue: id, folder: of, path, side, from, to: last, quote: now }) }}
        onPlace={(note) => { setPlacing(note.id); setOpen(null); goTo(note.pin.lines.path, note.pin.lines.folder) }}
        onClose={() => { list(false) }}
        stateOf={(note) => stateOf(`note ${String(note.id)}`)}
      />
    ) : undefined,
    /** Keep drafts and replies reachable even when the file leaves the comparison. */
    loose: <WithoutLines notes={{ open: opened ? { note: opened.id, thread: threadOf(opened, <AsWritten note={opened} />) } : null, boxes, writing: writing(undefined) }} />,
  }
}

export type CodeNotes = ReturnType<typeof useCodeNotes>
