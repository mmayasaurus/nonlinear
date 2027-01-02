import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Tick } from '../../parts/tick.tsx'
import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { CanvasNote } from '../../parts/notes/said.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { beginningOf } from './said.ts'
import { usePicture } from './sketch.tsx'

/** One issue that somebody asks for here. `note`: `null` is the design that was picked. */
export interface Wanted {
  note: CanvasNote | null
  title: string
  description: string
  /** Although there may be one like it already. */
  anyway: boolean
}

/** There may be one like it already. The next press creates it all the same. */
export class LooksFiled extends Error {}

interface Row {
  key: string
  note: CanvasNote | null
  title: string
  from: string
}

/** The longest title that the server takes is much longer. More than this is no title. */
const TITLE = 90
export function titleOf(body: string): string {
  const [first = ''] = body.trim().split('\n')
  const [sentence = first] = first.split(/(?<=[.!?])\s/)
  const line = (sentence.length > TITLE ? `${beginningOf(sentence, TITLE - 1).trimEnd()}…` : sentence).replace(/\.$/, '')
  return line.charAt(0).toUpperCase() + line.slice(1)
}

/** What was said goes along word for word, with who said it, and where it is from. */
export function describe(note: CanvasNote, canvas: { id: number; title: string }): string {
  const said = [{ author: note.author, body: note.body }, ...note.replies].map(({ author, body }) => `**${author === 'owner' ? 'Owner' : author}:** ${body}`)
  return [...said, `From note ${String(note.id)} on canvas ${String(canvas.id)}, “${canvas.title}”.`].join('\n\n')
}

