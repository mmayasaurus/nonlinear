import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Heading } from 'react-aria-components/Dialog'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { InputContext } from 'react-aria-components/Input'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, LabelDot, priorities, PriorityMark, priorityName, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { isKeyFor } from '../../keys.ts'
import { Day } from '../../parts/ago.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import type { DraftState } from '../../parts/drafts.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Switch } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { Basics } from '../../wire/Basics.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { pickedLabels } from '../issues/edits.ts'
import { Refused } from '../said/refused.tsx'
import { crewOf, intoTeam, isEmpty, oneLine, pastedLines, UNCLEAR, YOU, type DraftLine, type IssueDraft } from './draft.ts'
import { Drafts } from './drafts.tsx'
import './new-issue.css'

export interface NewIssueProps {
  isOpen: boolean
  /** By Esc or the cross. The draft stays, so nothing is asked. */
  onClose: () => void
  /** What stands there. It is kept outside, and nothing that is typed is anywhere else. */
  draft: IssueDraft
  /** With each letter and each choice. */
  /** `had`: the draft as it was shown, before this was changed in it. */
  onChange: (draft: IssueDraft, had: IssueDraft) => void
  basics: Pick<Basics, 'teams' | 'projects' | 'labels' | 'crew'>
  /** Whether the server has the draft, as the store says it of every draft. `only_here` and
      `refused`: it is kept in this window only. */
  kept: DraftState
  /** All that are kept, this one too, the newest first. */
  drafts: readonly DraftLine[]
  onOpenDraft: (id: string) => void
  /** It goes at once, and not to the trash. Keep it all the same, until `onForget` names it:
      `onPutBack` may come before that. If it is the open one, hand in an empty draft with a
      new `id`. */
  onThrowAway: (id: string) => void
  onPutBack: (id: string) => void
  /** The word about these is gone, and nothing brings them back any more. */
  onForget: (ids: string[]) => void
  /** Where the page of all drafts lives, if it is built. */
  allDraftsHref?: string | undefined
  /** Drafts on that page that aren't in `drafts`. */
  otherDrafts?: number | undefined
  /** Issues that may be the same one. The first three are shown. */
  alike: readonly IssueRow[]
  /** Without it nothing leads to an issue. */
  onOpenIssue?: ((id: string) => void) | undefined
  /** The one before, if it was filed a moment ago and "Create another" is on. */
  filed?: { id: string; hasOwner: boolean } | undefined
  another: boolean
  onAnother: (another: boolean) => void
  /** Files the draft as shown, with only the last choice of each pick-one group.
      Say at once that it is on its way, with `creating`: until
      the answer nothing else can be created.

      Whoever types on meanwhile must lose nothing, and what was sent must not change under
      the server. So with "Create another", hand in the next, empty draft at this press and
      not at the answer: `emptyDraft`, with the team, the project and the priority of this
      one. Without it the fields rest until the answer, and this component sees to that. If
      New issue is closed and opened again meanwhile, hand in an empty draft too.

      When the server has it, the sent draft goes, and `filed` says so. If the server says
      no, the sent one is a draft again: the open one if it still is, else one of its own
      among `drafts`, with `refused`.

      If the answer never comes, because the server went away in the middle or the call failed,
      nobody but the caller knows. So end `creating` then as well, and leave the draft where it
      is. The fields can be written in again, and everything that was typed still stands there.
      Whether it was filed after all is for the caller to find out before it is sent again. */
  onCreate: (draft: IssueDraft) => void
  /** The `id` of the draft that is being filed, until the server answers. */
  creating?: string | undefined
  /** Why the open draft wasn't filed, in the server's words, until somebody writes on. */
  refused?: string | undefined
  /** It was sent, and nobody knows whether it was filed: there is no answer for so long that the
      fields were woken up again, or the server ran into a fault. What is known, and what to do. */
  unsure?: string | undefined
  /** Somebody chose these. Put each into the draft once the server has it. */
  onAttach: (files: File[]) => void
  /** The files that are on their way into the draft, as `GoingFiles`. */
  coming?: ReactNode
  /** The lines of the menu "More". Without them it isn't there. */
  more?: ReactNode
  /** Why nothing can be filed or attached now. Writing goes on. */
  off?: string | undefined
}

