import { use, useLayoutEffect, useRef, useState, type ClipboardEvent, type RefObject } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Ago } from '../../parts/ago.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { textOf } from '../../parts/drafts.ts'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { restKeys, type ReturnTo } from '../../parts/hanging.ts'
import { lettersAreShortcuts, useNextLine } from '../../parts/lines.ts'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import { AllOff, StillWrites } from '../../parts/off.tsx'
import { Ask } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { inSmallWindow, isTextPaste, mayAttach, pastedFiles, taken } from '../files/drop.tsx'
import { NoFile } from '../files/no-file.tsx'
import { MoveGrip, useMoving } from '../table/moving.tsx'
import { called } from './happened.ts'
import { useAfterMenu, useInPlace, useLeaving } from './in-place.tsx'
import { Attach, Goes, Part, quotedText, useNeighbor, useOwnDoing } from './pieces.tsx'
import { freeLine, isOnItsWay, newLineOf, placeOf, sentFrom, type MeansChange, type Place, type To, type Writing } from './props.ts'
import { forget, SavingNote } from './saving.tsx'
import { afterTheWork } from './then.ts'

interface MeansProps {
  issue: IssueView
  to: To
  writing: Writing
  onMeans: (change: MeansChange, then: () => void) => void
  onRestoreFile?: ((id: number) => void) | undefined
}

