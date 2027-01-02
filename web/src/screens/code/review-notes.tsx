import { useCallback, useMemo, useState } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { NoteSign } from '../../parts/notes/notes.tsx'
import { isOnCode } from '../../parts/notes/said.ts'
import { Picker } from '../../parts/picker.tsx'
import { useAnswer, useBasics, useDrafts, useStore } from '../../store/hooks.tsx'
import type { CodeFile } from '../../wire/CodeFile.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { ReviewFile } from '../../wire/ReviewFile.ts'
import type { ReviewThread } from '../../wire/ReviewThread.ts'
import { useSaidHere } from '../panes/said-here.ts'
import { Problem, useSendingTold } from '../panes/sending.tsx'
import { asOneLine } from '../said/folders.ts'
import { markedLines, type Marked } from './changes.tsx'
import { linesOf } from './compare.ts'
import { Writing } from './notes.tsx'
import { useCodeFolders } from './screen.tsx'
import { noteAt, recipientAt } from './review-drafts.ts'
import { agentsForNote } from './use-notes.tsx'

interface Props {
  issue: IssueView
  thread: ReviewThread
  head: string
  file: ReviewFile | undefined
  code: CodeFile | undefined
  off: string | undefined
  append: (words: string) => void
  location: string
  available: (name: string) => () => void
}

export function ReviewNotes({ thread, file, code, ...rest }: Props) {
  const text = file && !file.hidden && code?.kind === 'text' && !code.cut ? code.now : null
  const spot = useMemo(() => {
    if (text === null || thread.outdated || thread.side !== 'now' || thread.to === null) return null
    const from = thread.from ?? thread.to
    const lines = linesOf(text)
    if (from < 1 || from > thread.to || thread.to > lines.length) return null
    return markedLines('now', from, thread.to, lines)
  }, [text, thread])
  if (!file || text === null || !spot) return null
  return <LocalNotes {...rest} {...{ file, text, spot }} thread={thread.id} />
}

function LocalNotes({ issue, thread, head, file, text, spot, off, append, location, available }: Omit<Props, 'file' | 'thread' | 'code'> & {
  file: ReviewFile
  thread: string
  text: string
  spot: Marked
}) {
  const { id } = issue
  const store = useStore()
  const { crew, owner_name: owner } = useBasics()
  const { answer: folders, problem: folderProblem } = useCodeFolders(id)
  const { answer: notes, problem } = useAnswer({ notes: { issue: id } }, { parts: ['notes', 'names', 'trash'] })
  const drafting = useDrafts(id)
  const say = useSaidHere(true)
  const { send, stateOf } = useSendingTold()
  const [writing, write] = useState(false)
  const [chosen, choose] = useState<string>()
  const key = noteAt(thread)
  const recipient = recipientAt(thread)
  const register = useCallback(() => available(key), [available, key])
  const body = drafting.drafts[key]?.text ?? ''
  const asked = drafting.drafts[recipient]?.text
  const holder = issue.claim?.kind === 'work' ? issue.claim.crew : undefined
  const folder = chosen === undefined
    ? folders?.find((one) => holder !== undefined && one.crew.includes(holder)) ?? folders?.[0]
    : folders?.find((one) => one.n === chosen)
  const askable = agentsForNote(crew, issue)
  const to = [asked, holder, ...(folder?.crew ?? [])].find((name) => askable.some((one) => one.name === name)) ?? null
  const mine = notes?.filter(isOnCode).filter((note) => {
    const at = note.pin.lines
    const { above, lines, below } = at.seen ?? at.quote
    // The outside flag belongs to the issue the note is on. A note from another folder is at the same place
    // if the lines around it are the same, too: a `return` stands in many functions.
    return note.author === 'owner' && note.found === 'sure' &&
      at.path === file.path && at.side === spot.side && at.from === spot.from && at.to === spot.to &&
      lines === spot.quote.lines && (at.folder === folder?.n || (above === spot.quote.above && below === spot.quote.below))
  })
  const why = off ?? folderProblem ?? (folder ? undefined : 'This note needs a work folder for the issue.')
  const state = stateOf(key)
  const add = () => {
    if (!folder || why !== undefined || !body.trim()) return
    // The thread supplies a location only. The owner writes the entire request.
    const place = { id, folder: folder.n, against: 'start' } as const
    const { path, was } = file
    send(key, { no: 'Your note wasn’t sent.' }, async () => {
      const look = await store.call({ window: { code_look: place } })
      if (look.head !== head) throw new Error('Choose a work folder at the commit you’re reviewing.')
      const local = await store.call({ window: { code_file: { ...place, path, was, anyway: false } } })
      if (local.kind !== 'text' || local.cut || local.now !== text) throw new Error('Nonlinear couldn’t match this file to the version in your work folder. Open Code to check the lines.')
      await say({ add_note: { pin: { lines: { issue: id, folder: folder.n, path, ...spot } }, body: body.trim(), for_who: to, picture: null } }, () => {
        const same = store.drafts(id).drafts[key]?.text === body
        drafting.putAway(key, body)
        if (same && asked !== undefined) drafting.putAway(recipient, asked)
      })
    }, () => { if (!store.drafts(id).drafts[key]?.text) write(false) })
  }
  const ask = body ? 'Resume draft' : `Ask ${to ?? 'an agent'} to fix this…`
  return (
    <div className="review-post" ref={body && (writing || !why) ? register : undefined}>
      <Problem>{problem}</Problem>
      {mine?.map((note) => (
        <div key={note.id}>
          <div className="review-author">
            <NoteSign number={note.id} state={note.state} found={note.found} />
            <strong>Your note in Nonlinear</strong>
            <Button size="small" look="quiet" label={`Copy to reply at ${location}`} off={offToWrite(off)} onPress={() => { append(note.body) }}>Copy to reply</Button>
          </div>
          <Words>{note.body}</Words>
        </div>
      ))}
      {writing ? <>
        <small>The agent gets your note and the code. GitHub comments aren’t included.</small>
        {folders && folders.length > 1 && <Picker label="Work folder" none="Choose a folder" value={folder?.n ?? null} onChange={choose} caret
          choices={folders.map(({ n, path, crew }) => ({ id: n, name: asOneLine(crew.join(', ')), note: asOneLine(path) }))} />}
        <Writing {...{ spot, askable, to }} people={{ owner: owner ?? 'You', crew }} text={body} off={why}
          onWrite={(words) => { drafting.write(key, words) }}
          onTo={(name) => { drafting.write(recipient, name, undefined, 'choice') }}
          onCancel={() => { write(false) }} onSend={add} isSending={state.isSending} problem={state.problem} />
      </> : (
        <Button size="small" look="quiet" icon="send" label={`${ask} at ${location}`} off={offToWrite(why)} onPress={() => { write(true) }}>
          {ask}
        </Button>
      )}
    </div>
  )
}