const NO_PROJECT = 0
const FILING = 'Not while this is being filed'

/** To a field, to go on writing: behind what stands there, not in front of it. */
function goTo(field: HTMLTextAreaElement | null | undefined) {
  field?.focus()
  field?.setSelectionRange(field.value.length, field.value.length)
}

/** A field that rests while the draft is being filed. It keeps the focus and takes nothing. The
    line at the top says why, so no note of its own lies over what stands below it. */
function Writes({ rests, onKeyDown, ...field }: ComponentProps<typeof Field> & { rests: boolean }) {
  return (
    <AllOff value={undefined}>
      <Field
        {...field}
        isReadOnly={rests}
        onKeyDown={(event) => {
          // Where nothing can be written, Backspace is "one page back" to WebKit.
          if (rests && event.key === 'Backspace') event.preventDefault()
          else if (onKeyDown) onKeyDown(event)
          else event.continuePropagation()
        }}
      />
    </AllOff>
  )
}

/** Writes down a new issue. */
export function NewIssue(props: NewIssueProps) {
  const { isOpen } = props
  /** Since it opened: something was sent from here, and somebody closed it here. */
  const now = useRef({ hasSent: false, wasClosedHere: false })
  useLayoutEffect(() => {
    if (isOpen) now.current = { hasSent: false, wasClosedHere: false }
  }, [isOpen])
  const onClose = () => {
    now.current.wasClosedHere = true
    props.onClose()
  }
  const onCreate = (draft: IssueDraft) => {
    now.current.hasSent = true
    props.onCreate(draft)
  }
  // If the answer comes at once, this still fades in, and stays on the page until that is over.
  // What stands in it is the next draft already, and the rest of a word isn't meant for that.
  const onChange = (draft: IssueDraft, had: IssueDraft) => {
    if (isOpen) props.onChange(draft, had)
  }
  // It closes by itself once the issue is filed, and whoever typed on is in the middle of a
  // word. The rest of that word would be shortcuts of the page, and a space would press the
  // button that has the focus again. So the keys rest from the moment in which it is gone,
  // unless somebody closed it here.
  const closedHere = () => now.current.wasClosedHere || !now.current.hasSent
  return (
    <Dialog
      label="New issue"
      width={720}
      isOpen={isOpen}
      onClose={onClose}
      // A press that goes beside it by mistake shouldn't end the writing.
      stays
      close="Close, and keep the draft"
    >
      <Writing {...props} onClose={onClose} onChange={onChange} onCreate={onCreate} closedHere={closedHere} />
    </Dialog>
  )
}

