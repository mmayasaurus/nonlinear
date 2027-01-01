import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { usePress } from 'react-aria/usePress'
import { FromOutside, PriorityMark, StatusMark } from '../../icons/marks.tsx'
import { OurPortrait, Portrait } from '../../icons/portraits.tsx'
import { capsFor, isKeyFor } from '../../keys.ts'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Keys } from '../../parts/keys.tsx'
import { useVirtualLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Title } from '../../parts/title.tsx'
import type { Basics } from '../../wire/Basics.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { cycleChoices } from '../issues/choices.tsx'
import { pickedLabels } from '../issues/edits.ts'
import { labelChoices, NO_PROJECT, ownerChoices, priorityChoices, projectChoices } from '../new/choices.tsx'
import { intoTeam, oneLine, type IssueDraft } from '../new/draft.ts'
import './quick.css'

/** So long "TST-41 is added" stays, in milliseconds. Then the window closes. */
const STAYS = 2_000
/** So many of those that were found are shown. */
const MOST = 3
/** What somebody writes stands above the lines that were found, and the arrows lead back to it. */
const WORDS = ''

export interface QuickAddProps {
  /** What stands there. As in New issue: it is kept outside with each letter, so closing loses nothing. */
  draft: IssueDraft
  onChange: (draft: IssueDraft) => void
  basics: Pick<Basics, 'teams' | 'projects' | 'labels' | 'crew'>
  /** Issues with these words. The first three are shown. */
  found: readonly IssueRow[]
  /** Shows it in the big window. */
  onOpenIssue: (id: string) => void
  /** `opens`: the big window shows it as soon as it is there, and this one closes. */
  onCreate: (draft: IssueDraft, opens: boolean) => void
  /** It is on its way to the server. Nothing can be written until the answer. */
  isCreating?: boolean
  waiting?: string | undefined
  /** The server has it. This says so for a moment, and calls `onClose`. */
  added?: { id: string; title: string; hasOwner: boolean } | null
  /** Why it isn't saved, in one sentence. */
  refused?: string | undefined
  /** The keys that open and close it from any app. */
  keys: readonly string[] | null
  /** Puts a text where ⌘V finds it. Without it, the page does that itself. */
  onCopy?: (text: string) => Promise<void>
  onClose: () => void
}

/** The small window over any app: a new issue, or an old one that is found again. It is all that is
    in its window, and as high as it needs to be. */
