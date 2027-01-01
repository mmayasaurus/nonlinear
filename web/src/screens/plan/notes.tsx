import { useId, useState, type KeyboardEvent } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Tick } from '../../parts/tick.tsx'
import { toast } from '../../parts/toast.tsx'
import { Bar, Sheet, SheetHead } from './frame.tsx'
import { Long } from './offer.tsx'
import type { FoundInNotes, NotesTaken, NotesView } from './made-of.ts'
import { foundInWords, noteDraft, oneLine, type LeadName } from './words.ts'

interface NotesProps {
  notes: NotesView
  lead: LeadName
  face: string | null
  project: string
  writing: Drafting
  sending: Sending | undefined
  off: string | undefined
  /** Makes all of them or none. Call `then` once the server has them. */
  onMake: (taken: NotesTaken, then: () => void) => void
  /** Leaves the list. What was changed in it stays. */
  onNotNow: () => void
  onTalk: () => void
}

/** What was found in the owner's notes, to look at before anything is made of it. */
export function Notes(props: NotesProps) {
  // Another list begins anew.
  return <List key={props.notes.offer} {...props} />
}

function List({ notes, lead, face, project, writing, sending, off, onMake, onNotNow, onTalk }: NotesProps) {
  const { offer, found, left_out: leftOut, status } = notes
  const list = useNextLine()
  const isTicked = ({ key, like }: FoundInNotes) => textOf(writing, noteDraft(offer, 'tick', key), like.length > 0 ? 'no' : 'yes') === 'yes'
  /** What was typed. An empty field is no title: then it is the one that was found. */
  const titleOf = ({ key, title }: FoundInNotes) => textOf(writing, noteDraft(offer, 'title', key), title).trim() || title
  const taken = found.filter(isTicked)
  const count = taken.length
  /** The server has them, and the page doesn't show so yet. */
  const [isMade, setMade] = useState(false)
  const isBusy = (sending?.isSaving ?? false) || isMade
  const make = () => {
    if (count === 0 || isBusy || off !== undefined) return
    // Only what this window sent can go. Somebody else can still be choosing in another window.
    const typed = [
      ...taken.map(({ key }) => noteDraft(offer, 'title', key)),
      ...found.map(({ key }) => noteDraft(offer, 'tick', key)),
    ].flatMap((name) => {
      const text = writing.drafts[name]?.text
      return text === undefined ? [] : [[name, text] as const]
    })
    onMake(taken.map((one) => ({ key: one.key, title: titleOf(one) })), () => {
      setMade(true)
      for (const [name, text] of typed) writing.putAway(name, text)
    })
  }
  return (
    <Sheet
      bar={
        <Bar
          no={<Refused what="No issues created." isKept>{sending?.refused}</Refused>}
          actions={
            <>
              <Button isDisabled={isBusy} onPress={onNotNow}>Not now</Button>
              <Button look="primary" icon="check" isDisabled={count === 0} isPending={isBusy} off={off} onPress={make}>
                {count === 0 ? 'Create issues' : count === 1 ? 'Create issue' : `Create ${String(count)} issues`}
              </Button>
            </>
          }
        >
          <p>
            <strong>No issues created yet.</strong>{' '}
            {count === 0 ? 'Select the notes to turn into issues.' : <Words>{`${count === 1 ? 'It goes' : `All ${String(count)} go`} to ${status} in ${project}.`}</Words>}
          </p>
          {count > 0 && <p>{count === 1 ? 'Undo reverses this change.' : 'Undo reverses all these changes together.'}</p>}
        </Bar>
      }
    >
      <SheetHead {...{ lead, face, onTalk }} over="From your notes" title={foundInWords(found)} />
      <p className="lead-intro">
        The original sentence appears below each title. Edit the titles or deselect any issues you don’t want.
        {leftOut > 0 && ` ${String(leftOut)} more ${leftOut === 1 ? 'was' : 'were'} found. Make these first, and then ask for the rest.`}
      </p>
      <ul ref={list} className="lead-lines lead-notes" aria-label="What was found">
        {found.map((one) => (
          <Note
            key={one.key}
            note={one}
            isTicked={isTicked(one)}
            title={textOf(writing, noteDraft(offer, 'title', one.key), one.title)}
            off={off}
            isBusy={isBusy}
            onTick={(isOn) => { sending?.changed?.(); writing.write(noteDraft(offer, 'tick', one.key), isOn ? 'yes' : 'no', '', 'choice') }}
            onTitle={(text) => { sending?.changed?.(); writing.write(noteDraft(offer, 'title', one.key), oneLine(text)) }}
          />
        ))}
      </ul>
    </Sheet>
  )
}

interface NoteProps {
  note: FoundInNotes
  isTicked: boolean
  title: string
  off: string | undefined
  /** They are being made. What is ticked is what was sent. */
  isBusy: boolean
  onTick: (isOn: boolean) => void
  onTitle: (text: string) => void
}

function Note({ note, isTicked, title, off, isBusy, onTick, onTitle }: NoteProps) {
  const sentence = useId()
  const [first, ...others] = note.like
  return (
    <li data-key={note.key} data-off={!isTicked || undefined}>
      <Tick label={`Make an issue of “${title.trim() || note.title}”`} hideLabel isSelected={isTicked} off={off} isDisabled={isBusy} onChange={onTick} />
      <div className="lead-line-words" onKeyDown={toNext}>
        <Field label="Title" hideLabel look="bare" lines={1} placeholder={note.title} aria-describedby={sentence} off={off} value={title} onChange={onTitle} />
        <p><Long id={sentence}>{note.sentence}</Long></p>
        {note.estimate !== undefined && <p>Estimate: {note.estimate}</p>}
      </div>
      {first && (
        <p className="lead-line-note">
          <Icon name="same" size={16} color="prog" />
          <span>Looks like <TextLink href={first.href} look="words">{first.id}</TextLink>{others.length > 0 && ` and ${String(others.length)} more`}</span>
        </p>
      )}
      {!first && note.was_order !== null && <p className="lead-line-note">{note.was_order === 'delete' ? 'Nothing is deleted.' : 'Nothing is done yet.'} It’s only an issue.</p>}
    </li>
  )
}

/** A title is one line. Enter leads to the next one. */
export function toNext(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Enter' || !(event.target instanceof HTMLTextAreaElement)) return
  event.preventDefault()
  const all = [...(event.currentTarget.closest('ul')?.querySelectorAll('textarea') ?? [])]
  all[all.indexOf(event.target) + 1]?.focus()
}

/** After they were made: it says so, and offers the way back for all of them at once. */
export function sayMade(count: number, status: string, onUndo: () => void) {
  toast({ text: `${String(count)} ${count === 1 ? 'issue is' : 'issues are'} in ${status}`, icon: 'check', action: { name: 'Undo', icon: 'undo', onPress: onUndo } })
}
