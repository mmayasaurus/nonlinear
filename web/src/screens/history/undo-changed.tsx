import type { ReactElement } from 'react'
import { priorities, PriorityMark, priorityName } from '../../icons/marks.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { useFocusBack, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import type { Field } from '../../wire/Field.ts'
import { Refused } from '../said/refused.tsx'
import { whoDid } from './past.ts'
import './history.css'

/** Something that has changed again since the change that is to be taken back. As the core
    says it: `ChangedSince` in `crates/wire/src/undone.rs`. This goes when `web/src/wire/` has it. */
export interface ChangedSince {
  /** An issue's ID, or what the thing is and its name. */
  what: string
  /** `null` for the team of an issue, for a claim that began since and would end, and for what
      came into a project or a team since. `called` is `claim` or `contents` then. */
  field: Field | null
  /** What a sentence calls it, after "the". */
  called: string
  now: string | null
  back: string | null
  /** Who made it what it is now, and when. `null` if nobody has changed it. */
  by: string | null
  at: number | null
  /** What else would go with it, as a whole sentence. */
  also: string | null
}

export interface UndoChangedProps {
  isOpen: boolean
  /** Everything that has changed since. At least one. */
  since: readonly ChangedSince[]
  /** The mark of this list, as the server gave it with its no: `shown` in the `detail` of the
      refusal. A yes brings it back, and the server writes nothing over if the list is another
      one by then. */
  shown: string
  ownerName: string
  faceOf: (name: string) => string | null
  /** Nothing is taken back. Esc does the same. */
  onKeep: () => void
  /** Takes it back anyway: the undo again, with this mark as its `anyway`. */
  onPutBack: (shown: string) => void
  /** Where the focus goes if what opened it is gone. Without it: the page itself. */
  returnTo?: ReturnTo
  /** The yes is on its way. Nothing closes the question meanwhile. */
  isGoing?: boolean
  /** Why the server said no to the yes, in its words. The question stays. */
  refused?: string | null
  off?: string | undefined
}

/** It has moved on since. Both values are shown, and nothing is written over by itself. */
export function UndoChanged(props: UndoChangedProps) {
  // Where it came from. The questions below can't know: the second one opens out of the first.
  const back = useFocusBack(props.isOpen, props.returnTo)
  // Another list is another question: no answer of the old one has the focus then, so Enter
  // can't say yes to what nobody has read.
  return <Asked key={props.shown} {...props} returnTo={() => back({ defaultTarget: null })} />
}

type AskedProps = Omit<UndoChangedProps, 'returnTo'> & { returnTo: ReturnTo }

function Asked({ since, ownerName, faceOf, ...rest }: AskedProps) {
  const one = since.length === 1 ? since[0] : undefined
  // One value that somebody set has two answers. A claim that would end, "stuck" and what
  // only goes along have no value to go back to, and are said as a list.
  return one?.by == null || one.field === null || one.field === 'not_stuck' ? (
    <Several since={since} {...rest} />
  ) : (
    <One one={one} by={one.by} ownerName={ownerName} faceOf={faceOf} {...rest} />
  )
}

type OneProps = Omit<AskedProps, 'since'> & { one: ChangedSince; by: string }

function One({
  one: { what, field, called, now, back, at, also }, by, ownerName, faceOf, isOpen, shown, onKeep, onPutBack,
  isGoing = false, refused = null, off, returnTo,
}: OneProps) {
  const time = useClock((clock) => (at === null ? '' : ` ${when(at, clock, 'at')}`))
  const who = whoDid(by)
  const more = also === null ? '' : ` ${also}`
  const no = refused !== null && <Refused what="It wasn’t taken back.">{refused}</Refused>
  const about = {
    // A question names what it is about: it also comes from the history of everything.
    title: `The ${called} of ${what} has changed since then`,
    isOpen,
    returnTo,
    onClose: () => {
      if (!isGoing) onKeep()
    },
  }
  const keep = { onPress: onKeep, isDisabled: isGoing }
  const putBack = {
    onPress: () => {
      onPutBack(shown)
    },
    isPending: isGoing,
    off,
  }
  const isLong = [now, back].some((value) => value !== null && (value.length > 60 || value.includes('\n')))
  if (isLong) {
    return (
      <BothValues
        {...about}
        sub={
          <>
            <Words>{`Pick the one that stays. The other one is kept in the history.${more}`}</Words>
            {no}
          </>
        }
        texts={[
          {
            title: 'There now',
            face: by === 'system' ? (
              <OurPortrait size={32} silent />
            ) : (
              <Portrait name={by === 'owner' ? ownerName : by} face={faceOf(by)} owner={by === 'owner'} size={32} silent />
            ),
            note: `${who} wrote it${time}`,
            text: now ?? '',
            press: 'Keep what’s there',
            ...keep,
          },
          {
            title: 'Before',
            face: <OurPortrait size={32} silent />,
            note: 'What was there before the change',
            text: back ?? '',
            press: 'Put back the old one',
            ...putBack,
          },
        ]}
      />
    )
  }
  const did = now === null ? 'took it off' : `set it to ${now}`
  return (
    <BothValues
      {...about}
      sub={
        <>
          <Words>{`${who} ${did}${time}.${more}`}</Words>
          {no}
        </>
      }
      answers={[
        {
          press: now === null ? 'Keep it without one' : `Keep ${now}`,
          note: 'It stays as it is now.',
          ...markOf(field, now),
          ...keep,
        },
        {
          press: back === null ? 'Go back to none' : `Put back ${back}`,
          note: 'What it was before the change.',
          ...markOf(field, back),
          ...putBack,
        },
      ]}
    />
  )
}

