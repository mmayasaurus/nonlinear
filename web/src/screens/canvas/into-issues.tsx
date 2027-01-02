import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Tick } from '../../parts/tick.tsx'
import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { NewFile } from '../../wire/NewFile.ts'
import type { NoteLine } from '../../wire/NoteLine.ts'
import type { PickedAs } from '../../wire/PickedAs.ts'
import type { CanvasNote } from '../../parts/notes/said.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { counted } from '../said/said.ts'
import { designSaid } from './picked.ts'
import { beginningOf } from './said.ts'
import { usePicture } from './sketch.tsx'

/** What tells one pick from another. A version stays the same whenever it was picked, and a drawing has only the day. */
const whatOf = ({ thing, kept }: CanvasPick) => JSON.stringify([thing, kept?.version === undefined ? kept : { ...kept, change: 0 }])
/** Whether something else was picked since a window opened. Once it was, the files of that window are of another one for
    good. A newer version on the canvas is no reason: the pick stays at its own. */
export function useChanged(design: CanvasPick | null, now: CanvasPick | null) {
  const [isChanged, setChanged] = useState(false)
  if (!isChanged && design && (!now || whatOf(design) !== whatOf(now))) setChanged(true)
  return isChanged
}
export const CHANGED = 'Your pick changed while this was open. Close this window, review the design and try again.'

const CHECKING = 'Checking for similar issues…'

/** One issue that somebody asks for here: of a note, or of the design. */
export interface Wanted {
  note: CanvasNote | null
  /** As this window showed it: its files are of exactly that. */
  design: { thing: number; kept: PickedAs | null } | null
  /** What is attached as its picture. */
  picture: string | null
  title: string
  description: string
  /** Although there may be one like it already. */
  anyway: boolean
  project: number
  /** `null`: whoever is free. */
  owner: string | null
  /** `null`: the usual one of its team. */
  status: number | null
  /** What only “Build this” gives along. Each note adds its line to “done means”. */
  build?: { files: readonly NewFile[]; notes: readonly NoteLine[]; doneMeans: readonly string[] }
}

/** Who an issue can be for, and where it can go. The same people as in “New issue”. */
export interface IssueChoices {
  /** `FREE` first. */
  who: readonly PickerChoice<string>[]
  projects: readonly PickerChoice<number>[]
  /** Where the canvas is. */
  project: number
  statuses: readonly PickerChoice<number>[]
  /** What an issue gets if nobody says anything. */
  status: number | null
  /** What may be the same work already, by a title. */
  useAlike: (title: string) => { found: readonly Alike[]; isFor: boolean }
}
/** Nobody in particular. No agent is called that. */
export const FREE = ' free'

export interface Alike {
  id: string
  title: string
}
/** There may be one like it already. The next press creates it all the same. */
export class LooksFiled extends Error {}

/** One that may be the same work, and a way to put this there instead. While somebody types, the one before stays, so
    that nothing jumps. `isFor`: it was found for the title that stands there now, and only then it can be taken. */
