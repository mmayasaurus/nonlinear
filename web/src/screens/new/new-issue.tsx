import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Heading } from 'react-aria-components/Dialog'
import { Icon } from '../../icons/icon.tsx'
import { LabelDot, priorities, PriorityMark, priorityName, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { isKeyFor } from '../../keys.ts'
import { Day } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu } from '../../parts/menu.tsx'
import { Picker, type PickerChoice } from '../../parts/picker.tsx'
import { Switch } from '../../parts/tick.tsx'
import type { Basics } from '../../wire/Basics.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { intoTeam, isEmpty, oneLine, type DraftLine, type IssueDraft } from './draft.ts'
import { Drafts } from './drafts.tsx'
import './new-issue.css'

export interface NewIssueProps {
  isOpen: boolean
  /** By Esc or the cross. The draft stays, so nothing is asked. */
  onClose: () => void
  /** What stands there. It is kept outside, and nothing that is typed is anywhere else. */
  draft: IssueDraft
  /** With each letter and each choice. */
  onChange: (draft: IssueDraft) => void
  basics: Pick<Basics, 'teams' | 'projects' | 'labels' | 'crew'>
  /** Where the draft is kept now. `window`: only here, because the server doesn't answer. */
  kept: 'saved' | 'saving' | 'window'
  /** All that are kept, this one too, the newest first. */
  drafts: readonly DraftLine[]
  onOpenDraft: (id: string) => void
  onThrowAway: (id: string) => void
  onPutBack: (id: string) => void
  /** Issues that may be the same one. The first three are shown. */
  alike: readonly IssueRow[]
  onOpenIssue: (id: string) => void
  /** The one before, if it was filed a moment ago and "Create another" is on. */
  filed?: { id: string; hasOwner: boolean } | undefined
  another: boolean
  onAnother: (another: boolean) => void
  onCreate: () => void
  isCreating?: boolean
  onAttach: () => void
  /** The lines of the menu "More". Without them it isn't there. */
  more?: ReactNode
  /** Why nothing can be filed or attached now. Writing goes on. */
  off?: string | undefined
}

/** `owner` in the lists of the server. */
const YOU = 'owner'
const NO_PROJECT = 0

/** To a field, to go on writing: behind what stands there, not in front of it. */
function goTo(field: HTMLTextAreaElement | null | undefined) {
  field?.focus()
  field?.setSelectionRange(field.value.length, field.value.length)
}

/** Writes down a new issue. */
export function NewIssue(props: NewIssueProps) {
  const { isOpen, onClose } = props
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
      <Writing {...props} />
    </Dialog>
  )
}

