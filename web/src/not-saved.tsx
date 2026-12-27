import { useEffect, useState } from 'react'
import { OurPortrait, Portrait } from './icons/portraits.tsx'
import { PriorityMark } from './icons/marks.tsx'
import { Ago, useClock } from './parts/ago.tsx'
import { BothValues } from './parts/both-values.tsx'
import { Words } from './parts/long-words.tsx'
import { NotSavedBar, NotSavedList } from './parts/not-saved.tsx'
import { toast } from './parts/toast.tsx'
import { useAnswer, useBasics, useRow, useStore, useUnshown } from './store/hooks.tsx'
import { nameOfChange, nameOfField, nameOfKey, nameOfValue } from './store/named.ts'
import { changesOf, isTyped, writtenIn } from './store/ops.ts'
import type { Unsaved } from './store/store.ts'
import type { Field } from './wire/Field.ts'
import type { HistoryLine } from './wire/HistoryLine.ts'

// "Not saved" is never quiet. Whatever a screen doesn't show by itself comes up here, wherever
// somebody is in the window: once in it, inside `Toasts`.

/** Something short that the server refused. What was there is back already, and the reason is
    all that is left to say. */
const isOnlySaid = ({ state, op }: Unsaved) => state === 'refused' && writtenIn(op).length === 0

/** Somebody writes, or answers something. A question that came up now would take the keys away
    from them. */
const isBusy = () =>
  document.activeElement?.matches('textarea, [contenteditable], input:not([type="checkbox"], [type="radio"])') === true ||
  document.querySelector('.veil, .popup, .pop') !== null

type Both = NonNullable<Unsaved['both']>
type Clashing = Unsaved & { both: Both }
const isClashing = (one: Unsaved | undefined): one is Clashing => one?.state === 'changed' && one.both !== undefined

export function NotSaved() {
  const store = useStore()
  const basics = useBasics()
  const left = useUnshown()
  /** The list, or the two values of one change by its key. */
  const [open, setOpen] = useState<'list' | number>()
  const deciding = left.filter(({ needsYou }) => needsYou)
  const waiting = left.filter(({ needsYou, state }) => !needsYou && state === 'only_here')
  const clashing = left.filter(isClashing).find(({ key }) => key === open)

  useEffect(() => {
    const asked = new Set<number>()
    const onChange = () => {
      const all = store.unshown()
      for (const one of all.filter(isOnlySaid)) {
        if (asked.has(one.key)) continue
        asked.add(one.key)
        const about = store.basics()
        // It stays until somebody has read it: nothing else in the window says it.
        if (about) toast({ text: `${nameOfChange(one.op, about)} isn’t saved.`, note: one.says, wrong: true, stays: true })
        one.drop()
      }
      // Somebody has changed the same just before. That is asked at once, if nothing else is
      // going on. Else the bar says it, until they come to it.
      const [first, ...others] = all.filter(({ needsYou }) => needsYou)
      if (!isClashing(first) || asked.has(first.key)) return
      asked.add(first.key)
      if (others.length === 0 && !isBusy()) setOpen(first.key)
    }
    onChange()
    return store.subscribe(onChange)
  }, [store])

  // The menu of the Mac asks for a page. If nobody took that, the address would be loaded anew,
  // and what isn't saved would be gone.
  useEffect(() => {
    const onGo = (event: Event) => {
      if (event.defaultPrevented || !store.hasUnsaved()) return
      event.preventDefault()
      toast({ text: 'This window stays as it is, because something in it isn’t saved yet.', icon: 'blocked' })
    }
    window.addEventListener('nonlinear:go', onGo)
    return () => {
      window.removeEventListener('nonlinear:go', onGo)
    }
  }, [store])

  const close = () => {
    setOpen(undefined)
  }
  const [first] = deciding
  // What it was opened for may have been saved meanwhile. Then the next one doesn't open it.
  if (open === 'list' ? deciding.length + waiting.length === 0 : open !== undefined && !clashing) close()
  return (
    <>
      {open === undefined && (
        <NotSavedBar
          count={deciding.length}
          waiting={waiting.length}
          onLook={() => {
            setOpen(deciding.length === 1 && waiting.length === 0 && isClashing(first) ? first.key : 'list')
          }}
        />
      )}
      <NotSavedList
        isOpen={open === 'list'}
        onClose={close}
        lines={[...deciding, ...waiting].map((one) => ({
          id: one.key,
          what: nameOfChange(one.op, basics),
          says: one.says,
          texts: writtenIn(one.op).map(({ key, text }) => ({ name: nameOfKey(key), text })),
          ...(one.needsYou && {
            // One press, and a while to take it back.
            onDrop: () => {
              const undo = one.drop()
              toast({ text: `${nameOfChange(one.op, basics)} was let go.`, action: { name: 'Undo', icon: 'undo', onPress: undo } })
            },
          }),
          ...(one.needsYou && !isClashing(one) && store.standing().is !== 'over' && { onAgain: one.again }),
          ...(isClashing(one) && {
            onBoth: () => {
              setOpen(one.key)
            },
          }),
        }))}
      />
      {clashing && <Clash key={clashing.key} one={clashing} onClose={close} />}
    </>
  )
}