function markOf(field: Field | null, value: string | null): { icon?: ReactElement } {
  const level = field === 'priority' ? priorities.find((one) => priorityName(one) === value) : undefined
  return level === undefined ? {} : { icon: <PriorityMark level={level} size={20} silent /> }
}

const isClaim = ({ field, called }: ChangedSince) => field === null && called === 'claim'
/** It has a value that would be written over. */
const isValue = ({ field, by }: ChangedSince) => field !== null && by !== null

/** What is there now and what would be there again, if those can be said side by side. */
function valuesOf(one: ChangedSince): string | undefined {
  const { field, now, back, also } = one
  if (isClaim(one)) {
    // The core's own sentence says who works on it. Without one, this much is known.
    return also !== null || now === null ? undefined : `${whoDid(now)} works on it by now, and that would end.`
  }
  if (field === 'not_stuck') {
    const stuck = (why: string | null) => (why === null ? 'not stuck' : `stuck, “${why}”`)
    return `Now: ${stuck(now)}. Before: ${stuck(back)}.`
  }
  if (now === null && back === null) return undefined
  return `Now: ${now ?? 'nothing'}. Before: ${back ?? 'nothing'}.`
}

/** Several things, a claim that would end, or only something that would go with it. */
function Several({
  isOpen, since, shown, onKeep, onPutBack, isGoing = false, refused = null, off, returnTo,
}: Omit<AskedProps, 'ownerName' | 'faceOf'>) {
  const changed = since.filter(({ by, also }) => by !== null || also === null)
  const title =
    changed.length === 0
      ? 'This would change more than that'
      : changed.length === 1
        ? 'Something has changed since then'
        : `${String(changed.length)} things have changed since then`
  const [writes, ends] = [since.some(isValue), since.some(isClaim)]
  const then = writes
    ? ends
      ? 'what is there now is written over, and a claim ends'
      : 'what is there now is written over'
    : ends
      ? 'a claim ends'
      : 'this happens as well'
  return (
    <Dialog
      title={title}
      sub={
        // Above the list, which scrolls.
        <>
          {`Nothing was taken back yet. If you go on, ${then}. All of it stays in the history.`}
          {refused !== null && <Refused what="It wasn’t taken back.">{refused}</Refused>}
        </>
      }
      isOpen={isOpen}
      returnTo={returnTo}
      onClose={() => {
        if (!isGoing) onKeep()
      }}
      role="alertdialog"
      stays
      actions={
        <>
          <Button onPress={onKeep} isDisabled={isGoing}>
            Keep what’s there
          </Button>
          <Button
            onPress={() => {
              onPutBack(shown)
            }}
            isPending={isGoing}
            off={off}
          >
            Put it back anyway
          </Button>
        </>
      }
    >
      <ul className="past-since">
        {since.map((one) => {
          const values = valuesOf(one)
          return (
            <li key={`${one.what} ${one.called}`}>
              <strong>
                <Words>{`${one.what}, ${one.called}`}</Words>
              </strong>
              {values !== undefined && (
                <span>
                  <Words>{values}</Words>
                </span>
              )}
              {one.also !== null && (
                <span>
                  <Words>{one.also}</Words>
                </span>
              )}
            </li>
          )
        })}
      </ul>
    </Dialog>
  )
}
