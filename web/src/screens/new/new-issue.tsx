import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Heading } from 'react-aria-components/Dialog'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { GridList, GridListItem, type Selection } from 'react-aria-components/GridList'
import { InputContext } from 'react-aria-components/Input'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Icon } from '../../icons/icon.tsx'
import { FromOutside, PriorityMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { isKeyFor } from '../../keys.ts'
import { Day } from '../../parts/ago.tsx'
import { whileAway } from '../../parts/away.ts'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { DayPick } from '../../parts/day-pick.tsx'
import type { DraftState } from '../../parts/drafts.ts'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import type { FocusEditor } from '../../parts/page/page-text.tsx'
import { PageField } from '../../parts/page/page-field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { useLines, useNextLine } from '../../parts/lines.ts'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Choices } from '../../parts/choices.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Picker } from '../../parts/picker.tsx'
import { Switch, TickBox } from '../../parts/tick.tsx'
import { Title } from '../../parts/title.tsx'
import type { Basics } from '../../wire/Basics.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ListPreview } from '../../wire/ListPreview.ts'
import type { NewIssue as WireNewIssue } from '../../wire/NewIssue.ts'
import { pickedLabels } from '../issues/edits.ts'
import { Refused } from '../said/refused.tsx'
import { typeName } from '../said/said.ts'
import { cycleChoices } from '../issues/choices.tsx'
import { scaleOf, sizeName } from '../estimates/scale.ts'
import { SizeChoices } from '../estimates/size.tsx'
import { labelChoices, NO_PROJECT, ownerChoices, priorityChoices, projectChoices } from './choices.tsx'
import { AreaAsk } from '../issues/area.tsx'
import { intoTeam, isEmpty, oneLine, pastedLines, UNCLEAR, type DraftLine, type IssueDraft } from './draft.ts'
import { Drafts } from './drafts.tsx'
import type { Added, Landed } from './filing.ts'
import { addedWords, countedIssues, depthOf, hasLineBreak, hasShownDuplicates, initialTicks, lineKeys, resolveTicks, ticksToSaved, toCreateMany, toggleTick } from './several.ts'
import { useThrownDrafts } from './thrown-drafts.ts'
import './new-issue.css'

/** What `WindowOp::ReadList` gives back, together with titles of any likely duplicates. */
export interface ReadListAnswer {
  lines: readonly ListPreview[]
  titles?: Readonly<Record<string, string>>
}

/** Static state for showing the pasted-list view without a live `ReadList` call (for the gallery). */
export interface ListViewState {
  lines?: readonly ListPreview[]
  titles?: Readonly<Record<string, string>>
  ticks?: readonly boolean[]
  loading?: boolean
  problem?: string
}

export interface NewIssueProps {
  beginWithTemplate?: boolean
  previewingTemplate?: boolean
  onBlank?: () => void
  templates?: readonly import('../../wire/IssueTemplate.ts').IssueTemplate[] | undefined
  onTemplate?: ((one: import('../../wire/IssueTemplate.ts').IssueTemplate) => void) | undefined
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
  /** Where a team is added. An issue needs one. */
  addTeamHref?: string | undefined
  /** Drafts on that page that aren't in `drafts`. */
  otherDrafts?: number | undefined
  /** Issues that may be the same one. The first three are shown. */
  githubParents?: readonly IssueRow[] | undefined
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
  /** Reads a pasted multi-line text for a list of issues (`WindowOp::ReadList`). Without it,
      pasting stays ordinary text. */
  onReadList?: ((team: string, text: string) => Promise<ReadListAnswer>) | undefined
  /** Makes a list of what was pasted, if the draft still says exactly that. Says whether it did.
      Without it, it is changed via `onChange`. */
  onConvertToList?: ((landed: Landed) => Promise<boolean>) | undefined
  /** Makes one issue of the list again, with the words where they were pasted. */
  onWriteOne?: (() => void) | undefined
  /** Adds the chosen lines of a pasted list together (`Op::CreateMany`). `anew`: the owner has read
      that the list was added already, and wants these as new issues all the same. */
  onCreateMany?: ((draft: IssueDraft, list: { issues: WireNewIssue[]; under: (number | null)[]; anyway: boolean; anew: boolean }) => void) | undefined
  /** The list was added before, so the last press added nothing. */
  added?: Added | undefined
  /** Pre-loaded list view state, for the gallery. */
  listState?: ListViewState | undefined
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
  own?: ReactNode
  more?: ReactNode | ((newArea: () => void) => ReactNode)
  /** Why nothing can be filed or attached now. Writing goes on. */
  off?: string | undefined
}

const FILING = 'Creating issue…'
const NO_LINES: readonly ListPreview[] = []
const NO_TICKS: readonly boolean[] = []
const NO_TITLES: Readonly<Record<string, string>> = {}

/** To a field, to go on writing: behind what stands there, not in front of it. */
function goTo(field: HTMLTextAreaElement | null | undefined) {
  field?.focus()
  field?.setSelectionRange(field.value.length, field.value.length)
}

