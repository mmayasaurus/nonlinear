import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import type { IconName } from '../../icons/icons.ts'
import { FromOutside, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { useClock, When, when } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { clockNow } from '../../parts/clock.ts'
import { dayAt } from '../../parts/days.ts'
import { useChosen } from '../../parts/chosen.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { matches, normalize } from '../../parts/find-words.ts'
import { restKeys, useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { RestOf } from '../../parts/long-list.tsx'
import { useWindowed, Windowed } from '../../parts/windowed.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { Tick } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { ShownInTrash } from '../../wire/ShownInTrash.ts'
import type { Trash as InTrash } from '../../wire/Trash.ts'
import type { TrashItem } from '../../wire/TrashItem.ts'
import type { TrashKind } from '../../wire/TrashKind.ts'
import { useRestsForNewWords } from '../crew/rests.ts'
import { whoDid } from '../history/past.ts'
import { Quiet } from '../panes/panes.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import {
  calledInTrash,
  draftsFor,
  goesOnlyWith,
  heldInWords,
  keptElsewhere,
  keyOf,
  stillThere,
  type DraftQuestion,
} from './thrown.ts'
import './trash.css'

/** Something that wasn't put back. */
export interface NotBack {
  key: number
  /** What it is called. Nothing if it isn't in the trash any more. */
  what?: string
  /** Why, and what to do, in the server's words. */
  says: string
  /** Lets go of it, once somebody has read it. */
  onDrop?: (() => void) | undefined
}

export interface TrashProps {
  trash: InTrash
  onPutBack: (items: TrashItem[]) => void
  /** Those that are being put back now: a second one can be pressed while the first one goes. */
  puttingBack: readonly ShownInTrash[]
  /** Opens `TrashEmpty`. Nothing is removed before that has its answer. */
  onEmpty: () => void
  /** What the server didn't put back. Each stays until it is let go, or tried again. */
  refused?: readonly NotBack[]
  /** Why the trash can't be read just now, in the server's words. What was read before stays. */
  problem?: string | undefined
  off?: string | undefined
}

const kinds: Record<TrashKind, string> = {
  canvas: 'Canvas', note: 'Note', issue: 'Issue', comment: 'Comment', file: 'File', link: 'Link',
  project: 'Project', label: 'Label', status: 'Status', template: 'Issue template', automation: 'Automation',
  initiative: 'Initiative', house_rule: 'Rule for agents', milestone: 'Milestone', fact: 'Shared brain',
  crew: 'Agent', team: 'Team', view: 'Saved view', own_field: 'Custom field', chat: 'Chat',
  message: 'Room message', page: 'Page', docs_folder: 'Folder in Docs', look: 'Saved look',
  // eslint-disable-next-line no-restricted-syntax -- a kind of item in Trash
  font: 'Font',
}

/** The trash. Nothing in it is gone. */
export function Trash({ trash, onPutBack, puttingBack, onEmpty, refused = [], problem, off }: TrashProps) {
  const { items } = trash
  const { long, list } = useWindowed(items.length)
  const busy = useMemo(() => new Set(puttingBack.map(keyOf)), [puttingBack])
  const today = useClock(dayAt)
  const now = clockNow()
  const still = stillThere(trash)
  const [search, setSearch] = useState('')
  const [kind, setKind] = useState<TrashKind | 'all'>('all')
  const words = normalize(search)
  const visible = useMemo(() => {
    const terms = words.split(' ')
    return items.filter((item) => (kind === 'all' || item.kind === kind) &&
      (!words || matches(`${calledInTrash(item)} ${heldInWords(item)} ${whoDid(item.by)}`, terms)))
  }, [items, kind, words])
  const choices = new Set(items.map((item) => item.kind))
  if (kind !== 'all') choices.add(kind)
  const itemKeys = useMemo(() => new Set(items.map(keyOf)), [items])
  const prevKeys = useRef(itemKeys)
  useLayoutEffect(() => { prevKeys.current = itemKeys }, [itemKeys])
  const isOwn = (key: string) => busy.has(key) || itemKeys.has(key)
  const shown = useMemo(() => [{ id: 'trash', keys: visible.map(keyOf) }], [visible])
  const { chosen, choose } = useChosen({ shown, isOwn })
  const selected = visible.filter((item) => chosen.has(keyOf(item)))
  // When a line goes, the next one has the focus, and never a button in it.
  const noMatches = <Quiet><p role="status">No matches. Try another search or kind.</p></Quiet>
  const byId = useMemo(() => new Map(items.map((item) => [`${item.kind} ${item.id}`, item])), [items])
  const line = (item: TrashItem) => {
    const withIt = item.restore_with
    const above = withIt && byId.get(`${withIt.kind} ${withIt.id}`)
    return <>
      <Tick label={`Select ${calledInTrash(item)}`} hideLabel isSelected={chosen.has(keyOf(item))}
        onChange={(on) => {
          const next = new Set(chosen)
          if (on) next.add(keyOf(item))
          else next.delete(keyOf(item))
          choose(next)
        }}
      />
      <Mark kind={item.kind} />
      <div>
        <strong>
          <Title>{calledInTrash(item)}</Title>
        </strong>
        <small>
          <Words>{heldInWords(item)}</Words>
          {above && <Words>{`. Restore with ${calledInTrash(above)}`}</Words>}
          {item.outside && <FromOutside />}
        </small>
      </div>
      <span className="thrown-when">
        <Words>{whoDid(item.by)}</Words>, <Thrown at={item.at} />
      </span>
      <Button
        size="snug"
        icon="undo"
        label={above ? `Restore both, ${calledInTrash(item)} and ${calledInTrash(above)}` : `Restore ${calledInTrash(item)}`}
        isPending={busy.has(keyOf(item)) || !!above && busy.has(keyOf(above))}
        onPress={() => {
          onPutBack(above ? [above, item] : [item])
        }}
        off={off}
      >
        {above ? 'Restore both' : 'Restore'}
      </Button>
    </>
  }
  return (
    <div className="thrown">
      <header className="thrown-head">
        <h1>Trash</h1>
        <p>{items.length > 0 && `${counted(visible.length, 'item')}${visible.length !== items.length ? ` of ${counted(items.length, 'item')}` : ''}. `}Items stay here until you empty Trash.</p>
        {items.length > 0 && (
          <Goes className="thrown-empty">
            <Button compactIcon icon="trash" onPress={onEmpty} off={off}>
              Empty Trash
            </Button>
          </Goes>
        )}
      </header>
      {items.length > 0 && (
        <Goes className="thrown-head">
          <Field label="Search Trash" hideLabel placeholder="Search Trash" icon="search" width={220} value={search} onChange={setSearch} />
          <Picker<TrashKind | 'all'> label="Filter by kind" none="All kinds" caret
            choices={[{ id: 'all', name: 'All kinds' }, ...[...choices].map((id) => ({ id, name: kinds[id] }))]}
            value={kind} onChange={setKind} />
          {selected.length > 0 && (
            <Goes>
              <Button icon="undo" off={off} isPending={selected.some((item) => busy.has(keyOf(item)))}
                onPress={() => { onPutBack(selected) }}>
                Restore {counted(selected.length, 'item')}
              </Button>
            </Goes>
          )}
        </Goes>
      )}
      {still.length > 0 && (
        <div className="thrown-unfinished" role="status">
          <StatusMark kind="progress" silent />
          <div>
            {still.map((sentence) => (
              <p key={sentence}>
                <Words>{sentence}</Words>
              </p>
            ))}
          </div>
        </div>
      )}
      {problem !== undefined && (
        <div className="thrown-error">
          <Refused what="Couldn’t load Trash.">{problem}</Refused>
        </div>
      )}
      {refused.length > 0 && <Scroller label="Items that couldn’t be restored" className="thrown-refusals">{refused.map(({ key, what = 'this item', says, onDrop }) => (
        <div key={key} className="thrown-error">
          <Refused what={`Couldn’t restore ${what}.`}>{says}</Refused>
          {onDrop && (
            <Goes>
              <Button look="text" label={`Discard change for ${what}`} onPress={onDrop}>
                Discard change
              </Button>
            </Goes>
          )}
        </div>
      ))}</Scroller>}
      {items.length === 0 ? (
        <Quiet>
          <Empty icon="trash" title="Trash is empty">
            You can restore items you’ve moved to Trash.
          </Empty>
        </Quiet>
      ) : (
        long ? (
          <Windowed label="Items in Trash" place="trash" className="thrown-scroll" rows={visible} height={58}
            keyOf={keyOf} isOwn={(key) => busy.has(key) || (prevKeys.current.has(key) && itemKeys.has(key))}
            empty={noMatches} deps={[chosen, busy, off, onPutBack, today]}
            textOf={(item) => [calledInTrash(item), heldInWords(item), item.outside && 'From outside', whoDid(item.by),
              when(item.at, now, dayAt(item.at) === today ? 'at' : 'on')].filter(Boolean).join('. ')}>
            {(item) => <div className="thrown-line">{line(item)}</div>}
          </Windowed>
        ) : (
          <Scroller label="Items in Trash" className="thrown-scroll" place="trash">
            <ul ref={list} data-plain-list>
              {visible.map((item) => <li key={keyOf(item)} data-key={keyOf(item)} className="thrown-line">{line(item)}</li>)}
            </ul>
            {visible.length === 0 && noMatches}
          </Scroller>
        )
      )}
    </div>
  )
}

/** The page before anything of the trash is here: `problem` says why, if it can't be read. */
export function TrashNotHere({ problem }: { problem: string | undefined }) {
  return (
    <div className="thrown" aria-busy={problem === undefined || undefined}>
      <header className="thrown-head">
        <h1>Trash</h1>
      </header>
      {problem !== undefined && (
        <Quiet>
          <Empty icon="trash" title="Can’t show Trash">
            <Words>{problem}</Words>
          </Empty>
        </Quiet>
      )}
    </div>
  )
}

/** Around a button that goes away with what it is about. The page has the focus then. */
function Goes({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div ref={useGoesAway<HTMLDivElement>()} className={className}>
      {children}
    </div>
  )
}

/** "today at 1:12 PM", and for another day only the day. */
function Thrown({ at }: { at: number }) {
  const isToday = useClock((now) => when(at, now, 'on') === 'today')
  return <When at={at} form={isToday ? 'at' : 'on'} />
}

const icons: Record<Exclude<TrashKind, 'issue' | 'project'>, IconName> = {
  view: 'list',
  own_field: 'list',
  docs_folder: 'folder', page: 'docs', initiative: 'goal', automation: 'triage', house_rule: 'check', template: 'mine', milestone: 'goal', canvas: 'file', note: 'comment', comment: 'comment', file: 'file', link: 'link', label: 'tag', status: 'check', fact: 'brain', crew: 'person', team: 'crew', chat: 'comment', message: 'comment', look: 'brush',
  // eslint-disable-next-line no-restricted-syntax -- a kind of thing in the trash, with its icon
  font: 'text',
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
  onRemove: (these: ShownInTrash[], drafts?: DraftQuestion) => void
  /** What else would go, and the mark of those exact drafts. */
  drafts?: DraftQuestion
  /** Set it in the same moment in which `onRemove` is called. */
  isRemoving: boolean
  /** Why it was refused and what to do, in the server's words: a thing is another one by now,
      or there is no room. The question stays, with what was ticked. */
  error?: string | null
  /** Something else was ticked or typed. The no was about what stood there before. */
  onChange?: () => void
  off?: string | undefined
}

/** Emptying the trash: everything is listed, nothing is ticked at first, and a word has to be
    typed. */
export function TrashEmpty(props: TrashEmptyProps) {
  // Each time it opens nothing is ticked, and nothing is typed.
  return props.isOpen ? <Emptying {...props} /> : null
}

/** A long question can have the focus while somebody reads it with the arrow keys. */
function Drafts({ message, returnTo }: { message: string; returnTo: ReturnTo }) {
  return (
    <div ref={useGoesAway<HTMLDivElement>(returnTo)}>
      <Scroller label="Drafts that would also be removed" className="empty-drafts">
        <p role="alert"><Words>{message}</Words></p>
      </Scroller>
    </div>
  )
}

function Emptying({ trash, onClose, onRemove, isRemoving, drafts: asked, error = null, onChange, off }: TrashEmptyProps) {
  const dialog = useRef<HTMLElement>(null)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(() => new Set(asked?.these.map(keyOf)))
  const [typed, setTyped] = useState(asked ? WORD : '')
  const { items, in_backups_until: until, other_copies: copies } = trash
  // Something can be put back meanwhile, in another window. Then it isn't among them any more.
  const { long, list } = useWindowed(items.length)
  const chosen = useMemo(() => items.filter((item) => ticked.has(keyOf(item))), [items, ticked])
  const drafts = draftsFor(chosen, asked)
  // A new line can turn “Deselect all” into “Select all” while the key is down.
  // A restore in another window can also change what would be removed.
  const { begins, isStill } = useRestsForNewWords(JSON.stringify([items.map(keyOf), drafts?.shown, until, copies, trash.backup_folder_unreadable]))
  // Only of what goes: a file that stays in the trash is no reason to speak of files.
  const hasFiles = chosen.some(({ kind, holds }) => kind === 'file' || holds.files > 0)
  const isAll = items.length > 0 && chosen.length === items.length
  const isSure = typed.trim().toLowerCase() === WORD
  const cantRemove = !isSure || chosen.length === 0
  // The button stays when it goes off, but loses the focus: in WebKit at once or a moment later.
  // While it removes, it is on and has it.
  const couldRemove = useRef(false)
  useLayoutEffect(() => {
    const could = couldRemove.current
    couldRemove.current = !cantRemove
    const has = document.activeElement
    if (!could || !cantRemove || (has && has !== document.body && !has.matches(':disabled'))) return
    restKeys()
    dialog.current?.focus()
  }, [cantRemove])
  const untilDay = useClock((now) => (until === null ? '' : when(until, now, 'plain')))
  // While it removes, what is ticked is what goes. Nothing can be added to it.
  const busy = off ?? (isRemoving ? 'Not while these are being removed' : undefined)
  const consequence = (item: TrashItem) => ticked.has(keyOf(item)) ? heldInWords(item) : 'Stays in Trash'
  const line = (item: TrashItem, Tag: 'div' | 'li') => {
    const key = keyOf(item)
    return (
      <Tag key={key} data-key={Tag === 'li' ? key : undefined} className="empty-line" data-goes={ticked.has(key) || undefined}>
        <Tick
          label={`${calledInTrash(item)}. ${heldInWords(item)}`}
          hideLabel
          isSelected={ticked.has(key)}
          onChange={(on) => {
            const now = new Set(ticked)
            if (on) now.add(key)
            else now.delete(key)
            setTicked(now)
            onChange?.()
          }}
          off={busy}
        />
        <Mark kind={item.kind} />
        <span className="empty-name">
          <Title>{calledInTrash(item)}</Title>
        </span>
        <small>
          <Words>{consequence(item)}</Words>
        </small>
      </Tag>
    )
  }
  const { together, along } = useMemo(() => {
    const together: { names: string[]; key: string; where: string }[] = []
    const along = goesOnlyWith(items, chosen, (names, key, where) => { together.push({ names, key, where }) })
    return { together, along: along.join(' ') }
  }, [items, chosen])
  const close = () => {
    if (!isRemoving) onClose()
  }
  return (
    <Dialog
      ref={dialog}
      title="Permanently remove these items?"
      role={drafts ? 'alertdialog' : 'dialog'}
      sub={drafts && (
        <>
          {drafts.changed && <Refused>The drafts have changed since then.</Refused>}
          <Drafts key={drafts.shown} message={drafts.message} returnTo={() => dialog.current} />
          {error !== null && <Refused>{error}</Refused>}
        </>
      )}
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
            onChange={(text) => {
              setTyped(text)
              onChange?.()
            }}
            autoComplete="off"
            spellCheck="false"
            off={busy}
          />
        </div>
      }
      actions={
        <>
          {/* Above the word that was typed, over the whole width: in the list it could be out of sight. */}
          {!drafts && error !== null && (
            <div className="empty-no">
              <Refused what="That didn’t work.">{error}</Refused>
            </div>
          )}
          <Button onPress={close} isDisabled={isRemoving}>
            {drafts ? 'Keep everything' : 'Cancel'}
          </Button>
          <Button
            look="danger"
            isDisabled={cantRemove}
            isPending={isRemoving}
            onPressStart={begins}
            onPress={() => {
              if (isStill()) onRemove(chosen.map(({ kind, id, event, shared_projects }) => ({ kind, id, event, shared_projects })), drafts)
            }}
            off={off}
          >
            {isRemoving
              ? 'Removing…'
              : drafts
                ? 'Remove these too'
                : chosen.length === 0
                  ? 'Nothing selected'
                  : `Remove ${counted(chosen.length, 'thing')} for good`}
          </Button>
        </>
      }
    >
      <div className="empty-top">
        <span>{items.length > 10 && `${counted(items.length, 'item')}. `}Select the items to remove. The rest stay in Trash.</span>
        <Button
          look="text"
          onPressStart={begins}
          onPress={() => {
            if (!isStill()) return
            setTicked(new Set(isAll ? [] : items.map(keyOf)))
            onChange?.()
          }}
          off={busy}
        >
          {isAll ? 'Deselect all' : 'Select all'}
        </Button>
      </div>
      {long ? (
        <Windowed label="Items in Trash" place="empty-trash" className="empty-scroll" rows={items} height={40} keyOf={keyOf}
          deps={[ticked, busy, onChange]} textOf={(item) => `${calledInTrash(item)}. ${consequence(item)}`}>
          {(item) => line(item, 'div')}
        </Windowed>
      ) : (
        <Scroller label="Items in Trash" className="empty-scroll">
          <ul ref={list}>{items.map((item) => line(item, 'li'))}</ul>
        </Scroller>
      )}
      {/* It is there before it has words, or VoiceOver wouldn't read them when they come. */}
      <div className="empty-along" role="status" aria-label="Items that go together">
        {along && <Scroller label="Items that go together" className="empty-along-scroll"><Words>{along}</Words></Scroller>}
      </div>
      {together.map(({ key, names, where }) => <RestOf key={key} label={`Items ${where}`} names={names} />)}
      <p className="empty-warning">
        <strong>This can’t be undone.</strong> History still shows who did what and when. The text is gone.{' '}
        {keptElsewhere(until === null ? null : untilDay, copies, hasFiles, trash.backup_folder_unreadable)}
      </p>
    </Dialog>
  )
}
