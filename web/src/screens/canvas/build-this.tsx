import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { LongList } from '../../parts/long-list.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { CanvasNote } from '../../parts/notes/said.ts'
import { Picker } from '../../parts/picker.tsx'
import { Tick } from '../../parts/tick.tsx'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import type { CanvasPick } from '../../wire/CanvasPick.ts'
import type { NewFile } from '../../wire/NewFile.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { asksForOpinion } from './ask.tsx'
import { AddThere, CHANGED, FREE, LooksFiled, useChanged, type IssueChoices, type Wanted } from './into-issues.tsx'
import { designSaid } from './picked.ts'
import { askedFor, beginningOf } from './said.ts'

// "Build this": one issue of the design that was picked, with all that whoever builds it needs. What stands here
// is what the issue gets, and nobody is started by it.

/** What goes along as files, drawn when the window opens. */
export interface Drawn {
  files: readonly { says: string; name: string; file: Blob }[]
  picture: Blob | null
  /** What couldn’t be made, and why. */
  missing: readonly string[]
}

/** As one line of “done means”. The note itself stays whole on the canvas. */
const LONGEST = 300
export function lineOf({ id, body }: Pick<CanvasNote, 'id' | 'body'>): string {
  const line = body.replace(/\s+/gu, ' ').trim()
  return line.length > LONGEST ? `${beginningOf(line, LONGEST).trimEnd()}… (see note ${String(id)})` : line
}

/** The notes that can say what “done” means: open, on this design or on all of the canvas, and in no issue yet. With the
    others somebody asked for a screen or an opinion. What an agent wrote says so, wherever the line goes. `isOn`: the
    owner wrote it about this design, and it waits. */
export function linesFor(notes: readonly CanvasNote[], changes: readonly CanvasChange[], design: number): { note: CanvasNote; line: string; isOn: boolean }[] {
  const seen = new Set<string>()
  return notes.flatMap((note) => {
    const { on } = note.pin.canvas.spot
    if (note.state === 'settled' || note.issue !== null || asksForOpinion(note.body) || askedFor(note, changes)) return []
    if (on.length > 0 && !on.some(({ thing }) => thing === design)) return []
    const line = `${lineOf(note)}${note.author === 'owner' ? '' : ` (from a note by ${note.author})`}`
    // A proof names a line, so no two of them are the same.
    const own = seen.has(line.toLowerCase()) ? `${line} (note ${String(note.id)})` : line
    seen.add(line.toLowerCase())
    return [{ note, line: own, isOn: on.length > 0 && note.author === 'owner' && note.state === 'open' }]
  })
}

/** “Phone app” in the middle of a sentence. “TST” and “iOS” stay as they are. */
const inside = (title: string) => (/^\p{Lu}\p{Ll}/u.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title)