/** What has to be so for the issue to be done, line by line, each with what shows it. */
export function Means({ issue, to, writing, onMeans, onRestoreFile }: MeansProps) {
  const { done_means: lines, status_kind: kind } = issue
  const off = use(AllOff)
  /** The field that "Add a line" opened, by its place. */
  const [entry, setEntry] = useState<Place | null>(null)
  /** The new line whose field has the focus. It stays, also while nothing stands in it. */
  const [held, setHeld] = useState<Place | null>(null)
  /** The lines that were sent from here just now. The page is told how far they are a moment
      later, and from then on goes by that: a place is used again. */
  const [sent, setSent] = useState<readonly Place[]>([])
  if (sent.some((place) => writing.saving[place])) setSent(sent.filter((place) => !writing.saving[place]))
  const met = lines.filter(({ met_at }) => met_at !== null).length
  const isAtWork = met > 0 && !['needs_check', 'done', 'canceled', 'duplicate'].includes(kind)
  // A line can go while somebody writes in it: the next one gets the focus, and the keys rest.
  /** Whether a line was taken away from here. Then nobody is surprised that it goes. */
  const { did, isMine } = useOwnDoing(writing)
  const list = useNextLine(isMine)
  const adds = useRef<HTMLButtonElement>(null)
  const then = afterTheWork(issue)
  const moving = useMoving({
    isDisabled: off !== undefined || lines.length < 2,
    keys: lines.map(({ id }) => placeOf('line', id)),
    nameOf: (key) => lines.find(({ id }) => placeOf('line', id) === key)?.text ?? '',
    onMove: ([moved], target, place) => {
      if (moved === undefined || off !== undefined) return
      const movedId = lines.find(({ id }) => placeOf('line', id) === moved)?.id
      const targetId = lines.find(({ id }) => placeOf('line', id) === target)?.id
      if (movedId === undefined || targetId === undefined || movedId === targetId) return
      const others = lines.filter(({ id }) => id !== movedId)
      const toIndex = others.findIndex(({ id }) => id === targetId)
      if (toIndex < 0) return
      onMeans({ do: 'move', id: movedId, to: place === 'before' ? toIndex : toIndex + 1 }, nothing)
    },
  })

  // Each new line has a place of its own until the server has it. So one can be on its way,
  // or refused, while the next one is written, and none of them is lost.
  const kept = Object.keys(writing.drafts).filter((name) => newLineOf(name) !== null)
  const places = [...new Set([...kept, entry, held].filter((place) => place !== null))].sort((a, b) => (newLineOf(a) ?? 0) - (newLineOf(b) ?? 0))
  const isComing = (place: Place) => isOnItsWay(writing, place) || (sent.includes(place) && place !== entry)
  // It is a line of the list now, and no field any more.
  if (held !== null && isComing(held)) setHeld(null)
  /** The first place that nothing stands in. */
  const free = (but?: Place) => freeLine(writing, (place) => place === but || place === held)
  const without = (place: Place) => (now: readonly Place[]) => now.filter((one) => one !== place)
  /** Its field is closed. What stands in it stays, and an empty one goes. */
  const close = (place: Place) => {
    const isIt = (now: Place | null) => (now === place ? null : now)
    setEntry(isIt)
    setHeld(isIt)
    if ((writing.drafts[place]?.text ?? '').trim() === '') forget(writing, place)
  }
  /** Sends the line of a place. `false`: there was nothing to send, or it can't be sent now. */
  const add = (place: Place) => {
    const text = writing.drafts[place]?.text ?? ''
    if (text.trim() === '' || off !== undefined) return false
    if (sentFrom(writing, place) === text.trim()) writing.onAgain(place)
    else {
      onMeans({ do: 'add', text: text.trim(), place }, () => {
        writing.takeOut(place, text)
      })
    }
    setSent((now) => [...without(place)(now), place])
    return true
  }
  return (
    <Part
      name="Done means"
      count={
        lines.length > 0 && (
          <>
            {`${String(met)} of ${String(lines.length)} marked as met`}
            {isAtWork && <span className="issue-then">{then}</span>}
          </>
        )
      }
      add={
        <StillWrites>
          <Button
            ref={adds}
            look="quiet"
            size="small"
            icon="plus"
            onPress={() => {
              const place = free()
              setEntry(place)
              setSent(without(place))
            }}
          >
            Add requirement
          </Button>
        </StillWrites>
      }
    >
      {lines.length > 0 && (
        <GridList
          {...moving}
          {...lettersAreShortcuts}
          aria-label="Done means"
          className="issue-lines"
          items={lines}
          dependencies={[lines, writing, issue.outside, off, onRestoreFile]}
        >
          {(line) => {
            const i = lines.indexOf(line)
            return (
              <Line
                key={line.id}
                line={line}
                at={i}
                last={lines.length - 1}
                issue={issue}
                to={to}
                writing={writing}
                onMeans={onMeans}
                onRestoreFile={onRestoreFile}
                onTake={() => {
                  did('done_means', placeOf('line', line.id))
                }}
              />
            )
          }}
        </GridList>
      )}
      {places.length > 0 && (
        <ul ref={list} className={lines.length > 0 ? 'issue-lines issue-lines-new' : 'issue-lines'}>
          {places.map((place) =>
            isComing(place) ? (
              <li key={place} data-key={place} className="issue-line">
                <span className="issue-ring">
                  <StatusMark kind="todo" size={20} silent />
                </span>
                <div className="issue-line-words">
                  <span className="issue-line-text">
                    <Words>{writing.drafts[place]?.text.trim() ?? ''}</Words>
                  </span>
                  <SavingNote place={place} writing={writing} />
                </div>
              </li>
            ) : (
              <NewLine
                key={place}
                place={place}
                writing={writing}
                isNew={place === entry}
                onAdd={() => {
                  if (!add(place)) return
                  // The next one can be written at once.
                  if (place === entry) setEntry(free(place))
                }}
                onHold={() => {
                  setHeld(place)
                }}
                onLeave={(isTyped) => {
                  // Whoever only looks at a line sends nothing.
                  if (!isTyped || !add(place)) setSent(without(place))
                  close(place)
                }}
                onClose={() => {
                  // Before the field goes, so that the focus is never nowhere.
                  adds.current?.focus()
                  close(place)
                }}
              />
            ),
          )}
        </ul>
      )}
      {lines.length + places.length === 0 && (
        <p className="issue-quiet">
          No requirements yet. List what needs to be done so the person or agent doing the work can show how they met each requirement.
        </p>
      )}
      <SavingNote place="done_means" writing={writing} />
    </Part>
  )
}

