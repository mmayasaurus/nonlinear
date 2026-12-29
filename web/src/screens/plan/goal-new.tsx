import { useRef, useState, type KeyboardEvent } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import type { Writing } from '../panes/store.ts'
import type { LeadSaving } from './changed.tsx'
import { Bar, Sheet, SheetHead } from './frame.tsx'
import type { GoalView } from './made-of.ts'
import { goalDraft, newLineOf, oneLine, type LeadName } from './words.ts'

/** A field of the goal, by the name of its draft. */
export type UseGoalField = (name: string, shown: string) => Writing

/** Where the answer to each of these is told, in `saving`. A new line has that of its draft. */
export const ASK_FOR_PLAN = 'ask for a plan'
export const takeLinePlace = (line: number) => `take line ${String(line)}`
export const takeWishPlace = (said: number) => `take wish ${String(said)}`

interface GoalNewProps {
  goal: GoalView
  lead: LeadName
  face: string | null
  project: string
  /** The store's own for a field that is there: it says what stood there when the writing began.
      So what somebody else changes meanwhile comes up as a question. */
  useField: UseGoalField
  /** All drafts of the goal. The lines that aren't there yet are among them. */
  writing: Drafting
  /** Throws a draft away, with an Undo: the page's `useThrowAway`, which its `PlanFrame` gets too. It
      has to write a text back with what stood there when it was typed. */
  drop: (name: string) => void
  saving: LeadSaving
  /** Whether the server has all of it. */
  saved: 'saved' | 'saving' | 'only_here'
  off: string | undefined
  /** `name`: that of its draft, which goes with `then`. */
  onAddLine: (text: string, name: string, then: () => void) => void
  onTakeLine: (line: number) => void
  onTakeWish: (said: number) => void
  /** The orchestrator reads the project and writes a plan. Nobody starts. */
  onAsk: () => void
  /** Leaves it. The goal stays a draft. */
  onNotNow: () => void
  onTalk: () => void
}

const states = { saved: 'Draft saved', saving: 'Saving…', only_here: 'Only on this Mac so far' } as const

/** A goal while it is written: what the owner wants, how one sees that it is reached, and the
    owner's own words from the chat. */
export function GoalNew(props: GoalNewProps) {
  return <One key={props.goal.id} {...props} />
}