function Clash({ one, onClose }: { one: Clashing; onClose: () => void }) {
  const what = changesOf(one.op).find(({ change }) => change.field === one.both.field)?.what
  return what && 'issue' in what ? (
    <ClashOnIssue one={one} id={what.issue} onClose={onClose} />
  ) : (
    <BothOf one={one} sub={one.both.about} onClose={onClose} />
  )
}

/** Of an issue the history says who it was. */
function ClashOnIssue({ one, id, onClose }: { one: Clashing; id: string; onClose: () => void }) {
  const title = useRow(id)?.title
  const { answer } = useAnswer({ window: { history: { issue: id, before: null, limit: 50 } } }, { issues: [id] })
  const last = answer?.find(({ what }) => what === `issue.${one.both.field}`)
  const sub = (
    <>
      {id}
      {title !== undefined && (
        <>
          , <Words>{title}</Words>
        </>
      )}
    </>
  )
  return <BothOf one={one} last={last} sub={sub} onClose={onClose} />
}

function BothOf({
  one: { both, says, answer },
  last,
  sub,
  onClose,
}: {
  one: Clashing
  last?: HistoryLine | undefined
  sub: React.ReactNode
  onClose: () => void
}) {
  const basics = useBasics()
  const today = useClock((now) => new Date(now).toLocaleDateString('sv'))
  const { field, now, mine } = both
  const name = nameOfField(field)
  const decide = (which: 'mine' | 'theirs' | 'both') => () => {
    answer(which)
    onClose()
  }
  const usual = { isOpen: true, onClose, title: titleOf(name, last) }
  if (isTyped(field) && typeof now === 'string' && typeof mine === 'string') {
    return (
      <BothValues
        {...usual}
        texts={[
          {
            title: 'There now',
            face: faceOf(last, basics.crew),
            note: last ? <>{whoOf(last)}, <Ago at={last.at} /></> : 'Saved',
            text: now,
            press: 'Keep what’s there',
            onPress: decide('theirs'),
          },
          {
            title: 'Yours',
            face: <Portrait name="You" owner size={32} silent />,
            note: 'Not saved yet',
            text: mine,
            press: 'Use mine',
            onPress: decide('mine'),
          },
        ]}
        onBoth={decide('both')}
      />
    )
  }
  // Two lists of lines that somebody wrote, each line by itself.
  const [linesNow, myLines] = [linesOf(now), linesOf(mine)]
  if (linesNow !== undefined && myLines !== undefined) {
    return (
      <BothValues
        {...usual}
        texts={[
          {
            title: 'There now',
            face: faceOf(last, basics.crew),
            note: last ? <>{whoOf(last)}, <Ago at={last.at} /></> : 'Saved',
            text: linesNow,
            press: 'Keep what’s there',
            onPress: decide('theirs'),
          },
          {
            title: 'Yours',
            face: <Portrait name="You" owner size={32} silent />,
            note: 'Not saved yet',
            text: myLines,
            press: 'Use mine',
            onPress: decide('mine'),
          },
        ]}
      />
    )
  }
  const [there, picked] = [nameOfValue(field, now, basics, today), nameOfValue(field, mine, basics, today)]
  return (
    <BothValues
      {...usual}
      // If the two have no names, only the server's own sentence says what this is about.
      sub={there === undefined ? says : sub}
      answers={[
        {
          press: there === undefined ? 'Keep what’s there' : `Keep ${there}`,
          note: last ? <>{whoOf(last)} set it <Ago at={last.at} />.</> : 'It is there now.',
          icon: iconOf(field, now),
          onPress: decide('theirs'),
        },
        {
          press: picked === undefined || there === undefined ? 'Change it anyway' : `Change it to ${picked}`,
          note: 'That’s what you wanted.',
          icon: iconOf(field, mine),
          onPress: decide('mine'),
        },
      ]}
    />
  )
}

/** A list of lines as a text, one below the other. Nothing if it is no such list. */
function linesOf(value: unknown): string | undefined {
  if (!Array.isArray(value)) return undefined
  const lines = value.map((one: unknown) =>
    typeof one === 'string' ? one : typeof one === 'object' && one !== null && 'text' in one && typeof one.text === 'string' ? one.text : undefined,
  )
  return lines.every((line) => line !== undefined) ? lines.join('\n') : undefined
}

function titleOf(name: string, last: HistoryLine | undefined): string {
  if (!last) return `The ${name} is another one by now`
  return last.by === 'owner' ? `You changed the ${name} in another window` : `${whoOf(last)} changed the ${name} before you`
}

const whoOf = ({ by }: HistoryLine) => (by === 'owner' ? 'You' : by === 'system' ? 'Nonlinear' : by)

function faceOf(last: HistoryLine | undefined, crew: readonly { name: string; portrait: string | null }[]) {
  if (!last || last.by === 'system') return <OurPortrait size={32} silent />
  if (last.by === 'owner') return <Portrait name="You" owner size={32} silent />
  return <Portrait name={last.by} face={crew.find(({ name }) => name === last.by)?.portrait} size={32} silent />
}

const iconOf = (field: Field, value: unknown) =>
  field === 'priority' && typeof value === 'number' ? <PriorityMark level={value} size={20} silent /> : undefined
