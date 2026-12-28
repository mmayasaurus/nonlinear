import { useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { FromOutside, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { useClock, When, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Tick } from '../../parts/tick.tsx'
import { whoDid } from '../history/past.ts'
import { counted } from '../said/said.ts'
import {
  calledInTrash,
  heldInWords,
  keyOf,
  type ShownInTrash,
  type Trash as InTrash,
  type TrashItem,
  type TrashKind,
} from './thrown.ts'
import './trash.css'

export interface TrashProps {
  trash: InTrash
  onPutBack: (item: TrashItem) => void
  /** The one that is being put back now. */
  puttingBack: ShownInTrash | null
  /** Opens `TrashEmpty`. Nothing is removed before that has its answer. */
  onEmpty: () => void
  off?: string | undefined
}

/** The trash. Nothing in it is gone. */
export function Trash({ trash: { items, unfinished }, onPutBack, puttingBack, onEmpty, off }: TrashProps) {
  const busy = puttingBack && keyOf(puttingBack)
  return (
    <div className="thrown">
      <header className="thrown-head">
        <h1>Trash</h1>
        <p>Nothing here is gone. It stays until you empty it.</p>
        {items.length > 0 && (
          <Button icon="trash" onPress={onEmpty} off={off}>
            Empty the trash
          </Button>
        )}
      </header>
      {unfinished && (
        <p className="thrown-unfinished" role="status">
          <StatusMark kind="progress" silent />
          <span>
            Traces of what you removed for good can still be in Nonlinear’s files, because something was reading them.
            It is tried again by itself.
          </span>
        </p>
      )}
      {items.length === 0 ? (
        <Empty icon="trash" title="The trash is empty">
          What you put in the trash stands here, and can be put back.
        </Empty>
      ) : (
        <Scroller label="What is in the trash" className="thrown-scroll">
          <ul>
            {items.map((item) => (
              <li key={keyOf(item)} data-key={keyOf(item)} className="thrown-line">
                <Mark kind={item.kind} />
                <div>
                  <strong>
                    <Words>{calledInTrash(item)}</Words>
                  </strong>
                  <small>
                    <Words>{heldInWords(item)}</Words>
                    {item.outside && <FromOutside />}
                  </small>
                </div>
                <span className="thrown-when">
                  <Words>{whoDid(item.by)}</Words>, <Thrown at={item.at} />
                </span>
                <Button
                  size="snug"
                  icon="undo"
                  label={`Put back ${calledInTrash(item)}`}
                  isPending={busy === keyOf(item)}
                  onPress={() => {
                    onPutBack(item)
                  }}
                  off={off}
                >
                  Put back
                </Button>
              </li>
            ))}
          </ul>
        </Scroller>
      )}
    </div>
  )
}

/** "today at 1:12 PM", and for another day only the day. */
function Thrown({ at }: { at: number }) {
  const isToday = useClock((now) => when(at, now, 'on') === 'today')
  return <When at={at} form={isToday ? 'at' : 'on'} />
}

const icons: Record<Exclude<TrashKind, 'issue' | 'project'>, IconName> = {
  comment: 'comment', file: 'file', label: 'tag', fact: 'brain', crew: 'person', team: 'crew',
}

function Mark({ kind }: { kind: TrashKind }) {
  if (kind === 'issue') return <StatusMark kind="todo" silent />
  if (kind === 'project') return <ProjectMark color="mut" size={18} />
  return <Icon name={icons[kind]} color="mut" />
}

/** What has to be typed before anything is removed for good. */
const WORD = 'remove'

export interface TrashEmptyProps {
  isOpen: boolean
  trash: InTrash
  onClose: () => void
  /** Only what the owner ticked, as the list showed it. It can't be undone. */
  onRemove: (these: ShownInTrash[]) => void
  isRemoving: boolean
  off?: string | undefined
}

/** Emptying the trash: everything is listed, nothing is ticked at first, and a word has to be
    typed. */
export function TrashEmpty(props: TrashEmptyProps) {
  // Each time it opens nothing is ticked, and nothing is typed.
  return props.isOpen ? <Emptying {...props} /> : null
}

function Emptying({ trash, onClose, onRemove, isRemoving, off }: TrashEmptyProps) {
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [typed, setTyped] = useState('')
  const { items, in_backups_until: until, other_copies: copies } = trash
  // Something can be put back meanwhile, in another window. Then it isn't among them any more.
  const chosen = items.filter((item) => ticked.has(keyOf(item)))
  const hasFiles = items.some(({ kind, holds }) => kind === 'file' || holds.files > 0)
  const isAll = chosen.length === items.length
  const isSure = typed.trim().toLowerCase() === WORD
  const close = () => {
    if (!isRemoving) onClose()
  }
  return (
    <Dialog
      title="Remove these for good?"
      width={640}
      isOpen
      onClose={close}
      stays
      note={
        <div className="empty-sure">
          <span aria-hidden="true">
            Type <strong>{WORD}</strong> to go on
          </span>
          <Field
            label={`Type ${WORD} to go on`}
            hideLabel
            look="medium"
            value={typed}
            onChange={setTyped}
            autoComplete="off"
            spellCheck="false"
            off={off}
          />
        </div>
      }
      actions={
        <>
          <Button onPress={close} isDisabled={isRemoving}>
            Cancel
          </Button>
          <Button
            look="danger"
            isDisabled={!isSure || chosen.length === 0}
            isPending={isRemoving}
            onPress={() => {
              onRemove(chosen.map(({ kind, id, at }) => ({ kind, id, at })))
            }}
            off={off}
          >
            {isRemoving
              ? 'Removing…'
              : chosen.length === 0
                ? 'Nothing is ticked'
                : `Remove ${counted(chosen.length, 'thing')} for good`}
          </Button>
        </>
      }
    >
      <div className="empty-top">
        <span>Tick what should go. Everything else stays in the trash.</span>
        <Button
          look="text"
          onPress={() => {
            setTicked(new Set(isAll ? [] : items.map(keyOf)))
          }}
        >
          {isAll ? 'Tick none' : 'Tick all'}
        </Button>
      </div>
      <Scroller label="What is in the trash" className="empty-scroll">
        <ul>
          {items.map((item) => {
            const key = keyOf(item)
            return (
              <li key={key} data-key={key} className="empty-line" data-goes={ticked.has(key) || undefined}>
                <Tick
                  label={`${calledInTrash(item)}. ${heldInWords(item)}`}
                  hideLabel
                  isSelected={ticked.has(key)}
                  onChange={(on) => {
                    const now = new Set(ticked)
                    if (on) now.add(key)
                    else now.delete(key)
                    setTicked(now)
                  }}
                />
                <Mark kind={item.kind} />
                <span className="empty-name">
                  <Words>{calledInTrash(item)}</Words>
                </span>
                <small>
                  <Words>{heldInWords(item)}</Words>
                </small>
              </li>
            )
          })}
        </ul>
      </Scroller>
      <p className="empty-warning">
        <strong>This can’t be undone.</strong> The history still says who did what and when, but the words are gone.{' '}
        {until === null ? (
          'No backup has them.'
        ) : (
          <>
            Backups made up to now still have them, the last one until <When at={until} form="plain" />.
          </>
        )}
        {copies > 0 &&
          ` ${counted(copies, 'other copy', 'other copies')} of the database, from before a start or an upgrade, still ${copies === 1 ? 'has' : 'have'} them too.`}
        {until !== null && hasFiles && ' What was in files stays in the backup folder for as long as that is there.'}
      </p>
    </Dialog>
  )
}