interface LineProps extends MeansProps {
  line: DoneMeans
  /** Counted from 0. */
  at: number
  last: number
  /** It is about to be taken away from here. */
  onTake: () => void
}

function Line({ line, at, last, issue, to, writing, onMeans, onRestoreFile, onTake }: LineProps) {
  const { id, text, met_at: metAt, gone_file: goneFile } = line
  const place = placeOf('line', id)
  const box = useRef<HTMLDivElement>(null)
  const row = useRef<HTMLDivElement>(null)
  /** Whether somebody ticked it here. Its ring goes then, and the line itself gets the focus. */
  const { did, isMine } = useOwnDoing(writing)
  const neighbor = useNeighbor()
  const [isTicking, setTicking] = useState(false)
  /** Its new words wait for an answer: does what was shown still count? */
  const [asks, setAsks] = useState(false)
  const { back, field, ...it } = useInPlace(place, text, writing, true, ({ from, text: now }, then) => {
    if (now === '') return false
    if (metAt === null) onMeans({ do: 'reword', id, from, text: now, stillMet: null }, then)
    else setAsks(true)
    return true
  })
  const menu = it.fromMenu()
  const more = useRef<HTMLButtonElement>(null)
  const { begin, onFocus } = useAfterMenu(menu.start, menu.typed, more)
  // The question is about what was shown. If somebody says meanwhile that the line has to be
  // shown again, there is nothing to ask, and "Yes" would be refused. So it goes, the new
  // words stay a draft, and the keys rest.
  const [gone, setGone] = useState(0)
  if (asks && metAt === null) {
    setAsks(false)
    setGone(gone + 1)
  }
  // And the window to tick it goes when somebody else shows the line: there is nothing to
  // tick any more. What was written in it stays a draft.
  if (isTicking && metAt !== null) {
    setTicking(false)
    setGone(gone + 1)
  }
  useLayoutEffect(() => {
    if (gone === 0) return
    restKeys()
    // The window took its field along, and the focus with it.
    if (document.activeElement === document.body) row.current?.focus()
  }, [gone])
  const reword = (stillMet: boolean) => {
    setAsks(false)
    const sent = it.shown
    onMeans({ do: 'reword', id, from: it.from, text: sent.trim(), stillMet }, () => {
      writing.putAway(place, sent)
    })
  }
  const isEmpty = it.shown.trim() === ''
  const tick = placeOf('tick', id)
  const restorePlace = goneFile ? placeOf('file', goneFile.id) : null
  /** A tick is on its way, or taking one back. Until the server has answered, there is no
      second one. */
  const isGoing = isOnItsWay(writing, tick)
  const isRestoring = restorePlace !== null && isOnItsWay(writing, restorePlace)
  const [file, setFile] = useState<File | null>(null)
  /** The file that was sent with the last tick. */
  const [sentFile, setSentFile] = useState<File | null>(null)
  // Once the line is shown, the next time begins without a file.
  if (metAt !== null && (file || sentFile)) {
    setFile(null)
    setSentFile(null)
  }
  const seen = textOf(writing, tick)
  const show = () => {
    did(tick, tick)
    setSentFile(file)
    onMeans({ do: 'show', id, line: at + 1, text: seen.trim(), file }, () => {
      writing.putAway(tick, seen)
    })
  }
  const words = <Words>{it.shown}</Words>
  return (
    <GridListItem ref={row} id={place} textValue={it.shown} className="issue-line">
      {last > 0 && <MoveGrip name={text} className="issue-grip" />}
      {metAt === null ? (
        <Goes returnTo={() => row.current} isOwn={() => isMine(tick)}>
          <Show
            line={line}
            at={at}
            writing={writing}
            isGoing={isGoing}
            file={file}
            onFile={setFile}
            onShow={show}
            onTick={() => {
              did(tick, tick)
              onMeans({ do: 'tick', id }, nothing)
            }}
            anchor={row}
            isOpen={isTicking}
            onOpenChange={setTicking}
            returnTo={() => row.current}
          />
        </Goes>
      ) : (
        <span className="issue-ring">
          <StatusMark kind="done" name="Marked as met" size={20} />
        </span>
      )}
      <div className="issue-line-words" ref={box}>
        {it.isWriting ? (
          <div
            className="issue-line-field"
            data-keeps-escape=""
            onBlur={it.around.onBlur}
            onKeyDown={(event) => {
              event.stopPropagation()
              it.around.onKeyDown(event, true)
            }}
          >
            <Field
              label="Requirement"
              hideLabel
              look="medium"
              inputRef={field}
              value={it.shown}
              onChange={it.onChange}
              error={isEmpty && 'Enter a requirement or use the menu to remove it.'}
            />
          </div>
        ) : (
          <StillWrites>
            <MayBeOff ref={back} className="issue-line-text" onPress={it.start} aria-description="Click to edit">
              {words}
            </MayBeOff>
          </StillWrites>
        )}
        <small className="issue-note">
          <Shown line={line} to={to} />
          {issue.outside && <FromOutside />}
        </small>
        <SavingNote place={place} writing={writing} isWriting={it.isWriting || asks} onSave={it.save} onAgain={it.again} onGoOn={it.start} />
        {/* Once the line is shown, words about what somebody saw have no place here any more.
            Then this only says how far taking the tick back is. */}
        <SavingNote
          place={tick}
          writing={writing}
          isWriting={isTicking || metAt !== null}
          isElsewhere={metAt !== null}
          onAgain={() => {
            const words = sentFrom(writing, tick)
            // Without words it was a tick without proof, or taking one back. What stands in the
            // field was kept back.
            const isSent = words === null || (file === sentFile && words === seen.trim())
            if (isSent) writing.onAgain(tick)
            else show()
          }}
          onGoOn={() => {
            setTicking(true)
          }}
        />
        {restorePlace !== null && <SavingNote place={restorePlace} writing={writing} />}
      </div>
      {goneFile && !goneFile.removed && onRestoreFile && restorePlace !== null && (
        <span className="issue-line-action">
          <Goes returnTo={() => row.current} isOwn={() => isMine(restorePlace)}>
            <Button
              size="small"
              icon="undo"
              isPending={isRestoring}
              label={`Restore the file with proof for “${text}”`}
              onPress={() => {
                did(restorePlace, restorePlace)
                onRestoreFile(goneFile.id)
              }}
            >
              Restore
            </Button>
          </Goes>
        </span>
      )}
      <Menu
        label={`Requirement ${String(at + 1)}`}
        width={236}
        returnTo={neighbor.returnTo}
        button={<IconButton ref={more} onFocus={onFocus} icon="more" label={`More about requirement ${String(at + 1)}`} size={28} iconSize={17} />}
      >
        <MenuItem
          icon="write"
          onAction={() => {
            menu.note()
            begin()
          }}
        >
          Edit requirement
        </MenuItem>
        {at > 0 && (
          <MenuItem
            icon={<Turned by={-90} />}
            onAction={() => {
              onMeans({ do: 'move', id, to: at - 1 }, nothing)
            }}
          >
            Move up
          </MenuItem>
        )}
        {at < last && (
          <MenuItem
            icon={<Turned by={90} />}
            onAction={() => {
              onMeans({ do: 'move', id, to: at + 1 }, nothing)
            }}
          >
            Move down
          </MenuItem>
        )}
        {metAt !== null && (
          <MenuItem
            icon="undo"
            isDisabled={isGoing}
            onAction={() => {
              onMeans({ do: 'untick', id }, nothing)
            }}
          >
            Mark as unmet
          </MenuItem>
        )}
        <MenuRule />
        <MenuItem
          icon="close"
          onAction={() => {
            onTake()
            neighbor.note(row.current)
            onMeans({ do: 'take_away', id }, nothing)
          }}
        >
          Remove requirement
        </MenuItem>
      </Menu>
      <Ask
        title={`Does what ${showedBy(line)} showed still count?`}
        about={`${issue.id}, line ${String(at + 1)}`}
        anchor={box}
        isOpen={asks}
        onClose={() => {
          setAsks(false)
        }}
        returnTo={() => back.current}
        width={470}
        answers={
          <>
            <Button onPress={() => { reword(true) }}>Yes, it still counts</Button>
            <Button onPress={() => { reword(false) }}>No, show it again</Button>
            {/* It only closes the question. The new words stay, and are not saved yet. */}
            <Button
              look="quiet"
              onPress={() => {
                setAsks(false)
              }}
            >
              Cancel
            </Button>
          </>
        }
      >
        It was shown for <Words>{`“${text}”`}</Words>.
      </Ask>
    </GridListItem>
  )
}