/** "Turn into issues": the design that was picked and every open note, each with a title to change. */
export function IntoIssues({ check, canvas, picked, pickedIssue, issueHref, notes, notesProblem, drafting, getPicture, onMake, onClose, returnTo, off }: {
  canvas: { id: number; title: string }
  check: (selected: Set<number> | null) => string | undefined
  picked: CanvasPick | null
  /** The issue that was made of the design already. */
  pickedIssue: string | null
  issueHref: (issue: string) => string
  /** `undefined`: they aren't there yet, or couldn't be loaded. */
  notes: readonly CanvasNote[] | undefined
  notesProblem: string | undefined
  drafting: Drafting
  getPicture: (sha: string) => Promise<Blob>
  /** Files one, and breaks with the server's words if it can't. */
  onMake: (wanted: Wanted) => Promise<unknown>
  onClose: () => void
  returnTo: () => HTMLElement | null | undefined
  off: string | undefined
}) {
  const rows: Row[] = [
    ...(picked && pickedIssue === null ? [{ key: 'issue pick', note: null, title: `Build “${picked.name}”`, from: 'From the design you picked' }] : []),
    ...(notes ?? []).filter(({ state, issue }) => state !== 'settled' && issue === null).map((note) => ({
      key: `issue ${String(note.id)}`, note, title: titleOf(note.body), from: `From note ${String(note.id)}${note.replies.length === 0 ? '' : `, with ${counted(note.replies.length, 'reply', 'replies')}`}`,
    })),
  ]
  /** At first everything that was there when this opened. What an agent writes meanwhile isn't: nobody
      has read it yet. */
  const [ticked, setTicked] = useState<ReadonlySet<string>>()
  if (!ticked && notes) setTicked(new Set(rows.map(({ key }) => key)))
  const [made, setMade] = useState<ReadonlySet<string>>(new Set())
  const [alike, setAlike] = useState<ReadonlySet<string>>(new Set())
  const { send, stateOf } = useSending()
  const open = rows.filter(({ key }) => !made.has(key))
  const chosen = open.filter(({ key }) => ticked?.has(key))
  const selected = chosen.flatMap(({ note }) => note ? note.pin.canvas.spot.on.map(({ thing }) => thing) : picked ? [picked.thing] : [])
  const summary = chosen.length ? check(chosen.some(({ note }) => note?.pin.canvas.spot.mark === 'whole') ? null : new Set(selected)) : undefined
  const titleFor = ({ key, title }: Row) => drafting.drafts[key]?.text ?? title
  const isSending = rows.some(({ key }) => stateOf(key).isSending)
  const hasEmpty = chosen.some((row) => titleFor(row).trim() === '')
  const isDone = notes !== undefined && (open.length === 0 || (made.size > 0 && chosen.length === 0))
  const list = useNextLine()
  const close = () => { if (!isSending) onClose() }
  const make = () => {
    for (const row of chosen) {
      const title = titleFor(row)
      const description = row.note ? describe(row.note, canvas) : [picked?.why, `The design is “${picked?.name ?? ''}”${picked?.kept?.version ? `, version ${String(picked.kept.version)},` : ''} on canvas ${String(canvas.id)}, “${canvas.title}”.`].filter(Boolean).join('\n\n')
      send(row.key, async () => {
        try {
          await onMake({ note: row.note, title: title.trim(), description, anyway: alike.has(row.key) })
        } catch (why) {
          if (why instanceof LooksFiled) setAlike((before) => new Set([...before, row.key]))
          throw why
        }
      }, () => {
        drafting.putAway(row.key, title)
        setMade((before) => new Set([...before, row.key]))
      })
    }
  }
  return (
    <Dialog
      title="Turn into issues"
      sub="Review the titles first. Each issue includes the note or design you selected and a picture if available."
      isOpen
      width={680}
      onClose={close}
      stays={isSending}
      returnTo={returnTo}
      note={open.length > 0 ? 'The notes stay here and link to their issues.' : undefined}
      actions={
        <>
          {!isDone && <Button isDisabled={isSending} onPress={close}>Cancel</Button>}
          {/* One and the same button, so it keeps the focus when there is nothing left to create. */}
          <Button look="primary" isDisabled={!isDone && (chosen.length === 0 || hasEmpty)} isPending={isSending} off={isDone ? undefined : off} onPress={isDone ? close : make}>{isDone ? 'Done' : `Create ${counted(chosen.length, 'issue')}`}</Button>
        </>
      }
    >
      {summary && <p className="canvas-form-says" role="status">{summary}</p>}
      {picked && pickedIssue !== null && <p className="canvas-into-filed"><Words>{`The design “${picked.name}” is already an issue:`}</Words> <TextLink href={issueHref(pickedIssue)}>{pickedIssue}</TextLink></p>}
      {!notes ? <><Problem>{notesProblem}</Problem>{notesProblem === undefined && <p role="status">Loading notes…</p>}</>
        : open.length === 0
        ? (made.size > 0 || pickedIssue === null) && <Empty title={made.size > 0 ? `${counted(made.size, 'issue')} created` : 'Nothing to turn into an issue'}>{made.size > 0 ? 'You can open the new issues from the canvas.' : 'Write a note or pick a design first.'}</Empty>
        : (
          <ul className="canvas-into" ref={list}>
            {open.map((row) => (
              <li key={row.key} data-key={row.key} tabIndex={-1} aria-label={row.from}>
                <Tick label={`Create an issue ${row.from.charAt(0).toLowerCase()}${row.from.slice(1)}`} hideLabel isSelected={ticked?.has(row.key) === true} onChange={(isOn) => {
                  setTicked((before) => new Set(isOn ? [...(before ?? []), row.key] : [...(before ?? [])].filter((key) => key !== row.key)))
                }} />
                <Spot sha={row.note?.picture ?? null} getPicture={getPicture} />
                <div>
                  <Field label="Title" hideLabel look="medium" value={titleFor(row)} onChange={(to) => { drafting.write(row.key, to) }} />
                  <p>{row.from}</p>
                  <Problem>{stateOf(row.key).problem}</Problem>
                </div>
              </li>
            ))}
          </ul>
        )}
    </Dialog>
  )
}

function Spot({ sha, getPicture }: { sha: string | null; getPicture: (sha: string) => Promise<Blob> }) {
  const address = usePicture(sha, getPicture)
  return <span className="canvas-into-spot">{address !== undefined && <img src={address} alt="" />}</span>
}
