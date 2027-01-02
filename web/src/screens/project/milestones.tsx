import { LongList } from '../../parts/long-list.tsx'
import { MilestoneLines } from '../../parts/actions/lines.tsx'
import { Around } from '../shell/around.ts'
import { use, useEffect, useRef, useState, type RefObject } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { StatusMark } from '../../icons/marks.tsx'
import { offToWrite, whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { endOfMonth } from '../../parts/days.ts'
import { textOf, type Drafting } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { lettersAreShortcuts } from '../../parts/lines.ts'
import { listed } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { number } from '../../parts/number.ts'
import { Opens } from '../../parts/numbers.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Segments } from '../../parts/segments.tsx'
import { useThrowAway } from '../../parts/thrown-away.ts'
import { Title } from '../../parts/title.tsx'
import { WhileHere } from '../../parts/while-here.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import type { MilestoneForm } from '../../wire/MilestoneForm.ts'
import { useRestsForNewWords } from '../crew/rests.ts'
import { Goes } from '../goes.tsx'
import { useStillSays } from '../panes/still-says.ts'
import type { DueBy, Milestone } from '../planning/made-of.ts'
import { Progress, type OnShow } from '../planning/pieces.tsx'
import { dueWords, isFinished, stepWords } from '../planning/words.ts'
import { MoveGrip, useMoving } from '../table/moving.tsx'

/** A milestone as it is written, without what is counted. */
export type Written = Pick<MilestoneForm, 'name' | 'note' | 'due_on' | 'due_by'>

export interface MilestonesProps {
  /** Of one project, in their order. */
  milestones: readonly Milestone[]
  today: string
  onShow: OnShow
  /** The drafts of the project: what is begun of a new milestone, and of a change of one. */
  writing: Drafting
  /** Saves a milestone, or a new one without `from`. `from` is what stands there now, as whoever saves has seen it. */
  onSave: (to: Written, from: Milestone | null) => Promise<unknown>
  /** `before`: the one that it stands before now. `null`: it is the last one. */
  onMove: (milestone: Milestone, before: number | null) => Promise<unknown>
  onNewIssue?: ((milestone: number) => void) | undefined
  onTrash: (milestone: Milestone) => void
  off: string | undefined
}

/** What is begun of a new milestone stands under these names among the drafts of its project, and what is
    begun of a change has the number of the milestone before them. */
const places = ['name', 'note', 'due_on', 'due_by'] as const
const placeOf = (milestone: number | null, place: (typeof places)[number]) => `${milestone === null ? 'new milestone' : `milestone ${String(milestone)}`} ${place}`
/** Which milestone a draft of a day, or of how exact it is, belongs to. */
const dayOf = (name: string) => /^(.+) due_(?:on|by)$/.exec(name)?.[1]
const hasDraft = ({ drafts }: Drafting, milestone: number | null) => places.some((place) => drafts[placeOf(milestone, place)] !== undefined)

const quietly = () => {
  // The window says what was refused, and the list shows what is there.
}

/** The milestones of a project in their order: how far each is, until when, and writing them. */
export function Milestones(props: MilestonesProps & { ref: RefObject<HTMLElement | null> }) {
  const { ref, milestones, today, onMove, writing, off } = props
  const [open, setOpen] = useState<number | 'new' | null>(null)
  const choices = use(Around)?.choices ?? (typeof window === 'undefined' ? '' : window.location.search)
  const chosen = new URLSearchParams(choices).get('milestone')
  useEffect(() => {
    const id = chosen
    if (id && milestones.some((one) => String(one.id) === id)) {
      box.current?.querySelector<HTMLElement>(`[data-key="${id}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [milestones, chosen])
  /** The present one is the first that isn't finished. */
  const here = milestones.find((one) => !isFinished(one))?.id
  const [dropped, keep] = useState<number>()
  const box = useRef<HTMLDivElement>(null)
  const settling = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => { clearTimeout(settling.current) }, [])
  const move: Parameters<typeof useMoving>[0]['onMove'] = ([key], to, place) => {
    const moved = milestones.find(({ id }) => id === Number(key))
    const others = milestones.filter((one) => one !== moved)
    const at = others.findIndex(({ id }) => id === Number(to))
    if (!moved || at < 0 || off !== undefined) return
    const before = others[place === 'before' ? at : at + 1]?.id ?? null
    if (before === (milestones[milestones.indexOf(moved) + 1]?.id ?? null)) return
    // As in the statuses of a team: until the line is drawn at its new place, nothing may have the focus.
    clearTimeout(settling.current)
    settling.current = setTimeout(() => {
      if (document.activeElement === document.body) box.current?.querySelector<HTMLElement>(`[data-key="${String(moved.id)}"]`)?.focus()
    }, 150)
    keep(moved.id)
    onMove(moved, before).catch(quietly)
  }
  const close = () => { setOpen(null) }
  const drop = useThrowAway({
    ...writing,
    between: () => ' ',
    placeAgain: (name) => (dayOf(name) === undefined ? null : name),
    write: (name, text, from) => {
      const day = dayOf(name)
      // Two texts can stand together. A day goes with how exact it is, and a newer one stays.
      if (day === undefined) writing.write(name, text, from)
      else if (!writing.drafts[`${day} due_on`] && !writing.drafts[`${day} due_by`]) writing.write(name, text, from, 'choice')
    },
  })
  const discard = (id: number | null) => { drop(places.map((place) => placeOf(id, place)).filter((name) => writing.drafts[name])) }
  const isBegun = hasDraft(writing, null)
  const add = (
    <Goes key={isBegun ? 'resume' : 'add'} to={ref} className="step-add">
      <Button {...(milestones.length > 0 && { look: 'quiet', size: 'small', icon: 'plus' } as const)} off={offToWrite(off)} onPress={() => { setOpen('new') }}>{isBegun ? 'Resume milestone draft' : 'Add a milestone'}</Button>
      {isBegun && <Button look="quiet" size="small" onPress={() => { discard(null) }}>Discard</Button>}
    </Goes>
  )
  const there = new Set(milestones.map(({ id }) => id))
  // Restoring a milestone later mustn't reopen its editor and take the focus.
  if (typeof open === 'number' && !there.has(open)) close()
  return (
    <>
      <YouWereWriting
        drafts={writing.drafts}
        write={writing.write}
        throwAway={writing.throwAway}
        drop={drop}
        gone={(name) => {
          const [, id, place] = /^milestone (\d+) (name|note)$/.exec(name) ?? []
          return id === undefined || there.has(Number(id)) ? null : `The milestone for this ${place === 'name' ? 'name' : 'note'} is in Trash or was removed.`
        }}
      />
      <div className="course-head">
        <h2>Milestones</h2>
        {milestones.length > 0 && <span className="plan-quiet">{number(milestones.filter(isFinished).length)} of {number(milestones.length)} finished</span>}
        {milestones.length > 0 && open !== 'new' && add}
      </div>
      {milestones.length === 0 && open !== 'new' && (
        <Empty title="No milestones yet" icon="goal" actions={add}>
          The first unfinished milestone is current, even before the project starts. Agents see its issues first when everything else is equal.
        </Empty>
      )}
      {milestones.length > 0 && (
        <div ref={box}>
          <LongList label="Milestones" rows={milestones} first={8}
            chosen={({ id }) => id === dropped || id === open || id === here || String(id) === chosen || hasDraft(writing, id)}>
            {(shown) => <Steps shown={shown} off={off} move={move} dependencies={[milestones, today, here, open, writing, off]}>
              {(one) => (
                <GridListItem key={one.id} id={one.id} textValue={one.name} data-actions className="step">
                  {open === one.id
                    ? <MilestoneForms {...props} onDiscard={() => { discard(one.id) }} from={one} onClose={close} returnTo={() => box.current?.querySelector<HTMLElement>(`[data-key="${String(one.id)}"]`) ?? ref.current} />
                    : <Row {...props} one={one} onDiscard={() => { discard(one.id) }} isHere={one.id === here} onEdit={() => { setOpen(one.id) }} />}
                </GridListItem>
              )}
            </Steps>}
          </LongList>
        </div>
      )}
      {open === 'new' && <div className="step-new"><MilestoneForms {...props} onDiscard={() => { discard(null) }} from={null} onClose={close} returnTo={() => ref.current} /></div>}
    </>
  )
}

function Steps({ shown, off, move, dependencies, children }: {
  shown: readonly Milestone[]
  off: string | undefined
  move: Parameters<typeof useMoving>[0]['onMove']
  dependencies: unknown[]
  children: (one: Milestone) => React.ReactElement
}) {
  const moving = useMoving({
    isDisabled: off !== undefined,
    keys: shown.map(({ id }) => String(id)),
    nameOf: (key) => shown.find(({ id }) => id === Number(key))?.name ?? '',
    onMove: move,
  })
  return <GridList {...moving} {...lettersAreShortcuts} aria-label="Milestones" className="plan-steps" items={shown} dependencies={dependencies}>{children}</GridList>
}

function Row({ one, onNewIssue, today, isHere, onShow, onTrash, onEdit, onDiscard, writing, off }: MilestonesProps & { one: Milestone; isHere: boolean; onEdit: () => void; onDiscard: () => void }) {
  const { id, name, note, all, done, begun } = one
  const isDone = isFinished(one)
  const isBegun = hasDraft(writing, id)
  const of = { milestone: id }
  return (
    <>
      <MoveGrip name={name} />
      <StatusMark kind={isDone ? 'done' : isHere ? 'progress' : 'todo'} name={isDone ? 'Finished' : isHere ? 'Current milestone' : 'Not finished'} />
      <div className="step-words">
        <div className="step-name"><Title>{name}</Title>{isHere && <span className="step-now">Now</span>}</div>
        <div className="plan-quiet">{stepWords(one, today)}{note !== '' && <> · <Words>{note}</Words></>}</div>
      </div>
      <Progress done={done} all={all} />
      <div className="step-count">
        {all === 0 ? <span className="plan-quiet">{isDone ? 'No issues left' : 'No issues yet'}</span> : (
          <>
            <span className="plan-whole"><Opens label={`${number(done)} of ${number(all)} done in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'all', null) }}><strong>{number(done)} of {number(all)}</strong> done</Opens>{begun > 0 && ','}</span>
            {begun > 0 && <> <Opens label={`${number(begun)} begun in ${name}: show the issues`} off={off} onPress={() => { onShow(of, 'begun', null) }}>{number(begun)} begun</Opens></>}
          </>
        )}
      </div>
      <Actions name={name} label={`More about ${name}`}>
        <MilestoneLines href={`/project/${String(one.project)}?milestone=${String(id)}`}
          add={onNewIssue && (() => { onNewIssue(id) })} edit={onEdit} discard={isBegun ? onDiscard : undefined}
          trash={() => { onTrash(one) }} off={off} />
      </Actions>
    </>
  )
}