function Writing({
  draft, onChange, basics, kept, drafts, onOpenDraft, onThrowAway, onPutBack, alike, onOpenIssue, filed,
  another, onAnother, onCreate, isCreating = false, onAttach, more, off,
}: NewIssueProps) {
  const title = useRef<HTMLTextAreaElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const [isPreview, setIsPreview] = useState(false)
  const set = (change: Partial<IssueDraft>) => {
    onChange({ ...draft, ...change })
  }
  const hasTitle = draft.title.trim() !== ''

  // What somebody opened this for. And after one is filed, the next one begins with its title.
  const filedId = filed?.id
  const wasFiled = useRef<string>(undefined)
  useEffect(() => {
    if (filedId !== undefined || wasFiled.current === undefined) goTo(title.current)
    wasFiled.current = filedId ?? ''
  }, [filedId])

  const create = () => {
    if (off !== undefined || isCreating) return
    if (hasTitle) onCreate()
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
    <div className="new-issue" onKeyDownCapture={onKey}>
      <header className="new-issue-head">
        <Heading slot="title">New issue in</Heading>
        <Picker
          label="Team"
          look="beside"
          caret
          none="Pick a team"
          choices={basics.teams.map(({ prefix, name }) => ({ id: prefix, name, right: prefix }))}
          value={draft.team}
          onChange={(team) => {
            onChange(intoTeam(draft, team, basics))
          }}
        />
        <span className="new-issue-kept">
          <span role="status">
            {kept === 'window' && (
              <>
                <Icon name="away" size={15} />
                Kept only in this window until Nonlinear answers
              </>
            )}
          </span>
          {kept !== 'window' && (
            <Drafts
              now={draft.id}
              drafts={drafts}
              onOpen={onOpenDraft}
              onThrowAway={onThrowAway}
              onPutBack={onPutBack}
              alone={kept === 'saved' && !isEmpty(draft) ? 'Draft saved' : ''}
            />
          )}
        </span>
      </header>

      <div className="new-issue-body">
        <div role="status">
          {filed && (
            <p className="new-issue-filed">
              <StatusMark kind="done" silent />
              <span>
                <strong>{filed.id} is filed{filed.hasOwner ? '.' : ','}</strong>
                {!filed.hasOwner && ' and nobody has it yet.'}
              </span>
              <Button
                look="text"
                onPress={() => {
                  onOpenIssue(filed.id)
                }}
              >
                Open it
              </Button>
            </p>
          )}
        </div>
        <div className="new-issue-title">
          <Field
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
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
                event.continuePropagation()
                return
              }
              event.preventDefault()
              goTo(text.current)
            }}
          />
        </div>
        <Alike issues={alike.slice(0, 3)} crew={basics.crew} onOpen={onOpenIssue} />
        <div className="new-issue-text">
          {isPreview ? (
            <Markdown text={draft.description || 'Nothing is written here yet.'} />
          ) : (
            <Field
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
          lines={draft.doneMeans}
          onChange={(doneMeans) => {
            set({ doneMeans })
          }}
        />
        {draft.files.length > 0 && (
          <ul className="new-issue-files" aria-label="Files">
            {draft.files.map(({ sha, name }) => (
              <li key={sha}>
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
                    set({ files: draft.files.filter((one) => one.sha !== sha) })
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        <Picks draft={draft} set={set} basics={basics} more={more} />
      </div>

      <footer className="new-issue-foot">
        <Button look="quiet" icon="clip" off={off} onPress={onAttach}>
          Attach
        </Button>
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
function Alike({ issues, crew, onOpen }: { issues: readonly IssueRow[]; crew: Basics['crew']; onOpen: (id: string) => void }) {
  return (
    <div role="status">
      {issues.length > 0 && (
        <div className="new-issue-alike">
          <p className="new-issue-alike-head">
            <Icon name="same" size={18} color="acc" />
            This looks like it is filed already
          </p>
          {issues.map(({ id, title, status_kind, claim }) => (
            <Pressed
              // Another issue in its place is another button. So a press opens the one on
              // which it began, or none.
              key={id}
              className="new-issue-same"
              onPress={() => {
                onOpen(id)
              }}
            >
              <StatusMark kind={status_kind} />
              <span className="new-issue-id">{id}</span>
              <span className="new-issue-same-title">
                <Words>{title}</Words>
              </span>
              {claim && (
                <span className="new-issue-who">
                  <Portrait name={claim.crew} face={crew.find(({ name }) => name === claim.crew)?.portrait} size={20} silent />
                  {claim.crew} has it
                </span>
              )}
              <span className="new-issue-open">Open it</span>
            </Pressed>
          ))}
          <p className="new-issue-alike-foot">If yours is different work, just carry on.</p>
        </div>
      )}
    </div>
  )
}

interface DoneMeansProps {
  lines: IssueDraft['doneMeans']
  onChange: (lines: IssueDraft['doneMeans']) => void
}

function DoneMeans({ lines, onChange }: DoneMeansProps) {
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
  /** Whether the key was for the lines. If not, it goes on. */
  const isOurs = (at: number, { key, metaKey, nativeEvent }: KeyboardEvent): boolean => {
    if (nativeEvent.isComposing || metaKey) return false
    if (key === 'Enter') {
      addAfter(at)
      return true
    }
    if (key !== 'Backspace' || lines[at]?.text !== '' || lines.length === 1) return false
    next.current = lines[at === 0 ? 1 : at - 1]?.id
    onChange(lines.filter((_, i) => i !== at))
    return true
  }
  return (
    <section className="new-issue-means">
      <h3>Done means</h3>
      <ul ref={list}>
        {lines.map(({ id, text }, at) => (
          <li key={id} data-line={id}>
            <StatusMark kind="todo" size={16} silent />
            <Field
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
            />
          </li>
        ))}
      </ul>
      <Pressed
        className="new-issue-add"
        onPress={() => {
          addAfter(lines.length - 1)
        }}
      >
        <Icon name="plus" size={16} />
        {lines.length === 0 ? 'Add what has to be so for it to be done' : 'Add a line'}
      </Pressed>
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
    ...basics.crew
      .filter(({ teams }) => teams.length === 0 || teams.includes(team))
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
          set({ labels })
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