function Writing({
  draft: given, onChange, basics, kept, drafts, onOpenDraft, onThrowAway, onPutBack, onForget, allDraftsHref, otherDrafts, alike, onOpenIssue, filed,
  another, onAnother, onCreate, creating, refused, unsure, onAttach, coming, more, off, closedHere,
}: NewIssueProps & { closedHere: () => boolean }) {
  const draft = { ...given, labels: pickedLabels(basics.labels, given.labels) }
  const box = useGoesAway<HTMLDivElement>(undefined, closedHere)
  const title = useRef<HTMLTextAreaElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const attach = useRef<HTMLSpanElement>(null)
  const [isPreview, setIsPreview] = useState(false)
  const isCreating = creating !== undefined
  // What is on its way to the server stays as it was sent. The fields keep the focus, and
  // say why they take nothing.
  const rests = creating === draft.id ? FILING : undefined
  const set = (change: Partial<IssueDraft>) => {
    if (rests === undefined) onChange({ ...draft, ...change }, draft)
  }
  const hasTitle = draft.title.trim() !== ''
  const isOnlyHere = kept.state === 'only_here' || kept.state === 'refused'
  const toTitle = () => title.current
  // After the preview, the text is there again only at the next drawing.
  const goesToText = useRef(false)
  useEffect(() => {
    if (!isPreview && goesToText.current) goTo(text.current)
    goesToText.current = false
  }, [isPreview])
  const files = useNextLine()

  // Every draft begins with its title: when this opens, the next one after "Create another",
  // and one from the list. At once, and not when the server has answered: whoever writes on is
  // in the middle of a sentence then.
  const draftId = draft.id
  useLayoutEffect(() => {
    // While the list of drafts is open it keeps the keyboard, whatever is asked for here.
    goTo(title.current)
  }, [draftId])

  const create = () => {
    if (off !== undefined || isCreating) return
    if (hasTitle) onCreate(draft)
    else goTo(title.current)
  }
  /** Before a button in here takes the Enter for itself. What opens over it, such as a list to
      pick from, is only in here for React. */
  const onKey = (event: KeyboardEvent) => {
    if (!event.currentTarget.contains(event.target as Node) || !isKeyFor('send', event.nativeEvent)) return
    event.preventDefault()
    event.stopPropagation()
    create()
  }

  return (
    <div ref={box} className="new-issue" onKeyDownCapture={onKey}>
      <header className="new-issue-head">
        <Heading slot="title">{draft.parent === null ? 'New issue in' : <><Words>{`Sub-issue of ${draft.parent}`}</Words> in</>}</Heading>
        <Picker
          label="Team"
          look="beside"
          caret
          none="Pick a team"
          choices={basics.teams.map(({ prefix, name }) => ({ id: prefix, name, right: prefix }))}
          value={draft.team}
          off={rests}
          onChange={(team) => {
            if (rests === undefined) onChange(intoTeam(draft, team, basics), draft)
          }}
        />
        <span className="new-issue-kept">
          <span role="status">
            {rests !== undefined ? (
              'It is being filed. Write on once Nonlinear has answered.'
            ) : (
              isOnlyHere && (
                <>
                  <Icon name="away" size={15} />
                  {kept.state === 'refused' ? <Words>{`Kept only in this window. ${kept.says}`}</Words> : 'Kept only in this window until Nonlinear answers'}
                </>
              )
            )}
          </span>
          {!isOnlyHere && rests === undefined && (
            <Drafts
              now={draft.id}
              drafts={drafts}
              onOpen={onOpenDraft}
              onOpened={() => {
                goTo(title.current)
              }}
              onThrowAway={onThrowAway}
              onPutBack={onPutBack}
              onForget={onForget}
              returnTo={toTitle}
              alone={kept.state === 'saved' && !isEmpty(draft) ? 'Draft saved' : ''}
              allHref={allDraftsHref}
              otherCount={otherDrafts}
            />
          )}
        </span>
      </header>

      <AllOff value={rests}>
      <div className="new-issue-body">
        <div role="status">
          {filed && (
            <p className="new-issue-filed">
              <StatusMark kind="done" silent />
              <span>
                <strong>{filed.id} is filed{filed.hasOwner ? '.' : ','}</strong>
                {!filed.hasOwner && ' and nobody has it yet.'}
              </span>
              {onOpenIssue && (
                <Button
                  look="text"
                  onPress={() => {
                    onOpenIssue(filed.id)
                  }}
                >
                  Open it
                </Button>
              )}
            </p>
          )}
        </div>
        <div className="new-issue-title">
          <Writes
            rests={rests !== undefined}
            label="Title"
            hideLabel
            look="bare"
            lines={1}
            autoFocus
            placeholder="What needs doing?"
            inputRef={title}
            value={draft.title}
            onChange={(now) => {
              set({ title: oneLine(now) })
            }}
            onKeyDown={(event) => {
              // Any other key goes on, such as Esc to the dialog. By itself it would end here.
              if (event.key !== 'Enter') {
                event.continuePropagation()
                return
              }
              event.preventDefault()
              // While the text is only shown, there is nothing to go on writing in.
              goesToText.current = isPreview
              if (isPreview) setIsPreview(false)
              else goTo(text.current)
            }}
          />
        </div>
        <Alike issues={alike.slice(0, 3)} crew={basics.crew} onOpen={onOpenIssue} returnTo={toTitle} />
        <div className="new-issue-text">
          {isPreview ? (
            <Markdown text={draft.description || 'Nothing is written here yet.'} />
          ) : (
            <Writes
              rests={rests !== undefined}
              label="Description"
              hideLabel
              look="bare"
              lines={2}
              placeholder="Say more, if it helps"
              inputRef={text}
              value={draft.description}
              onChange={(description) => {
                set({ description })
              }}
            />
          )}
        </div>
        <DoneMeans
          rests={rests !== undefined}
          lines={draft.doneMeans}
          onChange={(doneMeans) => {
            set({ doneMeans })
          }}
        />
        {draft.files.length > 0 && (
          <ul ref={files} className="new-issue-files" aria-label="Files">
            {draft.files.map(({ sha, name }) => (
              // The same contents can go along under two names.
              <li key={`${sha} ${name}`} data-key={`${sha} ${name}`} tabIndex={-1} aria-label={name}>
                <Icon name="clip" size={16} />
                <span>
                  <Words>{name}</Words>
                </span>
                <IconButton
                  icon="close"
                  label={`Take ${name} off`}
                  size={26}
                  iconSize={14}
                  onPress={() => {
                    // With the last one the list goes too. Then the keyboard goes on where
                    // the next file would come from.
                    if (draft.files.length === 1) attach.current?.querySelector('button')?.focus()
                    set({ files: draft.files.filter((one) => one.sha !== sha || one.name !== name) })
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        {coming}
        <Picks draft={draft} set={set} basics={basics} more={more} />
        {refused !== undefined && <Refused what="It wasn’t filed.">{refused}</Refused>}
        <div role="status">
          {unsure !== undefined && (
            <p className="new-issue-filed">
              <Icon name="away" size={16} />
              <span>
                <strong>{UNCLEAR}</strong> <Words>{unsure}</Words>
              </span>
            </p>
          )}
        </div>
      </div>
      </AllOff>

      <footer className="new-issue-foot">
        <span ref={attach}>
          {/* Its hidden input is one of React Aria's, and no field of what is around it. */}
          <InputContext value={null}>
            <FileTrigger
              allowsMultiple
              onSelect={(chosen) => {
                if (chosen?.length) onAttach([...chosen])
              }}
            >
              <Button look="quiet" icon="clip" off={off ?? rests}>
                Attach
              </Button>
            </FileTrigger>
          </InputContext>
        </span>
        <Button
          look="quiet"
          icon={isPreview ? 'write' : 'text'}
          // There and back: whoever presses it a second time means that.
          again
          onPress={() => {
            setIsPreview(!isPreview)
          }}
        >
          {isPreview ? 'Write' : 'Preview'}
        </Button>
        <span className="new-issue-another">
          <Switch label="Create another" isSelected={another} onChange={onAnother} />
        </span>
        <Button look="primary" keys="⌘ Enter" isDisabled={!hasTitle} isPending={isCreating} off={off} onPress={create}>
          Create issue
        </Button>
      </footer>
    </div>
  )
}

/** What may be the same work. It is said once it is there: somebody is typing just then. */
function Alike({ issues, crew, onOpen, returnTo }: { issues: readonly IssueRow[]; crew: Basics['crew']; onOpen: NewIssueProps['onOpenIssue']; returnTo: () => HTMLElement | null }) {
  return (
    <div role="status">
      {issues.length > 0 && (
        <div className="new-issue-alike">
          <p className="new-issue-alike-head">
            <Icon name="same" size={18} color="acc" />
            This looks like it is filed already
          </p>
          {issues.map((issue) => (
            // Another issue in its place is another button. So a press opens the one on
            // which it began, or none.
            <Same key={issue.id} issue={issue} crew={crew} onOpen={onOpen} returnTo={returnTo} />
          ))}
          <p className="new-issue-alike-foot">If yours is different work, just carry on.</p>
        </div>
      )}
    </div>
  )
}

/** One issue that may be the same. They come and go while the title is typed. If this one goes
    while it has the focus, the title has it again. */
function Same({ issue: { id, title, status_kind, claim, outside }, crew, onOpen, returnTo }: { issue: IssueRow; crew: Basics['crew']; onOpen: NewIssueProps['onOpenIssue']; returnTo: () => HTMLElement | null }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  const its = (
    <>
      <StatusMark kind={status_kind} />
      <span className="new-issue-id">{id}</span>
      <span className="new-issue-same-title">
        <Title>{title}</Title>
      </span>
      {outside && <FromOutside />}
      {claim && (
        <span className="new-issue-who">
          <Portrait name={claim.crew} face={crew.find(({ name }) => name === claim.crew)?.portrait} size={20} silent />
          <Words>{claim.crew}</Words> has it
        </span>
      )}
    </>
  )
  if (!onOpen) return <div className="new-issue-same">{its}</div>
  return (
    <div ref={box} className="new-issue-same-box">
      <Pressed
        className="new-issue-same"
        onPress={() => {
          onOpen(id)
        }}
      >
        {its}
        <span className="new-issue-open">Open it</span>
      </Pressed>
    </div>
  )
}

interface DoneMeansProps {
  rests: boolean
  lines: IssueDraft['doneMeans']
  onChange: (lines: IssueDraft['doneMeans']) => void
}

function DoneMeans({ rests, lines, onChange }: DoneMeansProps) {
  const list = useRef<HTMLUListElement>(null)
  /** The line to go to once it is there. */
  const next = useRef<string>(undefined)
  useEffect(() => {
    if (next.current === undefined) return
    goTo(list.current?.querySelector<HTMLTextAreaElement>(`[data-line="${next.current}"] textarea`))
    next.current = undefined
  }, [lines])

  const addAfter = (at: number) => {
    const id = crypto.randomUUID()
    next.current = id
    onChange([...lines.slice(0, at + 1), { id, text: '' }, ...lines.slice(at + 1)])
  }
  /** Backspace took a line away, and is still held down. */
  const tookLine = useRef(false)
  /** Whether the key was for the lines. If not, it goes on. */
  const isOurs = (at: number, { key, metaKey, repeat }: KeyboardEvent): boolean => {
    if (!repeat) tookLine.current = false
    if (metaKey) return false
    if (key === 'Enter') {
      // A key that is held down adds one line, and not one for each repeat.
      if (!repeat) addAfter(at)
      return true
    }
    if (key !== 'Backspace') return false
    // Held down, it empties a line and stops there. It doesn't go on into the line above.
    if (repeat) return tookLine.current || lines[at]?.text === ''
    if (lines[at]?.text !== '' || lines.length === 1) return false
    tookLine.current = true
    next.current = lines[at === 0 ? 1 : at - 1]?.id
    onChange(lines.filter((_, i) => i !== at))
    return true
  }
  /** Each pasted line becomes a line: the first goes where the cursor is. */
  const paste = (at: number, pasted: string, { value, selectionStart, selectionEnd }: HTMLTextAreaElement | HTMLInputElement) => {
    const [first = '', ...others] = pastedLines(pasted)
    const more = others.map((text) => ({ id: crypto.randomUUID(), text }))
    next.current = more.at(-1)?.id
    onChange(
      lines.flatMap((one, i) =>
        i === at ? [{ id: one.id, text: value.slice(0, selectionStart ?? value.length) + first + value.slice(selectionEnd ?? value.length) }, ...more] : [one],
      ),
    )
  }
  return (
    <section className="new-issue-means">
      <h3>Done means</h3>
      <ul ref={list}>
        {lines.map(({ id, text }, at) => (
          <li key={id} data-line={id}>
            <StatusMark kind="todo" size={16} silent />
            <Writes
              rests={rests}
              label={`Done means, line ${String(at + 1)}`}
              hideLabel
              look="bare"
              lines={1}
              value={text}
              onChange={(now) => {
                onChange(lines.map((one) => (one.id === id ? { id, text: oneLine(now) } : one)))
              }}
              onKeyDown={(event) => {
                if (isOurs(at, event)) event.preventDefault()
                else event.continuePropagation()
              }}
              onPaste={(event) => {
                const pasted = event.clipboardData.getData('text/plain')
                if (!/[\r\n]/.test(pasted)) return
                event.preventDefault()
                paste(at, pasted, event.currentTarget)
              }}
            />
          </li>
        ))}
      </ul>
      <MayBeOff
        className="new-issue-add"
        onPress={() => {
          addAfter(lines.length - 1)
        }}
      >
        <Icon name="plus" size={16} />
        {lines.length === 0 ? 'Add what has to be so for it to be done' : 'Add a line'}
      </MayBeOff>
    </section>
  )
}

interface PicksProps extends Pick<NewIssueProps, 'draft' | 'basics' | 'more'> {
  set: (change: Partial<IssueDraft>) => void
}

/** What else is known about it already. All of it can stay empty. */
function Picks({ draft, set, basics, more }: PicksProps) {
  const { team, dueOn } = draft
  const statuses = basics.teams.find(({ prefix }) => prefix === team)?.statuses.filter(({ hidden }) => !hidden) ?? []
  // What the server takes by itself.
  const status = draft.status ?? statuses.find(({ kind }) => kind === 'todo')?.id ?? null
  const projects: PickerChoice<number>[] = [
    { id: NO_PROJECT, name: 'No project' },
    ...basics.projects
      .filter((one) => one.team === team)
      .map(({ id, name, color }) => ({ id, name, icon: <ProjectMark color={color} size={15} /> })),
  ]
  const people: PickerChoice<string>[] = [
    { id: YOU, name: 'You', icon: <Portrait name="You" owner size={18} silent /> },
    ...crewOf(basics.crew, team)
      .map(({ name, portrait }) => ({ id: name, name, icon: <Portrait name={name} face={portrait} size={18} silent /> })),
  ]
  return (
    <div className="new-issue-picks">
      <Picker
        label="Project"
        none="Project"
        icon="folder"
        choices={projects}
        value={draft.project}
        onChange={(project) => {
          set({ project: project === NO_PROJECT ? null : project })
        }}
      />
      <Picker
        label="Status"
        none="Status"
        choices={statuses.map(({ id, name, kind }) => ({ id, name, icon: <StatusMark kind={kind} size={15} silent /> }))}
        value={status}
        onChange={(now) => {
          set({ status: now })
        }}
      />
      <Picker
        label="Priority"
        none="Priority"
        icon={<PriorityMark level={0} size={14} silent />}
        choices={priorities.map((level) => ({ id: level, name: priorityName(level), icon: <PriorityMark level={level} size={14} silent /> }))}
        value={draft.priority === 0 ? null : draft.priority}
        onChange={(priority) => {
          set({ priority })
        }}
      />
      <Picker
        label="Label"
        none="Label"
        icon="tag"
        several
        search="Find a label"
        choices={basics.labels
          .filter((one) => one.team === null || one.team === team)
          .map(({ id, name, color, group }) => ({ id, name, icon: <LabelDot color={color} />, ...(group !== null && { group }) }))}
        value={draft.labels}
        onChange={(labels) => {
          set({ labels: pickedLabels(basics.labels, labels, draft.labels) })
        }}
      />
      <Picker
        label="Owner"
        none="Owner"
        icon="person"
        several
        choices={people}
        value={draft.owners}
        onChange={(owners) => {
          set({ owners })
        }}
      />
      <DayPick
        label="Due"
        side="bottom start"
        value={dueOn}
        onChange={(day) => {
          set({ dueOn: day })
        }}
        button={
          <Button size="snug" icon="calendar" look={dueOn === null ? 'quiet' : 'secondary'}>
            {dueOn === null ? 'Due' : <Day on={dueOn} form="plain" />}
          </Button>
        }
      />
      {more && (
        <Menu label="More about it" side="bottom start" button={<Button size="snug" icon="more" look="quiet">More</Button>}>
          {more}
        </Menu>
      )}
    </div>
  )
}