function Turned({ by }: { by: number }) {
  return (
    <span className="issue-turned" style={{ rotate: `${String(by)}deg` }}>
      <Icon name="chevron" size={16} />
    </span>
  )
}

/** For a change that has no words to put away. */
const nothing = () => undefined

const showedBy = ({ by }: DoneMeans) => (by === null ? 'was' : by === 'owner' ? 'you' : by)

/** Who showed it, when, and with what. */
function Shown({ line: { met_at: at, by, proof, attachment, gone_file: gone }, to }: { line: DoneMeans; to: To }) {
  if (at === null) return 'Not marked as met yet'
  const bare = proof === null && attachment === null && gone === null
  return (
    <span>
      {bare ? 'Marked as met' : 'Demonstrated'}
      {by !== null && <> by {by === 'owner' ? 'you' : called(by)}</>}, <Ago at={at} short />
      {bare && ', without proof'}
      {proof !== null && (
        <>
          : <Words>{quotedText(proof)}</Words>
        </>
      )}
      {attachment && (
        <>
          , with{' '}
          <TextLink href={to.file(attachment.id, attachment.version)}>
            <Words>{attachment.name}</Words>
          </TextLink>
          {attachment.newest > attachment.version && `, version ${String(attachment.version)}. There is a newer one`}
          {attachment.outside && <FromOutside />}
        </>
      )}
      {gone && <>, with <NoFile file={gone} /></>}
    </span>
  )
}