export function AddThere({ alike: [one], isFor, off, onAdd }: { alike: readonly Alike[]; isFor: boolean; off: string | undefined; onAdd: (issue: string) => void }) {
  return (
    <div role="status">
      {one && (
        <div className="canvas-into-same">
          <Icon name="same" size={18} color="acc" />
          <p>Similar issue: <strong>{one.id}</strong>, <Words>{one.title}</Words></p>
          <Button look="text" label={`Add to existing issue ${one.id}`} off={off ?? (isFor ? undefined : CHECKING)} onPress={() => { onAdd(one.id) }}>Add to existing issue</Button>
        </div>
      )}
    </div>
  )
}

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
export function IntoIssues({ check, canvas, now, pickedIssue, issueHref, notes, notesProblem, choices, drafting, getPicture, since, onDraw, onMake, onAdd, onClose, returnTo, off }: {
  canvas: { id: number; title: string }
  check: (selected: Set<number> | null) => string | undefined
  /** What is picked at this moment. */
  now: CanvasPick | null
  /** What changed on the canvas since it was picked. */
  since: string | undefined
  /** The issue that was made of the design already. */
  pickedIssue: string | null
  issueHref: (issue: string) => string
  /** `undefined`: they aren't there yet, or couldn't be loaded. */
  notes: readonly CanvasNote[] | undefined
  notesProblem: string | undefined
  choices: IssueChoices
  drafting: Drafting
  getPicture: (sha: string) => Promise<Blob>
  /** Draws the design and keeps the picture. Breaks with the reason if it can’t. */
  onDraw: (design: CanvasPick) => Promise<string>
  /** Files one, and breaks with the server's words if it can't. */
  onMake: (wanted: Wanted) => Promise<unknown>
  /** Puts it on an issue that is there already. */
  onAdd: (wanted: Wanted, issue: string) => Promise<unknown>
  onClose: () => void
  returnTo: () => HTMLElement | null | undefined
  off: string | undefined
}) {
  const [design] = useState(now)
  const isChanged = useChanged(design, now)
  /** The picture of the design, made when this opened. So it is said before anything is filed if there is none. */
  const [picture, setPicture] = useState<{ sha: string } | { missing: string }>()
  const draw = useEffectEvent(() => (design && pickedIssue === null ? onDraw(design) : null))
  useEffect(() => {
    let isOver = false
    draw()?.then(
      (sha) => { if (!isOver) setPicture({ sha }) },
      (why: unknown) => { if (!isOver) setPicture({ missing: `Couldn’t create the picture. ${why instanceof Error ? why.message : String(why)} You can create the issue without it.` }) },
    )
    return () => { isOver = true }
  }, [])
  const rows: Row[] = [
    ...(design && pickedIssue === null ? [{ key: `issue pick ${String(design.thing)}`, note: null, title: `Build “${design.name}”`, from: 'From the design you picked' }] : []),
    ...(notes ?? []).filter(({ state, issue }) => state !== 'settled' && issue === null).map((note) => ({
      key: `issue ${String(note.id)}`, note, title: titleOf(note.body), from: `From note ${String(note.id)}${note.replies.length === 0 ? '' : `, with ${counted(note.replies.length, 'reply', 'replies')}`}`,
    })),
  ]
  /** At first everything that was there when this opened. What an agent writes meanwhile isn't: nobody
      has read it yet. */
  const [ticked, setTicked] = useState<ReadonlySet<string>>()
  if (!ticked && notes) setTicked(new Set(rows.map(({ key }) => key)))
  const [made, setMade] = useState<ReadonlySet<string>>(new Set())
  /** Of which somebody has seen that there is one like it. */
  const alike = useRef(new Set<string>())
  const [of, setOf] = useState<ReadonlyMap<string, Of>>(new Map())
  const ofRow = ({ key }: Row): Of => of.get(key) ?? { project: choices.project, status: null, owner: null }
  const { send, stateOf } = useSending()
  const open = rows.filter(({ key }) => !made.has(key))
  const isOut = ({ note }: Row) => note === null && isChanged
  const chosen = open.filter((row) => ticked?.has(row.key) && !isOut(row))
  const isPreparing = chosen.some(({ note }) => note === null) && !picture
  const selected = chosen.flatMap(({ note }) => note ? note.pin.canvas.spot.on.map(({ thing }) => thing) : design ? [design.thing] : [])
  const summary = chosen.length ? check(chosen.some(({ note }) => note?.pin.canvas.spot.mark === 'whole') ? null : new Set(selected)) : undefined
  const titleFor = ({ key, title }: Row) => drafting.drafts[key]?.text ?? title
  const isSending = rows.some(({ key }) => stateOf(key).isSending)
  const hasEmpty = chosen.some((row) => titleFor(row).trim() === '')
  const isDone = notes !== undefined && (open.length === 0 || (made.size > 0 && chosen.length === 0))
  const list = useNextLine()
  const close = () => { if (!isSending) onClose() }
  const textOf = (row: Row) => row.note ? describe(row.note, canvas) : design ? designSaid(design, canvas) : ''
  const sendOne = (row: Row, where?: string) => {
    const title = titleFor(row)
    const wanted = {
      note: row.note, design: row.note === null && design ? { thing: design.thing, kept: design.kept ?? null } : null,
      picture: row.note ? row.note.picture : picture && 'sha' in picture ? picture.sha : null, title: title.trim(), description: textOf(row), anyway: alike.current.has(row.key), ...ofRow(row),
    }
    send(row.key, async () => {
      try {
        await (where === undefined ? onMake(wanted) : onAdd(wanted, where))
      } catch (why) {
        if (why instanceof LooksFiled) alike.current.add(row.key)
        throw why
      }
    }, () => {
      drafting.putAway(row.key, title)
      setMade((before) => new Set([...before, row.key]))
    })
  }
  const make = () => { for (const row of chosen) sendOne(row) }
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
          <Button look="primary" isDisabled={!isDone && (chosen.length === 0 || hasEmpty || isPreparing)} isPending={isSending} off={isDone ? undefined : off} onPress={isDone ? close : make}>{isDone ? 'Done' : `Create ${counted(chosen.length, 'issue')}`}</Button>
        </>
      }
    >
      {summary && <p className="canvas-form-says" role="status">{summary}</p>}
      {design && pickedIssue !== null && <p className="canvas-into-filed"><Words>{`The design “${design.name}” is already an issue:`}</Words> <TextLink href={issueHref(pickedIssue)}>{pickedIssue}</TextLink></p>}
      {!notes ? <><Problem>{notesProblem}</Problem>{notesProblem === undefined && <p role="status">Loading notes…</p>}</>
        : open.length === 0
        ? (made.size > 0 || pickedIssue === null) && <Empty title={made.size > 0 ? `${counted(made.size, 'issue')} created` : 'Nothing to turn into an issue'}>{made.size > 0 ? 'You can open the new issues from the canvas.' : 'Write a note or pick a design first.'}</Empty>
        : (
          <ul className="canvas-into" ref={list}>
            {open.map((row) => (
              <Line
                key={row.key}
                {...{ row, choices, getPicture }}
                off={isOut(row) ? CHANGED : off}
                picture={row.note ? row.note.picture : picture && 'sha' in picture ? picture.sha : null}
                says={row.note ? [] : isChanged ? [CHANGED] : [since, !picture ? 'Preparing the picture…' : 'missing' in picture ? picture.missing : undefined].filter((one) => one !== undefined)}
                title={titleFor(row)}
                text={textOf(row)}
                isOn={ticked?.has(row.key) === true && !isOut(row)}
                onTick={(isOn) => {
                  setTicked((before) => new Set(isOn ? [...(before ?? []), row.key] : [...(before ?? [])].filter((key) => key !== row.key)))
                }}
                onTitle={(to) => { drafting.write(row.key, to) }}
                of={ofRow(row)}
                onOf={(to) => { setOf((before) => new Map(before).set(row.key, { ...ofRow(row), ...to })) }}
                onAlike={(is) => { if (is) alike.current.add(row.key); else alike.current.delete(row.key) }}
                onAdd={(issue) => { sendOne(row, issue) }}
                isSending={stateOf(row.key).isSending}
                problem={stateOf(row.key).problem}
              />
            ))}
          </ul>
        )}
    </Dialog>
  )
}