export function BuildThis({ canvas, design, now, since, notes, changes, notesProblem, choices, drafting, check, onDraw, keep, onMake, onAdd, onSeparate, onClose, returnTo, off }: {
  canvas: { id: number; title: string }
  /** What was picked when this opened. */
  design: CanvasPick
  /** What is picked at this moment. */
  now: CanvasPick | null
  /** What changed on the canvas since it was picked. */
  since: string | undefined
  notes: readonly CanvasNote[] | undefined
  changes: readonly CanvasChange[]
  notesProblem: string | undefined
  choices: IssueChoices
  drafting: Drafting
  check: string | undefined
  onDraw: (design: CanvasPick) => Promise<Drawn>
  /** Gives the server a file, and gives its hash back. */
  keep: (file: Blob, name: string) => Promise<string>
  onMake: (wanted: Wanted) => Promise<unknown>
  /** Puts it on an issue that is there already. */
  onAdd: (wanted: Wanted, issue: string) => Promise<unknown>
  /** Opens “Turn into issues” instead. */
  onSeparate: () => void
  onClose: () => void
  returnTo: () => HTMLElement | null | undefined
  off: string | undefined
}) {
  // The issue is made of what was picked when this opened, and so are its files. The server refuses it too if that changed.
  const then = design.kept?.version ?? null
  const isChanged = useChanged(design, now)
  const named = `“${design.name}”${then === null ? '' : `, version ${String(then)}`}`
  // Words about another version aren’t for this one.
  const keys = { title: `build title ${String(design.thing)}`, text: `build text ${String(design.thing)} ${String(then ?? 0)}` }
  const first = `The result matches the selected design ${named}.`
  const title = drafting.drafts[keys.title]?.text ?? `Build ${inside(canvas.title)}`
  const text = drafting.drafts[keys.text]?.text ?? designSaid(design, canvas, false)
  const [who, setWho] = useState(FREE)
  const [project, setProject] = useState(choices.project)
  const [looksPicked, setLooksPicked] = useState(true)
  /** What somebody ticked or unticked. */
  const [turned, setTurned] = useState<ReadonlyMap<number, boolean>>(new Map())
  /** Notes that come while this is open are shown, and nobody has read them yet. */
  const [known, setKnown] = useState<ReadonlySet<number>>()
  if (!known && notes) setKnown(new Set(notes.map(({ id }) => id)))
  const lines = linesFor(notes ?? [], changes, design.thing).map((one) => ({ ...one, isOn: turned.get(one.note.id) ?? (one.isOn && known?.has(one.note.id) === true) }))
  const chosen = lines.filter(({ isOn }) => isOn)
  const [drawn, setDrawn] = useState<Drawn & { address: string | undefined }>()
  const draw = useEffectEvent(() => onDraw(design))
  useEffect(() => {
    let isOver = false
    let address: string | undefined
    draw().then(
      (its) => {
        if (isOver) return
        address = its.picture ? URL.createObjectURL(its.picture) : undefined
        setDrawn({ ...its, address })
      },
      (why: unknown) => { if (!isOver) setDrawn({ files: [], picture: null, missing: [why instanceof Error ? why.message : String(why)], address: undefined }) },
    )
    return () => {
      isOver = true
      if (address !== undefined) URL.revokeObjectURL(address)
    }
  }, [])
  /** Each file is sent once. So the same press again is the same request, and makes no second issue. */
  const kept = useRef(new Map<string, string>())
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('build')
  const { found: alike, isFor } = choices.useAlike(title)
  /** The server found one that isn’t shown here yet. */
  const [isRefused, setRefused] = useState(false)
  const close = () => { if (!isSending) onClose() }
  const done = () => {
    drafting.putAway(keys.title, title)
    drafting.putAway(keys.text, text)
    onClose()
  }
  const wanted = (files: readonly NewFile[]): Wanted => ({
    note: null, design: { thing: design.thing, kept: design.kept ?? null }, picture: null, title: title.trim(), description: text.trim(), anyway: (isFor && alike.length > 0) || isRefused, project, owner: who === FREE ? null : who, status: null,
    build: { files, notes: chosen.map(({ note, line }) => ({ note: note.id, line })), doneMeans: looksPicked ? [first] : [] },
  })
  /** There are no files and no lines to tick on an issue that is there already, so the lines go along as words. */
  const add = (issue: string) => {
    const its = wanted([])
    const means = [...(its.build?.doneMeans ?? []), ...chosen.map(({ line }) => line)]
    const description = [its.description, means.length > 0 && `Done means:\n${means.map((line) => `- ${line}`).join('\n')}`].filter(Boolean).join('\n\n')
    send('build', async () => { await onAdd({ ...its, description }, issue) }, done)
  }
  const make = () => {
    if (!drawn) return
    send('build', async () => {
      const files: NewFile[] = []
      for (const { name, file } of drawn.files) {
        const sha = kept.current.get(name) ?? await keep(file, name)
        kept.current.set(name, sha)
        files.push({ name, sha })
      }
      try {
        await onMake(wanted(files))
      } catch (why) {
        if (why instanceof LooksFiled) setRefused(true)
        throw why
      }
    }, done)
  }
  return (
    <Dialog
      title="Build this"
      isOpen
      width={560}
      onClose={close}
      stays={isSending}
      returnTo={returnTo}
      note={then === null ? 'Linked to this design' : `Linked to version ${String(then)}`}
      actions={
        <>
          <Button isDisabled={isSending} onPress={close}>Cancel</Button>
          <Button look="primary" isDisabled={title.trim() === '' || !drawn || !notes} isPending={isSending} off={isChanged ? CHANGED : off} onPress={make}>Create issue</Button>
        </>
      }
    >
      <div className="canvas-form canvas-build" inert={isSending}>
        <div className="canvas-build-head">
          <span className="canvas-build-picture">{drawn?.address !== undefined && <img src={drawn.address} alt={`The design ${named}`} />}</span>
          <div>
            <h3><Words>{[canvas.title, design.name, then === null ? '' : `Version ${String(then)}`].filter(Boolean).join(' · ')}</Words></h3>
            {design.why !== '' && <p><Words>{design.why}</Words></p>}
            <p className="canvas-form-says" role="status">{drawn ? drawn.files.map(({ says }) => says).join(' · ') : 'Preparing the files…'}</p>
          </div>
        </div>
        {isChanged ? <p className="canvas-form-says" role="status">{CHANGED}</p> : since !== undefined && <p className="canvas-form-says" role="status">{since}</p>}
        {drawn?.missing.map((why) => <p key={why} className="canvas-form-says" role="status"><Words>{why}</Words></p>)}
        {check !== undefined && <p className="canvas-form-says" role="status">{check}</p>}
        <Field label="Title" hideLabel look="medium" autoFocus value={title} onChange={(to) => { drafting.write(keys.title, to) }} />
        <Field label="Description" look="medium" lines={3} value={text} onChange={(to) => { drafting.write(keys.text, to) }} />
        <div className="canvas-build-line">
          <span>Project</span>
          <Picker label="Project" caret none="No project" choices={choices.projects} value={project} onChange={setProject} />
        </div>
        <div className="canvas-build-line">
          <span>Who does it</span>
          <Picker label="Who does it" caret none="Whoever is free" choices={choices.who} value={who} onChange={setWho} />
        </div>
        <fieldset>
          <legend>Done means</legend>
          <Tick label={first} isSelected={looksPicked} onChange={setLooksPicked} />
          {lines.length > 0 && (
            <LongList label="Notes for “Done means”" rows={lines} keyOf={({ note }) => note.id} chosen={({ isOn }) => isOn}>
              {(shown) => (
                <ul className="canvas-build-notes">
                  {shown.map(({ note, line, isOn }) => (
                    <li key={note.id} data-key={note.id}>
                      <Tick label={line} isSelected={isOn} onChange={(to) => { setTurned((before) => new Map(before).set(note.id, to)) }} />
                    </li>
                  ))}
                </ul>
              )}
            </LongList>
          )}
          <Problem>{notesProblem}</Problem>
          {!notes && notesProblem === undefined && <p role="status">Loading notes…</p>}
        </fieldset>
        <p><Button look="text" onPress={onSeparate}>Turn into issues…</Button></p>
        <AddThere {...{ alike, isFor }} off={isChanged ? CHANGED : off} onAdd={add} />
        <Problem>{problem}</Problem>
      </div>
    </Dialog>
  )
}
