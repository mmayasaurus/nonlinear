import type { ReactElement } from 'react'
import { priorities, PriorityMark, priorityName } from '../../icons/marks.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { useClock, when } from '../../parts/ago.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { Field } from '../../wire/Field.ts'
import { whoDid } from './past.ts'
import './history.css'

/** Something that has changed again since the change that is to be taken back. As the core
    says it: `ChangedSince` in `crates/wire/src/undone.rs`. */
export interface ChangedSince {
  /** An issue's ID, or what the thing is and its name. */
  what: string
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
  ownerName: string
  faceOf: (name: string) => string | null
  /** Nothing is taken back. Esc does the same. */
  onKeep: () => void
  /** Takes it back anyway. */
  onPutBack: () => void
}

/** It has moved on since. Both values are shown, and nothing is written over by itself. */
export function UndoChanged({ since, ownerName, faceOf, ...rest }: UndoChangedProps) {
  const one = since.length === 1 ? since[0] : undefined
  return one?.by == null ? (
    <Several since={since} {...rest} />
  ) : (
    <One one={one} by={one.by} ownerName={ownerName} faceOf={faceOf} {...rest} />
  )
}

type OneProps = Omit<UndoChangedProps, 'since'> & { one: ChangedSince; by: string }

function One({ one: { field, called, now, back, at, also }, by, ownerName, faceOf, isOpen, onKeep, onPutBack }: OneProps) {
  const time = useClock((clock) => (at === null ? '' : ` ${when(at, clock, 'at')}`))
  const who = whoDid(by)
  const more = also === null ? '' : ` ${also}`
  const about = { title: `The ${called} has changed since then`, isOpen, onClose: onKeep }
  const isLong = [now, back].some((value) => value !== null && (value.length > 60 || value.includes('\n')))
  if (isLong) {
    return (
      <BothValues
        {...about}
        sub={`Pick the one that stays. The other one is kept in the history.${more}`}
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
            onPress: onKeep,
          },
          {
            title: 'Before',
            face: <OurPortrait size={32} silent />,
            note: 'What was there before the change',
            text: back ?? '',
            press: 'Put back the old one',
            onPress: onPutBack,
          },
        ]}
      />
    )
  }
  const did = now === null ? 'took it off' : `set it to ${now}`
  return (
    <BothValues
      {...about}
      sub={<Words>{`${who} ${did}${time}.${more}`}</Words>}
      answers={[
        {
          press: now === null ? 'Keep it without one' : `Keep ${now}`,
          note: 'It stays as it is now.',
          ...markOf(field, now),
          onPress: onKeep,
        },
        {
          press: back === null ? 'Go back to none' : `Put back ${back}`,
          note: 'What it was before the change.',
          ...markOf(field, back),
          onPress: onPutBack,
        },
      ]}
    />
  )
}

function markOf(field: Field | null, value: string | null): { icon?: ReactElement } {
  const level = field === 'priority' ? priorities.find((one) => priorityName(one) === value) : undefined
  return level === undefined ? {} : { icon: <PriorityMark level={level} size={20} silent /> }
}

/** Several things, or only something that would go with it. */
function Several({ isOpen, since, onKeep, onPutBack }: Omit<UndoChangedProps, 'ownerName' | 'faceOf'>) {
  const changed = since.filter(({ by, also }) => by !== null || also === null)
  const title =
    changed.length === 0
      ? 'This would change more than that'
      : changed.length === 1
        ? 'Something has changed since then'
        : `${String(changed.length)} things have changed since then`
  return (
    <Dialog
      title={title}
      sub="Nothing was taken back yet. If you go on, what is there now is written over. It stays in the history."
      isOpen={isOpen}
      onClose={onKeep}
      role="alertdialog"
      stays
      actions={
        <>
          <Button onPress={onKeep}>Keep what’s there</Button>
          <Button onPress={onPutBack}>Put it back anyway</Button>
        </>
      }
    >
      <ul className="past-since">
        {since.map(({ what, called, now, back, also }) => (
          <li key={`${what} ${called}`}>
            <strong>
              <Words>{`${what}, ${called}`}</Words>
            </strong>
            {(now !== null || back !== null) && (
              <span>
                <Words>{`Now: ${now ?? 'nothing'}. Before: ${back ?? 'nothing'}.`}</Words>
              </span>
            )}
            {also !== null && (
              <span>
                <Words>{also}</Words>
              </span>
            )}
          </li>
        ))}
      </ul>
    </Dialog>
  )
}