export function QuickAdd(props: QuickAddProps) {
  const { added = null, onClose } = props
  const box = useRef<HTMLElement>(null)
  const close = useEffectEvent(onClose)
  const id = added?.id
  useEffect(() => {
    if (id === undefined) return
    // The field is gone, and Esc still has to arrive.
    box.current?.focus()
    const timer = setTimeout(() => { close() }, STAYS)
    return () => { clearTimeout(timer) }
  }, [id])
  return (
    <section
      ref={box}
      className="quick"
      aria-label="New issue"
      tabIndex={-1}
      onKeyDown={(event) => {
        // What opens over it, such as a list to pick from, is only in here for React, and has its own Esc.
        if (event.key !== 'Escape' || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return
        event.preventDefault()
        onClose()
      }}
    >
      <div role="status">
        {added && (
          <div className="quick-added">
            <StatusMark kind="done" size={30} silent />
            <p>
              <strong>Created {added.id}</strong>
              <span><Words>{added.title}</Words>{/[.!?…]$/.test(added.title) ? '' : '.'}{!added.hasOwner && ' Unassigned.'}</span>
            </p>
          </div>
        )}
      </div>
      {!added && <Writing {...props} />}
    </section>
  )
}

// `async`, so that it is also a no if the page may not do that at all.
const copyHere = async (text: string) => {
  await navigator.clipboard.writeText(text)
}

function Writing({ draft: given, onClose, onChange, basics, found: all, onOpenIssue, onCreate, isCreating = false, waiting, refused: no, keys, onCopy = copyHere }: QuickAddProps) {
  const draft = { ...given, labels: pickedLabels(basics.labels, given.labels) }
  const { title } = draft
  const words = useRef<HTMLInputElement>(null)
  const list = useId()
  const hasWords = title.trim() !== ''
  /** Something else stands here since the server's no: that was about what was sent. */
  const [isOther, setOther] = useState(false)
  const refused = isOther || isCreating ? undefined : no
  const found = hasWords && refused === undefined && !isCreating ? all.slice(0, MOST) : []
  /** The one that the arrows are at. It may be gone by now, and then Enter does nothing: whoever
      meant to open it doesn't want a new issue. */
  const [marked, setMarked] = useState<string | null>(null)
  const at = found.findIndex(({ id }) => id === marked)
  const mark = found[at]
  // Agents work meanwhile. Enter right after an arrow could open a line that nobody has seen yet, or add an issue.
  const lines = useVirtualLines(title, [WORDS, ...found.map(({ id }) => id)], true)
  const goTo = (id: string | null) => {
    setMarked(id)
    lines.cameTo(id ?? WORDS)
  }
  const [isInWords, setInWords] = useState(true)
  const [copied, setCopied] = useState<{ text: string; worked: boolean } | null>(null)

  useLayoutEffect(() => {
    const field = words.current
    field?.focus()
    field?.setSelectionRange(field.value.length, field.value.length)
  }, [])

  const changeTo = (now: IssueDraft) => {
    if (isCreating) return
    if (no !== undefined) setOther(true)
    onChange(now)
  }
  const set = (change: Partial<IssueDraft>) => {
    changeTo({ ...draft, ...change })
  }
  /** Which of both ways it was tried last, for "Try again". */
  const [opens, setOpens] = useState(false)
  const send = (now: boolean) => {
    if (isCreating) return
    if (!hasWords) {
      words.current?.focus()
      return
    }
    setOpens(now)
    setOther(false)
    onCreate(draft, now)
  }

  const onKey = (event: KeyboardEvent) => {
    if (!event.currentTarget.contains(event.target as Node)) return
    lines.onKeyDownCapture(event)
    if (event.isDefaultPrevented() || !isKeyFor('send', event.nativeEvent)) return
    event.preventDefault()
    event.stopPropagation()
    send(true)
  }
  const onWordsKey = (event: KeyboardEvent & { continuePropagation: () => void }) => {
    const { key, metaKey, ctrlKey, altKey, shiftKey, repeat } = event
    const isPlain = !metaKey && !ctrlKey && !altKey && !shiftKey
    if (isPlain && key === 'Enter') {
      event.preventDefault()
      if (repeat) return
      if (mark) onOpenIssue(mark.id)
      else if (marked === null) send(false)
      else goTo(null)
    } else if (isPlain && (key === 'ArrowDown' || key === 'ArrowUp') && found.length > 0) {
      event.preventDefault()
      const to = key === 'ArrowDown' ? Math.min(at + 1, found.length - 1) : at - 1
      goTo(found[to]?.id ?? null)
    } else event.continuePropagation()
  }

  // Whoever picked something goes on with the words, and Enter adds it then.
  const goesBack = useRef(false)
  const back = {
    onOpenChange: (isOpen: boolean) => {
      // Whoever closed it with a press on the words is there already.
      goesBack.current = !isOpen && document.activeElement !== words.current
    },
  }
  const copy = () => {
    onCopy(title.trim()).then(
      () => { setCopied({ text: title, worked: true }) },
      () => { setCopied({ text: title, worked: false }) },
    )
  }
  const isCopied = copied?.worked === true && copied.text === title
  return (
    <div className="quick-writing" onKeyDownCapture={onKey}>
      <div className="quick-words">
        <OurPortrait size={34} silent />
        <Field
          label="Issue title"
          hideLabel
          look="bare"
          placeholder="Issue title"
          inputRef={words}
          isReadOnly={isCreating}
          value={title}
          onChange={(now) => {
            setMarked(null)
            lines.cameTo(null)
            set({ title: oneLine(now) })
          }}
          onFocus={() => {
            goesBack.current = false
            setInWords(true)
          }}
          onBlur={() => { setInWords(false) }}
          onKeyDown={onWordsKey}
          // As in Search: the focus stays here, and the mark moves in the list.
          aria-controls={found.length > 0 ? list : undefined}
          aria-autocomplete="list"
          aria-activedescendant={mark && `${list}-${mark.id}`}
        />
      </div>
      <div
        className="quick-picks"
        onFocusCapture={() => {
          if (!goesBack.current) return
          goesBack.current = false
          words.current?.focus()
        }}
      >
        <Picks draft={draft} set={set} onInto={changeTo} basics={basics} back={back} off={isCreating ? 'Creating issue…' : undefined} />
      </div>
      <p role="status" className="unseen">{found.length > 0 ? `Possible matches (${String(found.length)})` : ''}</p>
      {found.length > 0 && (
        <div className="quick-found">
          <p aria-hidden="true">Possible matches</p>
          <div role="listbox" id={list} aria-label="Possible matches">
            {found.map((issue) => (
              <Line
                key={issue.id}
                id={`${list}-${issue.id}`}
                issue={issue}
                crew={basics.crew}
                isMarked={issue.id === marked}
                onOpen={() => { onOpenIssue(issue.id) }}
              />
            ))}
          </div>
        </div>
      )}
      <div role="alert">
        {refused !== undefined && (
          <div className="quick-refused">
            <StatusMark kind="stuck" size={20} silent />
            <p>
              <strong>Unsaved changes</strong>
              <br />
              <Words>{refused}</Words> Your text stays here.
              {copied?.worked === false && ' Select the text and press ⌘C to copy it.'}
            </p>
            <Button onPress={copy} label={isCopied ? 'Copied' : 'Copy draft'}>{isCopied ? 'Copied' : 'Copy draft'}</Button>
            <Button look="primary" isPending={isCreating} onPress={() => { send(opens) }}>Try again</Button>
          </div>
        )}
      </div>
      {refused === undefined && (
        <div className="quick-does" data-in-words={isInWords || undefined}>
          {isCreating ? (
            <span role="status">{waiting ?? 'Creating issue…'}</span>
          ) : mark ? (
            <>
              <Does keys={['Enter']}>Open {mark.id}</Does>
              {at === 0 && <Does keys={['↑']}>Back to draft</Does>}
            </>
          ) : hasWords ? (
            <>
              <Does keys={['Enter']} onPress={() => { send(false) }}>Create issue</Does>
              <Does keys={capsFor('send')} onPress={() => { send(true) }}>Create and open</Does>
              {found.length > 0 && <Does keys={['↓']}>Select a match</Does>}
            </>
          ) : null}
          {hasWords ? (
            <Does keys={['Esc']} isLast onPress={isCreating ? undefined : onClose}>{isCreating ? 'Close' : 'Save draft'}</Does>
          ) : (
            <>
              <Does keys={['Esc']} onPress={onClose}>Close</Does>
              {keys && <Does keys={keys} isLast>Toggle Quick Add</Does>}
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** What a key does here. */
function Does({ keys, isLast = false, children, onPress }: { keys: readonly string[]; isLast?: boolean; children: ReactNode; onPress?: (() => void) | undefined }) {
  const caps = <Keys press={keys} silent={!!onPress} />
  return (
    <span data-last={isLast || undefined} data-words-only={keys[0] === 'Enter' || keys[0] === '↓' || undefined}>
      {onPress ? <Button look="quiet" size="small" onPress={onPress}>{caps}{children}</Button> : <>{caps}<span>{children}</span></>}
    </span>
  )
}

interface PicksProps {
  draft: IssueDraft
  set: (change: Partial<IssueDraft>) => void
  /** Into another team: more than one thing changes. */
  onInto: (draft: IssueDraft) => void
  basics: QuickAddProps['basics']
  back: { onOpenChange: (isOpen: boolean) => void }
  off: string | undefined
}

function Picks({ draft, set, onInto, basics, back, off }: PicksProps) {
  const { team } = draft
  const { teams } = basics
  const of = teams.find(({ prefix }) => prefix === team)
  const cycle = of?.cycles && cycleChoices(of).find(({ id }) => id === draft.cycle)
  const milestone = basics.projects.find(({ id }) => id === draft.project)?.milestones?.find(({ id }) => id === draft.milestone)
  return (
    <>
      {(teams.length > 1 || !teams.some(({ prefix }) => prefix === team)) && (
        <Picker
          {...back}
          off={off}
          label="Team"
          none="Choose a team"
          choices={teams.map(({ prefix, name }) => ({ id: prefix, name }))}
          value={team}
          onChange={(prefix) => { onInto(intoTeam(draft, prefix, basics)) }}
        />
      )}
      <Picker
        {...back}
        off={off}
        label="Project"
        search="Find a project"
        none="No project"
        icon="folder"
        choices={[
          { id: NO_PROJECT, name: 'No project' },
          ...teams.flatMap(({ prefix, name }) => projectChoices(basics.projects, prefix).map((one) => (teams.length > 1 ? { ...one, group: name } : one))),
        ]}
        value={draft.project}
        onChange={(project) => {
          const to = basics.projects.find(({ id }) => id === project)
          onInto({ ...(to ? intoTeam(draft, to.team, basics) : draft), project: to?.id ?? null, milestone: undefined })
        }}
      />
      {/* New Issue can add these to a shared draft. Keep a way to clear them here. */}
      {draft.cycle != null && <Button icon="close" off={off} onPress={() => { set({ cycle: null }) }}>
        {cycle ? `Remove ${cycle.name}` : 'Remove unavailable cycle'}
      </Button>}
      {draft.milestone !== undefined && <Button icon="close" off={off} onPress={() => { set({ milestone: undefined }) }}>
        {milestone ? <>Remove milestone <Words>{milestone.name}</Words></> : 'Remove unavailable milestone'}
      </Button>}
      <Picker
        {...back}
        off={off}
        label="Priority"
        none="Priority"
        icon={<PriorityMark level={0} size={14} silent />}
        choices={priorityChoices()}
        value={draft.priority === 0 ? null : draft.priority}
        onChange={(priority) => { set({ priority }) }}
      />
      <Picker
        {...back}
        off={off}
        label="Owner"
        none="Unassigned"
        icon="nobody"
        several
        choices={ownerChoices(basics.crew, team)}
        value={draft.owners}
        onChange={(owners) => { set({ owners }) }}
      />
      <Picker
        {...back}
        off={off}
        label="Label"
        none="Label"
        icon="tag"
        several
        search="Find a label"
        choices={labelChoices(basics.labels, team)}
        value={draft.labels}
        onChange={(labels) => { set({ labels: pickedLabels(basics.labels, labels, draft.labels) }) }}
      />
    </>
  )
}

interface LineProps {
  id: string
  issue: IssueRow
  crew: Basics['crew']
  isMarked: boolean
  onOpen: () => void
}

/** One that was found. The words keep the focus, and a press opens it. */
function Line({ id, issue, crew, isMarked, onOpen }: LineProps) {
  const { pressProps } = usePress({ onPress: onOpen, preventFocusOnPress: true })
  const { claim } = issue
  return (
    <div {...pressProps} role="option" id={id} aria-selected={isMarked} tabIndex={-1} className="quick-line">
      <StatusMark kind={issue.status_kind} size={17} />
      <span className="quick-id">{issue.id}</span>
      <span className="quick-title"><Title>{issue.title}</Title></span>
      {issue.outside && <FromOutside />}
      {claim && <Portrait name={claim.crew} face={crew.find(({ name }) => name === claim.crew)?.portrait} size={20} />}
    </div>
  )
}