type ShowProps = Pick<LineProps, 'line' | 'at' | 'writing'> & {
  isGoing: boolean
  file: File | null
  onFile: (file: File | null) => void
  /** With words, or a file. */
  onShow: () => void
  /** Without either. */
  onTick: () => void
  /** The whole line: the small window hangs below it, and covers nothing of it. */
  anchor: RefObject<HTMLElement | null>
  isOpen: boolean
  onOpenChange: (isOpen: boolean) => void
  returnTo: ReturnTo
}

/** The ring of a line that nobody showed yet. You can do that yourself: with words, with a
    file, or without either. "Cancel" only closes the window: the words stay a draft. */
function Show({ line: { id, text }, at, anchor, writing, isGoing, file, onFile, onShow, onTick, isOpen, onOpenChange, returnTo }: ShowProps) {
  const off = use(AllOff)
  const place = placeOf('tick', id)
  const draft = textOf(writing, place)
  /** A picture of what they saw is proof for this line, wherever the focus is in the small window. */
  const onPaste = (event: ClipboardEvent) => {
    const { files, folders } = taken(event.clipboardData)
    if (files.length + folders === 0 || !inSmallWindow(event.target) || isTextPaste(event.target, event.clipboardData)) return
    event.preventDefault()
    if (!mayAttach(files, folders, off)) return
    const [one, ...others] = pastedFiles(files)
    if (one) onFile(one)
    if (one && others.length > 0) toast({ text: 'One file per requirement', note: `Only “${one.name}” was attached. Paste the other files on the issue.`, wrong: true })
  }
  return (
    // It has no box of its own. React gives it what is pasted in the small window too.
    <span style={{ display: 'contents' }} onPaste={onPaste}>
      <MayBeOff
        className="issue-ring"
        isPending={isGoing}
        aria-label={`Requirement ${String(at + 1)} isn’t marked as met. Mark as met`}
        onPress={() => {
          onOpenChange(true)
        }}
      >
        <StatusMark kind="todo" size={20} silent />
      </MayBeOff>
      <FieldAsk
        title="What shows that you met this requirement?"
        about={text}
        anchor={anchor}
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        returnTo={returnTo}
        side="bottom start"
        width={520}
        answers={(close) => (
          <>
            <Button
              look="primary"
              isDisabled={draft.trim() === '' && !file}
              isPending={isGoing}
              onPress={() => {
                onShow()
                close()
              }}
            >
              Mark as met
            </Button>
            <Button
              isPending={isGoing}
              onPress={() => {
                onTick()
                close()
              }}
            >
              Mark as met without proof
            </Button>
            <Button look="quiet" onPress={close}>
              Cancel
            </Button>
          </>
        )}
      >
        <Field
          label="What you saw"
          hideLabel
          placeholder="What you saw"
          lines={2}
          autoFocus
          value={draft}
          onChange={(now) => {
            if (now === '') forget(writing, place)
            else writing.write(place, now)
          }}
          end={
            <Attach
              several={false}
              onAttach={([one]) => {
                onFile(one ?? null)
              }}
            >
              {file ? 'Replace file' : 'Attach a file'}
            </Attach>
          }
        />
        {file && (
          <span className="issue-note">
            <Words>{file.name}</Words>
          </span>
        )}
      </FieldAsk>
    </span>
  )
}