const precisions: readonly { id: DueBy; name: string }[] = [{ id: 'day', name: 'Day' }, { id: 'month', name: 'Month' }, { id: 'quarter', name: 'Quarter' }, { id: 'year', name: 'Year' }]

/** What stands there now, of all that differs from what was written here. */
function savedWords({ name, note, due_on, due_by }: Milestone, others: readonly (typeof places)[number][], today: string): string {
  const day = due_on === null ? 'no due date' : `due ${dueWords(due_on, due_by, today)}`
  return listed([
    ...(others.includes('name') ? [`the name “${name}”`] : []),
    ...(others.includes('note') ? [note === '' ? 'no note' : `the note “${note}”`] : []),
    ...(others.includes('due_on') || others.includes('due_by') ? [day] : []),
  ])
}

/** The last day of the time that is meant. */
function endOf(day: string, by: DueBy): string {
  if (by === 'day') return day
  const [year = '', month = ''] = day.split('-')
  const parts = { month: 1, quarter: 3, half: 6, year: 12 }[by]
  return endOfMonth(`${year}-${String(Math.ceil(Number(month) / parts) * parts).padStart(2, '0')}-01`)
}

/** What a new milestone is written in, or another one is changed in. It stands where the milestone does. */
function MilestoneForms({ from, today, writing, onDiscard, onSave, onClose, returnTo, off }: MilestonesProps & { from: Milestone | null; onDiscard: () => void; onClose: () => void; returnTo: ReturnTo }) {
  const [isSaving, setSaving] = useState(false)
  const sent = useSentIt(isSaving)
  /** Whoever closes it here does that themselves. The milestone can also go to Trash in another window. */
  const isClosed = useRef(false)
  const box = useGoesAway<HTMLElement>(returnTo, () => isClosed.current || sent.isOwn())
  const id = from?.id ?? null
  const [refused, setRefused] = useState<string>()
  const shown = { name: from?.name ?? '', note: from?.note ?? '', due_on: from?.due_on ?? '', due_by: from?.due_by ?? 'day' }
  const now = (place: keyof typeof shown) => textOf(writing, placeOf(id, place), shown[place])
  const [name, note, due] = [now('name'), now('note'), now('due_on')]
  const by = [...precisions.map((one) => one.id), 'half' as const].find((one) => one === now('due_by')) ?? 'day'
  const isUnchanged = useStillSays(JSON.stringify([name, note, due, by]))
  /** What another window has changed since the writing here began. Only saving on purpose replaces that. */
  const others = from === null || isSaving ? [] : places.filter((place) => {
    const draft = writing.drafts[placeOf(id, place)]
    return draft !== undefined && draft.from !== shown[place] && draft.text !== shown[place]
  })
  const hasConflict = others.length > 0
  const { begins, isStill } = useRestsForNewWords(hasConflict ? JSON.stringify(shown) : '')
  const close = () => {
    isClosed.current = true
    onClose()
  }
  const write = (place: keyof typeof shown, text: string, isPicked = false) => {
    sent.typed()
    setRefused(undefined)
    writing.write(placeOf(id, place), text, shown[place], isPicked ? 'choice' : 'words')
  }
  const save = () => {
    if (isSaving || off !== undefined || name.trim() === '') return
    setSaving(true)
    setRefused(undefined)
    sent.sent()
    const written = { name, note, due_on: due, due_by: by }
    // The server refuses it if somebody changes it in this moment. What they changed before is said below.
    const saved = { name: name.trim(), note: note.trim(), due_on: due, due_by: due === '' ? 'day' as const : by }
    onSave({ ...saved, due_on: due || null }, from).then(() => {
      const canClose = isUnchanged()
      sent.taken()
      for (const place of places) writing.putAway(placeOf(id, place), written[place], saved[place])
      setSaving(false)
      if (canClose) close()
    }, (why: unknown) => {
      setSaving(false)
      setRefused(why instanceof Error && why.message ? why.message : 'Couldn’t save.')
    })
  }
  /** What was written stays a draft. While it is on its way the form stays: a no is said here. */
  const cancel = () => {
    if (isSaving) return
    for (const place of places) {
      const draft = writing.drafts[placeOf(id, place)]
      // Nothing is left to go on with where it says what stands there now, or how exact no day is.
      if (draft && (draft.text === shown[place] || (place === 'due_by' && due === ''))) writing.throwAway(placeOf(id, place))
    }
    close()
  }
  return (
    <section
      ref={box}
      className="step-form"
      aria-label={from ? `Edit ${from.name}` : 'New milestone'}
      data-keeps-escape=""
      onKeyDown={(event) => {
        // The list around it has keys of its own, and none of them is meant here.
        event.stopPropagation()
        if (event.key === 'Escape') cancel()
        else if (event.key === 'Enter' && event.target instanceof HTMLInputElement) { if (!hasConflict) save() }
        else return
        event.preventDefault()
      }}
    >
      <div className="step-form-line">
        <Field label="Name" hideLabel look="medium" placeholder="Name" autoFocus off={whileAway(off)} value={name} onChange={(text) => { write('name', text) }} />
        <Field label="Note" hideLabel look="medium" placeholder="Short note (optional)" off={whileAway(off)} value={note} onChange={(text) => { write('note', text) }} />
      </div>
      <div className="step-form-line">
        <DayPick
          label="Due date"
          side="bottom start"
          today={today}
          value={due === '' ? null : due}
          onChange={(day) => { write('due_on', day === null ? '' : endOf(day, by), true) }}
          button={<Button icon="calendar" size="medium" label={due === '' ? 'Set a due date' : `Due date: ${dueWords(due, by, today)}`}>{due === '' ? 'Due date' : dueWords(due, by, today)}</Button>}
        />
        {due !== '' && (
          <Segments
            label="Date precision"
            choices={precisions}
            value={by === 'half' ? null : by}
            onChange={(to) => {
              write('due_by', to, true)
              write('due_on', endOf(due, to), true)
            }}
          />
        )}
        <span className="step-form-ends">
          <Button size="medium" onPress={cancel}>Cancel</Button>
          <Button size="medium" look="primary" off={off} isPending={isSaving} isDisabled={name.trim() === ''} onPressStart={begins} onPress={() => { if (isStill()) save() }}>
            {hasConflict ? 'Use mine' : from ? 'Save' : 'Add milestone'}
          </Button>
        </span>
      </div>
      {from && hasConflict && (
        <WhileHere className="step-form-conflict" returnTo={(form) => form.querySelector('input')}>
          <p role="alert">This milestone changed in another window. Saved changes: <Words>{savedWords(from, others, today)}</Words></p>
          <Button size="small" onPressStart={begins} onPress={() => { if (isStill()) onDiscard() }}>Keep current</Button>
        </WhileHere>
      )}
      <Refused what="Not saved." isKept>{refused}</Refused>
    </section>
  )
}