/** A field that rests while the draft is being filed. It keeps the focus and takes nothing. The
    line at the top says why, so no note of its own lies over what stands below it. */
function Writes({ rests, onKeyDown, formatted, focusRef, onPagePaste, ...field }: ComponentProps<typeof Field> & { rests: boolean; formatted?: boolean; focusRef?: ComponentProps<typeof PageField>['focusRef']; onPagePaste?: () => void }) {
  const { onPaste, ...common } = field
  const input: ComponentProps<typeof Field> = {
    ...common,
    isReadOnly: rests,
    onKeyDown: (event) => {
      // Where nothing can be written, Backspace is “one page back” to WebKit.
      if (rests && event.key === 'Backspace') event.preventDefault()
      else if (onKeyDown) onKeyDown(event)
      else event.continuePropagation()
    },
  }
  return (
    <AllOff value={undefined}>
      {formatted ? <PageField {...input} focusRef={focusRef} onPaste={onPagePaste} /> : <Field {...input} {...(onPaste && { onPaste })} />}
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
  const onCreateMany: NewIssueProps['onCreateMany'] = props.onCreateMany
    ? (draft, list) => {
        now.current.hasSent = true
        props.onCreateMany?.(draft, list)
      }
    : undefined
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
  const isList = props.listState !== undefined || (props.draft.list !== undefined && props.draft.description !== '' && props.draft.title.trim() === '')
  return (
    <Dialog
      label={isList ? 'New issues' : 'New issue'}
      width={720}
      isOpen={isOpen}
      onClose={onClose}
      // A press that goes beside it by mistake shouldn't end the writing.
      stays
      close="Close and keep draft"
    >
      <Writing {...props} onClose={onClose} onChange={onChange} onCreate={onCreate} onCreateMany={onCreateMany} closedHere={closedHere} />
    </Dialog>
  )
}

interface LoadedList {
  draftId: string
  team: string
  text: string
  lines: readonly ListPreview[]
  titles: Readonly<Record<string, string>>
  /** Announced once to VoiceOver when this list appears; never changed on tick toggles. */
  announced: string
}

function Writing({
  isOpen, draft: given, githubParents, onChange, basics, templates, onTemplate, beginWithTemplate, previewingTemplate, onBlank, kept, drafts, onOpenDraft, onThrowAway, onPutBack, onForget, allDraftsHref, addTeamHref, otherDrafts, alike, onOpenIssue, filed,
  another, onAnother, onCreate, onReadList, onConvertToList, onWriteOne, onCreateMany, added, listState, creating, refused, unsure, onAttach, coming, more, own, off, closedHere, onClose,
}: NewIssueProps & { closedHere: () => boolean }) {
  // A draft can outlive its cycle. Let the owner choose where to file it.
  const team = basics.teams.find((one) => one.prefix === given.team)
  const cycles = team?.cycles ? cycleChoices(team) : []
  const expired = given.cycle && !cycles.some(({ id }) => id === given.cycle)
  const fileOff = off ?? (expired ? 'This cycle is no longer available. Choose another cycle or No cycle.' : undefined)
  const draft = { ...given, labels: pickedLabels(basics.labels, given.labels, [], given.team) }
  const needsTeam = basics.teams.length === 0 && addTeamHref !== undefined
  const [asksTeam, setAsksTeam] = useState(false)
  const box = useGoesAway<HTMLDivElement>(undefined, closedHere)
  const title = useRef<HTMLTextAreaElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const editor = useRef<FocusEditor>(null)
  const focusDescription = () => {
    if (editor.current) editor.current()
    else goTo(text.current)
  }
  const attach = useRef<HTMLSpanElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const putAway = useRef<HTMLButtonElement>(null)
  const listBox = useRef<HTMLDivElement>(null)
  const [choosing, setChoosing] = useState(beginWithTemplate === true)
  if (choosing && templates?.length === 0) setChoosing(false)
  const [isPreview, setIsPreview] = useState(false)
  const [loaded, setLoaded] = useState<LoadedList | null>(null)
  const [readError, setReadError] = useState<{ key: string; says: string } | null>(null)
  const [readTry, setReadTry] = useState(0)
  /** The field into which a paste is about to go, until its next `input` event. */
  const comes = useRef<Landed['from']>(undefined)
  /** What a paste of several lines has put into an empty draft, for as long as nothing else was
      changed. */
  const [landed, setLanded] = useState<Landed | null>(null)
  // Static gallery state overrides live list state while allowing ticks to toggle interactively.
  const [staticTicks, setStaticTicks] = useState<{ of: ListViewState | undefined; ticks: readonly boolean[] }>({
    of: listState,
    ticks: listState?.ticks ?? (listState?.lines ? initialTicks(listState.lines) : []),
  })
  if (staticTicks.of !== listState) {
    setStaticTicks({ of: listState, ticks: listState?.ticks ?? (listState?.lines ? initialTicks(listState.lines) : []) })
  }
  const isCreating = creating !== undefined
  // What is on its way to the server stays as it was sent. The fields keep the focus, and
  // say why they take nothing.
  const rests = creating === draft.id ? FILING : undefined
  const set = (change: Partial<IssueDraft>) => {
    if (rests !== undefined) return
    setLanded(null)
    onChange({ ...draft, ...change }, draft)
  }
  const throwAway = useThrownDrafts({ onThrowAway, onPutBack, onForget })
  const hasTitle = draft.title.trim() !== ''
  const isOnlyHere = kept.state === 'only_here' || kept.state === 'refused'
  const toTitle = () => title.current
  // If another window wrote a title into this draft, drop out of list mode so neither text is hidden.
  const isList = listState !== undefined || (draft.list !== undefined && draft.description !== '' && !hasTitle)
  const listKey = `${draft.id}\0${draft.team}\0${draft.description}`
  const hasLoaded = loaded !== null && loaded.draftId === draft.id && loaded.team === draft.team && loaded.text === draft.description
  const lines: readonly ListPreview[] = listState ? (listState.lines ?? NO_LINES) : (hasLoaded ? loaded.lines : NO_LINES)
  const dupTitles: Readonly<Record<string, string>> = listState ? (listState.titles ?? NO_TITLES) : (hasLoaded ? loaded.titles : NO_TITLES)
  const ticks: readonly boolean[] = listState ? staticTicks.ticks : hasLoaded ? resolveTicks(loaded.lines, draft.listTicks) : NO_TICKS
  const canReadList = onReadList !== undefined && !draft.github
  const readProblem = listState ? listState.problem : (readError?.key === listKey ? readError.says : undefined)
  const isReading = listState ? listState.loading === true : (isList && !hasLoaded && readProblem === undefined && canReadList && !needsTeam)
  const announced = listState
    ? (lines.length > 0 ? `${String(lines.length)} lines in the list` : '')
    : (hasLoaded ? loaded.announced : '')

  // Another window can write in the same draft, or this one is closed or shows another. Then what
  // was pasted stays ordinary text.
  const isAsLanded =
    isOpen &&
    landed !== null &&
    draft.list === undefined &&
    draft.id === landed.id &&
    draft.team === landed.team &&
    draft.title === landed.title &&
    draft.description === landed.description
  if (landed !== null && !isAsLanded) setLanded(null)
  const pasted = isAsLanded ? landed : null

  const askList = useEffectEvent((team: string, body: string) => onReadList?.(team, body))
  const finishPaste = useEffectEvent((paste: Landed, found: readonly ListPreview[], titles: Readonly<Record<string, string>>) => {
    setLanded(null)
    setReadError(null)
    // Before it is a list, or that would be read once more.
    setLoaded({
      draftId: paste.id,
      team: paste.team,
      text: paste.text,
      lines: found,
      titles,
      announced: `${String(found.length)} lines in the list`,
    })
    if (onConvertToList) onConvertToList(paste).catch(() => {
      // The store says what isn't saved.
    })
    else onChange({ ...draft, title: '', description: paste.text, list: paste.from, listTicks: undefined }, draft)
  })
  const toOne = () => {
    if (onWriteOne) onWriteOne()
    else if (draft.list === 'title') set({ title: oneLine(draft.description), description: '', list: undefined, listTicks: undefined })
    else set({ list: undefined, listTicks: undefined })
  }
  const dropListMode = useEffectEvent((targetId: string) => {
    if (draft.id === targetId && draft.list !== undefined) toOne()
  })

  // Asks whether what was pasted is a list. Whatever is changed meanwhile ends that.
  useEffect(() => {
    if (!pasted || !canReadList) return
    let active = true
    const answer = askList(pasted.team, pasted.text)
    if (!answer) return
    answer.then(
      ({ lines: found, titles = {} }) => {
        if (!active) return
        if (found.length < 2) setLanded(null)
        else finishPaste(pasted, found, titles)
      },
      () => {
        // Nonlinear doesn't answer: the words stay where they were pasted.
        if (active) setLanded(null)
      },
    )
    return () => {
      active = false
    }
  }, [pasted, canReadList])

  // Reopening a saved list draft (or switching team while in list mode) asks ReadList again.
  const { id: openDraftId, team: openTeam, description: openDescription } = draft
  useEffect(() => {
    // Without a team the list waits. It is read once there is one.
    if (!isOpen || listState !== undefined || !isList || hasLoaded || !canReadList || needsTeam) return
    let active = true
    const answer = askList(openTeam, openDescription)
    if (!answer) return
    answer.then(
      ({ lines: found, titles = {} }) => {
        if (!active) return
        if (found.length < 2) {
          // No longer parses as a list: drop back to ordinary text without losing a letter.
          dropListMode(openDraftId)
          return
        }
        setReadError(null)
        setLoaded((prev) => ({
          draftId: openDraftId,
          team: openTeam,
          text: openDescription,
          lines: found,
          titles,
          announced: prev !== null && prev.draftId === openDraftId && prev.text === openDescription
            ? prev.announced
            : `${String(found.length)} lines in the list`,
        }))
      },
      (why: unknown) => {
        if (!active) return
        setReadError({ key: listKey, says: why instanceof Error ? why.message : String(why) })
      },
    )
    return () => {
      active = false
    }
  }, [isOpen, listState, isList, hasLoaded, listKey, openDraftId, openTeam, openDescription, readTry, canReadList, needsTeam])

  // All of it is there, so nothing is left to do with the draft but this. If some of it is gone, the
  // owner has to read which first.
  const saysAdded = added?.made.every(({ now }) => now === 'there') === true ? added.times : 0
  useEffect(() => {
    if (saysAdded > 0) putAway.current?.focus()
  }, [saysAdded])

  // After the preview, or "Write one instead", focus goes back to the right field.
  const goesTo = useRef<'title' | 'description' | null>(null)
  useEffect(() => {
    if (!isPreview && !isList && goesTo.current !== null) {
      if (goesTo.current === 'title') goTo(title.current)
      else focusDescription()
      goesTo.current = null
    }
  }, [isPreview, isList])
  const files = useNextLine()

  // Every draft begins with its title: when this opens, the next one after "Create another",
  // and one from the list. At once, and not when the server has answered: whoever writes on is
  // in the middle of a sentence then.
  const draftId = draft.id
  useLayoutEffect(() => {
    if (!isList) goTo(title.current)
  }, [draftId, isList])

  // When a list first appears, move focus into it so arrow keys and Space work right away.
  const focusedList = useRef<string | null>(null)
  useEffect(() => {
    if (!isList || lines.length === 0) {
      focusedList.current = null
      return
    }
    const token = `${draft.id}\0${draft.description}`
    if (focusedList.current === token) return
    focusedList.current = token
    const frame = requestAnimationFrame(() => {
      const target = listBox.current?.querySelector<HTMLElement>('[role="row"][tabindex="0"], [role="row"], [role="grid"]')
      target?.focus()
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [isList, lines.length, draft.id, draft.description])

  /** The text of a paste is in the field with its next `input` event, in the way in which the
      browser took it over. That comes before anything else can happen, so the note is dropped
      right after: something else took the paste then. A microtask would be too soon. */
  const pasteComes = (from: Landed['from']) => {
    if (draft.title !== '' || draft.description !== '') return
    comes.current = from
    setTimeout(() => {
      comes.current = undefined
    })
  }
  const write = (from: Landed['from'], text: string) => {
    const change = { [from]: from === 'title' ? oneLine(text) : text }
    set(change)
    if (comes.current === from && canReadList && rests === undefined && hasLineBreak(text)) {
      const { id, team, title, description } = { ...draft, ...change }
      const paste = { id, team, from, text, title, description }
      if (!needsTeam) setLanded(paste)
      // Nobody can read a list for no team. The title has room for one line only, so the lines wait
      // as a list until there is a team.
      else if (from === 'title') onConvertToList?.(paste).catch(() => {
        // The store says what isn't saved.
      })
    }
    comes.current = undefined
  }

  const updateTicks = (next: readonly boolean[]) => {
    if (listState) {
      setStaticTicks({ of: listState, ticks: next })
      return
    }
    set({ listTicks: ticksToSaved(lines, next) })
  }

  // By its words, and not by where it stands: another window can change the list meanwhile.
  const keys = useMemo(() => lineKeys(lines), [lines])
  const shownLines = useMemo(() => [{ id: 'new issues', keys }], [keys])
  useLines({ around: listBox, shown: shownLines, isOwn: () => false })

  const selectedKeys = useMemo(
    () => new Set(keys.filter((_, i) => ticks[i])),
    [keys, ticks],
  )
  const tickedCount = selectedKeys.size
  const addLabel = tickedCount === 0 ? 'Add issues' : `Add ${countedIssues(tickedCount)}`
  const addOff = fileOff
    ?? (isReading ? 'Reading the list…' : undefined)
    ?? (readProblem !== undefined ? 'The list couldn’t be read' : undefined)
    ?? (tickedCount === 0 ? 'Select at least one line to add' : undefined)

  const onListSelection = (next: Selection) => {
    if (rests !== undefined || lines.length === 0) return
    if (next === 'all') {
      updateTicks(lines.map(() => true))
      return
    }
    const added = [...next].map(String).filter((key) => !selectedKeys.has(key))
    const removed = [...selectedKeys].filter((key) => !next.has(key))
    if (added.length === 1 && removed.length === 0) {
      updateTicks(toggleTick(lines, ticks, keys.indexOf(added[0] ?? ''), true))
    } else if (removed.length === 1 && added.length === 0) {
      updateTicks(toggleTick(lines, ticks, keys.indexOf(removed[0] ?? ''), false))
    } else {
      let result = keys.map((key) => next.has(key))
      for (let i = 0; i < lines.length; i += 1) {
        if (result[i] === true) result = toggleTick(lines, result, i, true)
      }
      updateTicks(result)
    }
  }

  const writeOneInstead = () => {
    if (rests !== undefined) return
    goesTo.current = draft.list === 'title' ? 'title' : 'description'
    setReadError(null)
    toOne()
  }

  const createMany = (anew = false) => {
    if (isCreating) return
    if (addOff !== undefined || lines.length === 0 || tickedCount === 0) {
      addButton.current?.focus()
      return
    }
    const { issues, under } = toCreateMany(lines, ticks, draft, basics.labels, basics.projects)
    if (issues.length === 0) return
    onCreateMany?.(draft, { issues, under, anyway: anew || hasShownDuplicates(lines, ticks), anew })
  }

  const create = () => {
    if (needsTeam) {
      setAsksTeam(true)
      return
    }
    if (fileOff !== undefined || isCreating) return
    if (hasTitle) onCreate(draft)
    else goTo(title.current)
  }
  /** Before a button in here takes the Enter for itself. What opens over it, such as a list to
      pick from, is only in here for React. */
  const onKey = (event: KeyboardEvent) => {
    if (!event.currentTarget.contains(event.target as Node) || !isKeyFor('send', event.nativeEvent)) return
    event.preventDefault()
    event.stopPropagation()
    if (isList) createMany()
    else create()
  }

  const listItems = useMemo(
    () => lines.map((preview, index) => ({ id: keys[index] ?? '', index, preview, depth: depthOf(lines, index) })),
    [keys, lines],
  )

  return (
    <div ref={box} className="new-issue" onKeyDownCapture={onKey}>
      <header className="new-issue-head">
        <Heading slot="title">
          {isList
            ? (draft.parent === null ? (needsTeam ? 'New issues' : 'New issues in') : <><Words>{`Sub-issues of ${draft.parent}`}</Words> in</>)
            : (draft.parent === null ? (needsTeam ? 'New issue' : 'New issue in') : <><Words>{`Sub-issue of ${draft.parent}`}</Words> in</>)}
        </Heading>
        {needsTeam ? <Button look="text" href={addTeamHref}>Add a team first</Button> : <Picker
          label="Team"
          look="beside"
          caret
          none="Pick a team"
          choices={basics.teams.map(({ prefix, name }) => ({ id: prefix, name, right: prefix }))}
          value={draft.team || null}
          off={rests}
          onChange={(team) => {
            if (rests === undefined) onChange(intoTeam(draft, team, basics), draft)
          }}
        />}
        {!isList && !draft.github && templates && templates.length > 0 && onTemplate && (
          <Picker label="Use a template" none="Use a template" caret off={rests}
            search="Find a template"
            isOpen={choosing} onOpenChange={setChoosing}
            choices={[
              ...(previewingTemplate && onBlank ? [{ id: 0, name: 'Start blank' }] : []),
              ...templates.map(({ id, name, team }) => ({ id, name, right: team ?? 'All teams' })),
            ]}
            value={templates.find((one) => one.id === draft.template)?.id ?? null}
            onChange={(id) => {
              if (id === 0 && previewingTemplate) {
                onBlank?.()
                return
              }
              const one = templates.find((one) => one.id === id)
              if (one) onTemplate(one)
            }} />
        )}
        <span className="new-issue-kept">
          <span role="status">
            {rests !== undefined ? (
              'Creating the issue. You can continue writing when Nonlinear responds.'
            ) : (
              isOnlyHere && (
                <>
                  <Icon name="away" size={15} />
                  {kept.state === 'refused' ? <Words>{`Kept only in this window. ${kept.says}`}</Words> : 'Only in this window until Nonlinear responds'}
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
              alone={previewingTemplate ? 'Template preview' : kept.state === 'saved' && !isEmpty(draft) ? 'Draft saved' : ''}
              allHref={allDraftsHref}
              otherCount={otherDrafts}
            />
          )}
        </span>
      </header>

      <AllOff value={rests}>
      {isList ? (
        <div className="new-issue-body new-issue-body-list">
          <span className="unseen" role="status">{announced}</span>
          {needsTeam ? (
            <p role="status" className="new-issue-list-state">These issues need a team. Choose “Add a team first” above.</p>
          ) : isReading ? (
            <p role="status" className="new-issue-list-state">Reading the list…</p>
          ) : readProblem !== undefined ? (
            <div className="new-issue-list-error">
              <Refused what="The list couldn’t be read.">{readProblem}</Refused>
              {onReadList !== undefined && (
                <Button look="quiet" size="small" onPress={() => { setReadError(null); setReadTry((n) => n + 1) }}>
                  Try again
                </Button>
              )}
            </div>
          ) : (
            <div ref={listBox} className="new-issue-list-box" style={{ '--rows': lines.length } as CSSProperties}>
              <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 44 }} shouldObserveItemSize>
                <GridList
                  aria-label="New issues"
                  className="new-issue-list"
                  selectionMode="multiple"
                  selectionBehavior="toggle"
                  // Esc closes the window. It doesn't take the ticks away.
                  escapeKeyBehavior="none"
                  selectedKeys={selectedKeys}
                  onSelectionChange={onListSelection}
                  items={listItems}
                  dependencies={[ticks, dupTitles, rests]}
                >
                  {({ id, preview: { line, duplicates }, depth }) => {
                    const parentTitle = line.under === null ? undefined : lines[line.under]?.line.title
                    const dupWords = duplicates.map((dupId) => (dupTitles[dupId] ? `${dupId}: ${dupTitles[dupId]}` : dupId))
                    const textValue = [
                      line.title,
                      parentTitle !== undefined ? `Part of ${parentTitle}` : undefined,
                      line.ticked ? 'Done already' : undefined,
                      line.text || undefined,
                      dupWords.length > 0 ? `Looks like ${dupWords.join(', ')}` : undefined,
                    ].filter(Boolean).join(', ')
                    return (
                      <GridListItem id={id} textValue={textValue} className="new-issue-list-row" data-depth={depth}>
                        {({ isSelected }) => (
                          <div className="new-issue-list-inside" style={{ paddingInlineStart: `${String(8 + Math.min(depth, 4) * 24)}px` }}>
                            <span className="new-issue-list-tick">
                              <TickBox on={isSelected} />
                            </span>
                            <div className="new-issue-list-words">
                              <div className="new-issue-list-head">
                                <span className="new-issue-list-title"><Words>{line.title}</Words></span>
                                {line.ticked && <span className="new-issue-list-done">Done already</span>}
                              </div>
                              {line.text !== '' && (
                                <p className="new-issue-list-text"><Words>{line.text}</Words></p>
                              )}
                              {duplicates.length > 0 && (
                                <p className="new-issue-list-dup">
                                  Looks like{' '}
                                  {duplicates.map((dupId, idx) => {
                                    const dupTitle = dupTitles[dupId]
                                    const label = dupTitle ? `${dupId}: ${dupTitle}` : dupId
                                    return (
                                      <span key={dupId}>
                                        {idx > 0 && ', '}
                                        {onOpenIssue ? (
                                          <Button
                                            look="text"
                                            size="small"
                                            onPress={() => {
                                              onOpenIssue(dupId)
                                            }}
                                          >
                                            <Words>{label}</Words>
                                          </Button>
                                        ) : (
                                          <Words>{label}</Words>
                                        )}
                                      </span>
                                    )
                                  })}
                                </p>
                              )}
                            </div>
                          </div>
                        )}
                      </GridListItem>
                    )
                  }}
                </GridList>
              </Virtualizer>
            </div>
          )}
          <div className="new-issue-list-below">
            {draft.doneMeans.length > 0 && (
              <div className="new-issue-list-extra">
                <DoneMeans
                  rests={rests !== undefined}
                  lines={draft.doneMeans}
                  canClear
                  onChange={(doneMeans) => {
                    if (doneMeans.length === 0) listBox.current?.querySelector<HTMLElement>('[role="row"][tabindex="0"], [role="row"]')?.focus()
                    set({ doneMeans })
                  }}
                />
                <p className="new-issue-list-shared">Added to every selected issue.</p>
              </div>
            )}
            {draft.files.length > 0 && (
              <div className="new-issue-list-extra">
                <ul ref={files} className="new-issue-files" aria-label="Files">
                  {draft.files.map(({ sha, name }) => (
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
                          if (draft.files.length === 1) listBox.current?.querySelector<HTMLElement>('[role="row"][tabindex="0"], [role="row"]')?.focus()
                          set({ files: draft.files.filter((one) => one.sha !== sha || one.name !== name) })
                        }}
                      />
                    </li>
                  ))}
                </ul>
                <p className="new-issue-list-shared">Attached to every selected issue.</p>
              </div>
            )}
            {coming}
            <Picks draft={draft} set={set} basics={basics} more={more} cycles={cycles} />
          </div>
          {/* Beside what scrolls: nobody has to look for it. */}
          <div className="new-issue-list-said">
            {added && (
              <div className="new-issue-list-added">
                <p key={added.times} role="alert">
                  <strong>This list was already added.</strong> <Words>{addedWords(added.made)}</Words>
                </p>
                <div>
                  <Button
                    ref={putAway}
                    size="small"
                    onPress={() => {
                      throwAway({ id: draft.id, name: 'A list of new issues' })
                      onClose()
                    }}
                  >
                    Put the draft away
                  </Button>
                  <Button size="small" off={rests ?? addOff} onPress={() => { createMany(true) }}>
                    Create issues from selected lines
                  </Button>
                </div>
              </div>
            )}
            {refused !== undefined && <Refused what="They weren’t added.">{refused}</Refused>}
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
        </div>
      ) : (
      <div className="new-issue-body">
        <div role="status">
          {filed && (
            <p className="new-issue-filed">
              <StatusMark kind="done" silent />
              <span>
                <strong>{filed.id} is filed{filed.hasOwner ? '.' : ','}</strong>
                {!filed.hasOwner && ' and has no owner yet.'}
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
            placeholder="Issue title"
            inputRef={title}
            value={draft.title}
            onChange={(now) => {
              write('title', now)
            }}
            onPaste={() => {
              pasteComes('title')
            }}
            onKeyDown={(event) => {
              // Any other key goes on, such as Esc to the dialog. By itself it would end here.
              if (event.key !== 'Enter') {
                event.continuePropagation()
                return
              }
              event.preventDefault()
              // While the text is only shown, there is nothing to go on writing in.
              goesTo.current = isPreview ? 'description' : null
              if (isPreview) setIsPreview(false)
              else focusDescription()
            }}
          />
        </div>
        {draft.github && <div className="new-github">
          <FromOutside />
          {draft.github.url ? <TextLink href={draft.github.url}>{draft.github.label}</TextLink> : draft.github.label}
          <Choices label="Sub-issue of" look="lines" off={rests}
            choices={[{ id: 'none', name: 'No parent issue' }, ...draft.github.parents.map((id) => {
              const row = githubParents?.find((one) => one.id === id)
              return row ? { id, name: id + '  ' + row.title, icon: <StatusMark kind={row.status_kind} /> } : { id, name: id }
            })]}
            value={draft.parent ?? 'none'} onChange={(id) => {
              const parent = id === 'none' ? null : id
              const team = parent && basics.teams.find(({ prefix }) => parent.startsWith(prefix + '-'))
              onChange({ ...(team ? intoTeam(draft, team.prefix, basics) : draft), parent }, draft)
            }} />
        </div>}
        <Alike issues={alike.slice(0, 3)} crew={basics.crew} onOpen={onOpenIssue} returnTo={toTitle} />
        <div className="new-issue-text">
          {isPreview ? (
            <Markdown text={draft.description || 'Nothing is written here yet.'} outside={!!draft.github} />
          ) : (
            <Writes
              key={draft.id}
              formatted
              rests={rests !== undefined}
              label="Description"
              hideLabel
              look="bare"
              lines={2}
              placeholder="Add a description"
              inputRef={text}
              focusRef={editor}
              value={draft.description}
              onChange={(now) => {
                write('description', now)
              }}
              onPagePaste={() => {
                pasteComes('description')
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
        {own}
        {coming}
        <Picks draft={draft} set={set} basics={basics} more={more} cycles={cycles} />
        {refused !== undefined && <Refused what="It wasn’t filed.">{refused}</Refused>}
        {asksTeam && needsTeam && <Refused what="Nothing was created.">This issue needs a team. Choose “Add a team first” above.</Refused>}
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
      )}
      </AllOff>

      {isList ? (
        <footer className="new-issue-foot new-issue-list-foot">
          <span className="new-issue-list-note">Nothing is added until you press the button.</span>
          <Button look="quiet" isDisabled={isCreating} off={whileAway(off)} onPress={writeOneInstead}>
            Write one instead
          </Button>
          <Button
            ref={addButton}
            look="primary"
            keys="⌘ Enter"
            isPending={isCreating}
            off={addOff}
            onPress={() => { createMany() }}
          >
            {addLabel}
          </Button>
        </footer>
      ) : (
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
        <Button look="primary" keys="⌘ Enter" isDisabled={!hasTitle} isPending={isCreating} off={fileOff} onPress={create}>
          Create issue
        </Button>
      </footer>
      )}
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
            This issue may already exist
          </p>
          {issues.map((issue) => (
            // Another issue in its place is another button. So a press opens the one on
            // which it began, or none.
            <Same key={issue.id} issue={issue} crew={crew} onOpen={onOpen} returnTo={returnTo} />
          ))}
          <p className="new-issue-alike-foot">If yours is different, continue.</p>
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
  parts?: boolean
  count?: number
  rests: boolean
  lines: IssueDraft['doneMeans']
  /** Lets Backspace clear the last empty line (used when Done means is shown under a pasted list). */
  canClear?: boolean
  onChange: (lines: IssueDraft['doneMeans']) => void
}

export function DoneMeans({ rests, lines, canClear = false, onChange, parts = false, count }: DoneMeansProps) {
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
    if (lines[at]?.text !== '' || (!canClear && lines.length === 1)) return false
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
      <h3>{parts ? 'Sub-issues' : 'Done means'}{count !== undefined && <span className="plan-quiet"> {count}</span>}</h3>
      <ul ref={list}>
        {lines.map(({ id, text }, at) => (
          <li key={id} data-line={id}>
            <StatusMark kind="todo" size={16} silent />
            <Writes
              rests={rests}
              label={`${parts ? 'Sub-issue' : 'Requirement'} ${String(at + 1)}`}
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
        {parts ? 'Add sub-issue' : lines.length === 0 ? 'List the requirements for completing this issue' : 'Add requirement'}
      </MayBeOff>
    </section>
  )
}

interface PicksProps extends Pick<NewIssueProps, 'draft' | 'basics' | 'more'> {
  cycles: ReturnType<typeof cycleChoices>
  set: (change: Partial<IssueDraft>) => void
}

/** What else is known about it already. All of it can stay empty. */
function Picks({ draft, set, basics, more, cycles }: PicksProps) {
  const { team, startsOn, dueOn } = draft
  const scale = scaleOf(basics, team)
  const moreButton = useRef<HTMLButtonElement>(null)
  const [addingArea, setAddingArea] = useState(false)
  const newArea = useState('')
  const statuses = basics.teams.find(({ prefix }) => prefix === team)?.statuses.filter(({ hidden }) => !hidden) ?? []
  const milestones = basics.projects.find(({ id }) => id === draft.project)?.milestones ?? []
  // What the server takes by itself.
  const status = draft.status ?? statuses.find(({ kind }) => kind === 'todo')?.id ?? null
  return (
    <div className="new-issue-picks">
      {(cycles.length > 0 || !!draft.cycle) && <Picker label="Cycle" none={draft.cycle ? 'Cycle unavailable' : 'Cycle'} icon="cycle"
        choices={[{ id: 0, name: 'No cycle' }, ...cycles]} value={cycles.find(({ id }) => id === draft.cycle)?.id ?? null}
        onChange={(id) => { set({ cycle: id || null }) }} />}
      {scale && (
        <Popup label="Estimate" side="bottom start" width={300} button={
          <Button size="snug" icon="number" look={draft.estimate === undefined ? 'quiet' : 'secondary'}>
            {draft.estimate === undefined ? 'Estimate' : <><span className="unseen">Estimate: </span>{sizeName(draft.estimate, scale)}</>}
          </Button>
        }>
          {(close) => (
            <SizeChoices value={draft.estimate ?? null} estimates={scale} onPick={(size) => {
              set({ estimate: size ?? undefined })
              close()
            }} />
          )}
        </Popup>
      )}
      <Picker
        label="Project"
        search="Find a project"
        none="Project"
        icon="folder"
        choices={[{ id: NO_PROJECT, name: 'No project' }, ...projectChoices(basics.projects, team)]}
        value={draft.project}
        onChange={(project) => {
          set({ project: project === NO_PROJECT ? null : project, milestone: undefined })
        }}
      />
      {milestones.length > 0 && (
        <Picker
          label="Milestone"
          none="Milestone"
          icon="goal"
          choices={[{ id: NO_PROJECT, name: 'No milestone' }, ...milestones]}
          value={milestones.some(({ id }) => id === draft.milestone) ? (draft.milestone ?? null) : null}
          onChange={(milestone) => {
            set({ milestone: milestone === NO_PROJECT ? undefined : milestone })
          }}
        />
      )}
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
        choices={priorityChoices()}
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
        choices={labelChoices(basics.labels, team)}
        value={draft.labels}
        onChange={(labels) => {
          set({ labels: pickedLabels(basics.labels, labels, draft.labels, team) })
        }}
      />
      <Picker
        label="Owner"
        none="Owner"
        icon="person"
        several
        choices={ownerChoices(basics.crew, team)}
        value={draft.owners}
        onChange={(owners) => {
          set({ owners })
        }}
      />
      <DayPick
        label="Starts on"
        side="bottom start"
        value={startsOn}
        onChange={(day) => { set({ startsOn: day }) }}
        button={
          <Button size="snug" icon="calendar" look={startsOn === null ? 'quiet' : 'secondary'}>
            Starts{startsOn !== null && <> <Day on={startsOn} form="plain" /></>}
          </Button>
        }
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
      {draft.kind != null && (
        <Button size="snug" icon="shape" look="secondary" onPress={() => { set({ kind: null }); moreButton.current?.focus() }} label={`Clear type ${typeName(draft.kind)}`}>
          {typeName(draft.kind)}
        </Button>
      )}
      {draft.area != null && (
        <Button size="snug" icon="folder" look="secondary" onPress={() => { set({ area: null }); moreButton.current?.focus() }} label={`Clear area ${draft.area}`}>
          <Words>{draft.area}</Words>
        </Button>
      )}
      {more && (
        <Menu label="More about it" side="bottom start" button={<Button ref={moreButton} size="snug" icon="more" look="quiet">More</Button>}>
          {typeof more === 'function' ? more(() => { setAddingArea(true) }) : more}
        </Menu>
      )}
      {addingArea && <AreaAsk anchor={moreButton} returnTo={() => moreButton.current} kept={newArea}
        onChoose={(area) => { set({ area }) }} onClose={() => { setAddingArea(false) }} />}
    </div>
  )
}