function One({ goal, lead, face, project, useField, writing, drop, saving, saved, off, onAddLine, onTakeLine, onTakeWish, onAsk, onNotNow, onTalk }: GoalNewProps) {
  const wanted = goalDraft(goal.id, 'text')
  const text = useField(wanted, goal.text)
  const wishes = useNextLine()
  const asking = saving[ASK_FOR_PLAN]
  // What is only written here isn't what the plan would be made for.
  const isUnsaved = saved !== 'saved' || Object.entries(writing.drafts).some(([name, draft]) => name.startsWith(`goal ${String(goal.id)} `) && draft.text.trim() !== '')
  const lacks = text.value.trim() === '' ? 'Say first what you want in the end' : goal.done_means.length === 0 ? 'Say first what “Done” means, in at least one line' : isUnsaved ? 'Not before all that you wrote is saved' : undefined
  return (
    <Sheet
      bar={
        <Bar
          no={<Refused what="Not asked.">{asking?.refused}</Refused>}
          actions={
            <>
              <Button onPress={onNotNow}>Not now</Button>
              <Button look="primary" icon="list" isPending={asking?.isSaving ?? false} off={off ?? lacks} onPress={onAsk}>Ask for a plan</Button>
            </>
          }
        >
          <p><strong>Nobody starts yet.</strong> <Words>{lead.start}</Words> reads the project and writes a plan.</p>
          <p>You look at it, and say yes or no.</p>
        </Bar>
      }
    >
      <SheetHead {...{ lead, face, onTalk }} over={<Words>{project}</Words>} title="A new goal">
        <span role="status" className="lead-saved">{states[saved]}</span>
      </SheetHead>
      <section>
        <h3>What you want in the end</h3>
        <div className="lead-want" onKeyDown={keysOf(text, goal.text, off, () => { drop(wanted) })}>
          <Field label="What you want in the end" hideLabel lines={1} off={off} value={text.value} onChange={(now) => { text.onChange(oneLine(now)) }} onBlur={leaving(text, off)} />
        </div>
      </section>
      <Means {...{ goal, useField, writing, drop, saving, off, onAddLine, onTakeLine }} />
      {goal.wishes.length > 0 && (
        <section>
          <h3>Your words <small>Everybody who works on it gets them just as you wrote them.</small></h3>
          <ul ref={wishes} className="lead-wishes">
            {goal.wishes.map(({ said, text: words, at }) => (
              <li key={said} data-key={said}>
                <div>
                  <p><Words>{`“${words}”`}</Words></p>
                  <p className="lead-wish-when">You, in the chat, <When at={at} /></p>
                  <Refused what="Not taken out.">{saving[takeWishPlace(said)]?.refused}</Refused>
                </div>
                <IconButton icon="close" iconSize={14} label={`Take these words out: ${words}`} size={28} off={off} isPending={saving[takeWishPlace(said)]?.isSaving ?? false} onPress={() => { onTakeWish(said) }} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="lead-fold">
        <Button look="plain" off="Comes later">
          <Icon name="chevron" size={13} color="mut" />
          <span>More options <span>2</span> <small>How big the plan may get, and a second opinion on it</small></span>
        </Button>
      </div>
    </Sheet>
  )
}

/** Enter saves what stands there, and Esc shows again what was there (`shown`). Words that were typed
    can still come back then. While nothing can be saved, all of it stays as it is. */
const keysOf = (field: Writing, shown: string, off: string | undefined, drop: () => void) => (event: KeyboardEvent) => {
  if (event.key === 'Enter') event.preventDefault()
  if (off !== undefined) return
  if (event.key === 'Enter' && field.value.trim() !== '') field.saveShown()
  if (event.key !== 'Escape' || !field.isWritten) return
  if (field.value.trim() === shown.trim()) field.reset()
  else drop()
}
/** One that was emptied has nothing to save: what was there stands there again. */
const leaving = (field: Writing, off: string | undefined) => () => {
  if (off !== undefined) return
  if (field.value.trim() === '') field.reset()
  else field.saveTyped()
}

type MeansProps = Pick<GoalNewProps, 'goal' | 'useField' | 'writing' | 'drop' | 'saving' | 'off' | 'onAddLine' | 'onTakeLine'>

/** How one sees that it is reached, line by line. */
function Means({ goal, useField, writing, drop, saving, off, onAddLine, onTakeLine }: MeansProps) {
  const lines = useNextLine()
  const adds = useRef<HTMLButtonElement>(null)
  /** The new line whose field was opened here. */
  const [entry, setEntry] = useState<string | null>(null)
  /** What was sent last from each. Whoever only leaves a line that was refused doesn't ask for it
      again: Enter does, or other words. */
  const sent = useRef(new Map<string, string>())
  const kept = Object.keys(writing.drafts).filter((name) => newLineOf(name, goal.id) !== null)
  const names = [...new Set([...kept, ...(entry === null ? [] : [entry])])].sort((a, b) => (newLineOf(a, goal.id) ?? 0) - (newLineOf(b, goal.id) ?? 0))
  const isGoing = (name: string) => (saving[name]?.isSaving ?? false) && writing.drafts[name] !== undefined
  const free = () => {
    for (let i = 1; ; i++) {
      const name = goalDraft(goal.id, 'new', i)
      if (!names.includes(name)) return name
    }
  }
  /** `false`: there was nothing to send, or it can't be sent now. */
  const add = (name: string) => {
    const text = writing.drafts[name]?.text ?? ''
    if (text.trim() === '' || off !== undefined) return false
    sent.current.set(name, text)
    onAddLine(text.trim(), name, () => {
      sent.current.delete(name)
      writing.putAway(name, text)
    })
    return true
  }
  /** Esc leaves the field without sending what is in it. */
  const isClosing = useRef(false)
  const close = (name: string) => {
    if ((writing.drafts[name]?.text ?? '').trim() === '') writing.throwAway(name)
    setEntry((now) => (now === name ? null : now))
  }
  return (
    <section>
      <h3>Done means <small>At the end you see each line with its proof.</small></h3>
      <ul ref={lines} className="lead-lines" aria-label="Done means">
        {goal.done_means.map(({ id, text }) => (
          <Line key={id} {...{ id, text, useField, drop, off }} name={goalDraft(goal.id, 'line', id)} taking={saving[takeLinePlace(id)]} onTake={() => { onTakeLine(id) }} />
        ))}
        {names.map((name) => {
          const text = writing.drafts[name]?.text ?? ''
          return (
            <li key={name} data-key={name}>
              <StatusMark kind="todo" size={18} silent />
              <div
                className="lead-line-words"
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    // The next one can be written at once.
                    if (!isGoing(name) && add(name)) setEntry(free())
                  }
                  if (event.key === 'Escape') {
                    isClosing.current = true
                    adds.current?.focus()
                    isClosing.current = false
                    close(name)
                  }
                }}
              >
                {isGoing(name) ? (
                  <p className="lead-line-going"><Words>{text}</Words></p>
                ) : (
                  <Field
                    label="A new line of Done means"
                    hideLabel
                    look="bare"
                    lines={1}
                    placeholder="How one sees that it is reached"
                    autoFocus={name === entry}
                    off={off}
                    value={text}
                    onChange={(now) => { writing.write(name, oneLine(now)) }}
                    onBlur={() => {
                      if (isClosing.current) return
                      if (sent.current.get(name) === text || !add(name)) close(name)
                      else setEntry((now) => (now === name ? null : now))
                    }}
                  />
                )}
                <Refused what="Not added." isKept>{saving[name]?.refused}</Refused>
              </div>
            </li>
          )
        })}
        <li className="lead-line-add">
          <Button ref={adds} look="quiet" icon="plus" off={off} onPress={() => { setEntry(free()) }}>Add a line</Button>
        </li>
      </ul>
    </section>
  )
}

interface LineProps extends Pick<GoalNewProps, 'useField' | 'drop' | 'off'> {
  id: number
  text: string
  name: string
  taking: LeadSaving[string] | undefined
  onTake: () => void
}

function Line({ id, text, name, useField, drop, taking, off, onTake }: LineProps) {
  const field = useField(name, text)
  return (
    <li data-key={id}>
      <StatusMark kind="todo" size={18} silent />
      <div className="lead-line-words" onKeyDown={keysOf(field, text, off, () => { drop(name) })}>
        <Field label="A line of Done means" hideLabel look="bare" lines={1} off={off} value={field.value} onChange={(now) => { field.onChange(oneLine(now)) }} onBlur={leaving(field, off)} />
        <Refused what="Not taken away.">{taking?.refused}</Refused>
      </div>
      <IconButton icon="close" iconSize={14} label={`Take this line away: ${text}`} size={28} off={off} isPending={taking?.isSaving ?? false} onPress={onTake} />
    </li>
  )
}