interface NewLineProps {
  place: Place
  writing: Writing
  /** "Add a line" opened it just now. Else its words were kept from before, or refused. */
  isNew: boolean
  /** Enter. */
  onAdd: () => void
  /** The field has the focus. */
  onHold: () => void
  /** The field is left. `isTyped`: something was written in it since the last Enter. */
  onLeave: (isTyped: boolean) => void
  onClose: () => void
}

/** A line that the server doesn't have: in a field, with its words. */
function NewLine({ place, writing, isNew, onAdd, onHold, onLeave, onClose }: NewLineProps) {
  const draft = writing.drafts[place]?.text ?? ''
  const [isIn, setIn] = useState(false)
  /** Esc leaves the field without sending what is in it. */
  const isClosing = useRef(false)
  /** What was typed here last and isn't sent. What Undo brings back into the field is no
      part of that: nobody asked to send it. */
  const typed = useRef<string | null>(null)
  const add = () => {
    typed.current = null
    onAdd()
  }
  const onBlur = useLeaving(() => {
    setIn(false)
    if (isClosing.current) isClosing.current = false
    else onLeave(typed.current === draft)
  })
  return (
    <li
      data-key={place}
      className="issue-line issue-line-new"
      onFocus={({ target }) => {
        // Only the field. What the note offers has to stay while one of its buttons is pressed.
        const isField = target instanceof HTMLInputElement
        setIn(isField)
        if (isField) onHold()
      }}
      onBlur={onBlur}
      onKeyDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) return
        if (event.key === 'Enter') add()
        else if (event.key === 'Escape') {
          isClosing.current = true
          onClose()
        } else return
        event.preventDefault()
      }}
    >
      <span className="issue-ring">
        <StatusMark kind="todo" size={20} silent />
      </span>
      <div className="issue-line-words">
        <Field
          label="New requirement"
          hideLabel
          look="medium"
          placeholder="What needs to be true?"
          hint="Press Enter to add this requirement and start another."
          autoFocus={isNew}
          value={draft}
          onChange={(now) => {
            typed.current = now
            if (now === '') forget(writing, place)
            else writing.write(place, now)
          }}
        />
        <SavingNote place={place} writing={writing} isWriting={isIn && writing.saving[place]?.state !== 'refused'} onSave={add} onAgain={add} />
      </div>
    </li>
  )
}