/** What somebody chose for one of them. */
type Of = Pick<Wanted, 'project' | 'status' | 'owner'>

function Line({ row, picture, says, title, text, choices, isOn, onTick, onTitle, of, onOf, onAlike, onAdd, getPicture, isSending, problem, off }: {
  row: Row
  picture: string | null
  /** What to know before it is created. */
  says: readonly string[]
  title: string
  /** What the issue will say. */
  text: string
  choices: IssueChoices
  isOn: boolean
  onTick: (isOn: boolean) => void
  onTitle: (title: string) => void
  of: Of
  onOf: (to: Partial<Of>) => void
  onAlike: (is: boolean) => void
  onAdd: (issue: string) => void
  getPicture: (sha: string) => Promise<Blob>
  isSending: boolean
  problem: string | undefined
  off: string | undefined
}) {
  const { found: alike, isFor } = choices.useAlike(title)
  const has = isFor && alike.length > 0
  const tell = useEffectEvent(onAlike)
  useEffect(() => { tell(has) }, [has])
  const [isShown, setShown] = useState(false)
  return (
    <li data-key={row.key} tabIndex={-1} aria-label={row.from}>
      <Tick label={`Create an issue ${row.from.charAt(0).toLowerCase()}${row.from.slice(1)}`} hideLabel isSelected={isOn} onChange={onTick} />
      <Spot sha={picture} getPicture={getPicture} />
      <div inert={isSending}>
        <Field label="Title" hideLabel look="medium" value={title} onChange={onTitle} />
        <p>{row.from} <Button look="text" size="small" aria-expanded={isShown} onPress={() => { setShown(!isShown) }}>{isShown ? 'Hide the description' : 'Show the description'}</Button></p>
        {says.map((one) => <p key={one} className="canvas-form-says" role="status"><Words>{one}</Words></p>)}
        {isShown && <p className="canvas-into-text"><Words>{text}</Words></p>}
        <div className="canvas-into-of">
          <Picker label="Project" look="pill" none="No project" choices={choices.projects} value={of.project} onChange={(project) => { onOf({ project }) }} />
          <Picker label="Status" look="pill" none="Status" choices={choices.statuses} value={of.status ?? choices.status} onChange={(status) => { onOf({ status }) }} />
          <Picker label="Who does it" look="pill" none="Whoever is free" choices={choices.who} value={of.owner ?? FREE} onChange={(who) => { onOf({ owner: who === FREE ? null : who }) }} />
        </div>
        <AddThere {...{ alike, isFor, off, onAdd }} />
        <Problem>{problem}</Problem>
      </div>
    </li>
  )
}

function Spot({ sha, getPicture }: { sha: string | null; getPicture: (sha: string) => Promise<Blob> }) {
  const address = usePicture(sha, getPicture)
  return <span className="canvas-into-spot">{address !== undefined && <img src={address} alt="" />}</span>
}
