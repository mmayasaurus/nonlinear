import { useAskOpinions } from '../opinions/asking.ts'
import { usePaneActive } from '../../parts/panes/active.ts'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { WRITING } from '../shortcuts/use-shortcuts.ts'
import { isKeyFor } from '../../keys.ts'
import { isComposing } from '../../parts/composing.ts'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Properties } from './properties.tsx'
import { useClock } from '../../parts/ago.tsx'
import { StillWrites } from '../../parts/off.tsx'
import { AWAY, ONLY_HERE, offToWrite } from '../../parts/away.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { stillThere } from '../../parts/changed.ts'
import { ChangedPassages } from '../../parts/changed-passages.tsx'
import { dayAt } from '../../parts/days.ts'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { few } from '../../parts/listed.ts'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { PageHref, Slot } from '../../parts/markdown.tsx'
import { Menu, MenuItem, MenuRule, MenuSection, SubMenu } from '../../parts/menu.tsx'
import { ChangedText } from '../../parts/page/changed-text.tsx'
import { BlocksAround } from '../../parts/page/blocks.ts'
import { FilesAround } from '../../parts/page/files.tsx'
import { useKeepsFocus } from '../../parts/page/keeps-focus.ts'
import { canWriteHere, PageText, type Writes } from '../../parts/page/page-text.tsx'
import { PlainText } from '../../parts/page/plain-text.tsx'
import { Ask } from '../../parts/popup.tsx'
import { Scroller } from '../../parts/scroller.tsx'
import { YouWereWriting } from '../../parts/you-were-writing.tsx'
import { Destinations } from '../../parts/actions/actions.tsx'
import { pageHref } from '../find/leads.ts'
import { useAfterMenu } from '../issue/in-place.tsx'
import type { Writing } from '../panes/store.ts'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import { counted } from '../said/said.ts'
import { About, useAboutFocus } from './about-page.tsx'
import { Both } from './both.tsx'
import { ChangeStrip } from './change-strip.tsx'
import { SuggestFoot, Unsent } from './suggesting.tsx'
import { isSuggestedWhy, isSuggestion } from '../../store/pages.ts'
import { Segments } from '../../parts/segments.tsx'
import { useInFront } from './in-front.ts'
import { useEditing } from './editing.ts'
import { PageFoot } from './page-foot.tsx'
import { Edited } from './edited.tsx'
import { Check } from './check.tsx'
import { markResult, passageOf } from '../find/passage.ts'
import { LeftOutStrip, leftOutSlots } from './left-out.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Access, OpenPage, Passage, PageBeside, PageChanges, PageLine, PageView, PageFor } from './made-of.ts'
import { NameInPlace } from './name-in-place.tsx'
import { OnlyMe } from './only-me.tsx'
import { patterns } from './patterns.ts'
import { accessInWords, accessOf, Share } from './share.tsx'
import { piecesInWords, placesInWords, stateOf, unseen, whoIs, whosePage, type State } from './words.ts'

/** What a note in a folder has that a page hasn't: it is a file. */
export interface AsNote {
  /** Whether what was written is in the file. */
  state: State
  readOnly: boolean
  /** What is written above the text of the file, one thing in a line, such as its tags. */
  properties: readonly { name: string; value: string }[]
  /** How many lines of the file those take, with the lines around them. */
  above: number
}

export interface ArticleProps extends Omit<OpenPage, 'page'>, PageChanges {
  page: PageView
  /** The name of the project that it is in. */
  project?: string | undefined
  /** How many pages lie in it. They go along with it. */
  inside: number
  /** It was made here a moment ago. */
  isNew: boolean
  /** It has been shown. Whoever comes back to a page that was made here finds it like any other. */
  onSeen?: () => void
  isAboutOpen: boolean
  onAbout: (isOpen: boolean) => void
  onVersions: () => void
  /** For whoever shows something else in its place once the page is gone: what the `useThrowAway`
      there gave. The Undo stays then. */
  drop?: (name: string) => void
  /** Shows the list again, where there is no room for it beside the page. */
  onList?: () => void
  onInside?: () => void
  onPrivateInside?: (() => void) | undefined
  /** The pages that it can be put inside, from top to bottom, and which of them lie in it. */
  places?: { list: readonly PageLine[]; inside: readonly number[]; onPut: (parent: number | null) => Promise<void> } | undefined
  /** Where a page of this name is, for `[[How claims work]]`. */
  pages?: PageHref | undefined
  crew: readonly string[]
  ownerName: string
  faceOf: (name: string) => string | null
  /** Where the focus goes if the page goes while somebody is in it. */
  returnTo: ReturnTo
  note?: AsNote | undefined
  off?: string | undefined
  /** Why nothing can be written, if only that can't be done: the note lies in a folder that is only
      looked at. */
  textOff?: string | undefined
}

/** One page: its name, whose it is, how far it can be trusted, and then only the text. Give it the
    `key` of its page: nothing is carried over to another one. */
export function Article(props: ArticleProps) {
  const { onLeaveOut, page, name, suggesting, isSaving: isPageSaving, about, problem: notLoaded, writing, isNew, onSeen, isAboutOpen, onAbout, onVersions, drop, onList, pages, crew, ownerName, faceOf, returnTo, note, off, textOff = off } = props
  const isSuggesting = suggesting?.isOn === true
  // In "Suggesting" the same editor writes another draft. The page's own one stays as it was.
  const text = isSuggesting ? suggesting.text : props.text
  const isSaving = isPageSaving && !isSuggesting
  const { id, owner, checked, here, beside, left_out: leftOut, needs_work: needsWork } = page
  const what = note ? 'note' : 'page'
  // Only what is still there: the owner can have written in one of the places since.
  const changed = useMemo(() => {
    const places = page.changed ? stillThere(page.text, page.changed.places) : []
    return page.changed && places.length > 0 ? { ...page.changed, places } : null
  }, [page.changed, page.text])
  const state = useClock((now) => JSON.stringify(stateOf(checked, dayAt(now))))
  const { says, icon, color } = note?.state ?? (page.private ? unseen : (JSON.parse(state) as State))
  /** As text, and behind how many letters somebody goes on writing. */
  const [isAsText, showText] = useState(() => !!text.enter && offToWrite(textOff) === undefined && !canWriteHere(page.text))
  const [startsAt, focusAt] = useState<number>()
  const setAsText = (at: number | null) => {
    showText(at !== null)
    focusAt(at ?? undefined)
  }
  /** Somebody said that the marks are in the way. That holds for what comes later, too. */
  const [isHidden, setHidden] = useState(false)
  /** Whether suggestions show in the text. Until somebody chooses they do, but never
      while somebody writes or comes from the search, which marks what it found in the text itself. */
  const [reviews, setReviews] = useState<boolean>()
  /** "Not now", until somebody comes back to the page. */
  const [isLater, setLater] = useState(false)
  const [isSharing, setSharing] = useState(false)
  const [passage, setPassage] = useState<Passage | null>(null)
  const Panel = props.notes?.panel
  const box = useGoesAway<HTMLElement>(returnTo)
  const nameWords = useRef<HTMLButtonElement>(null)
  const toName = () => nameWords.current
  const seen = useEffectEvent(() => onSeen?.())
  useEffect(() => {
    seen()
  }, [])
  const around = useKeepsFocus(toName)
  const { open: aboutOpens, close: aboutCloses } = useAboutFocus(isAboutOpen)
  /** Where somebody is writing now. */
  const [isIn, setIn] = useState<'name' | 'text' | null>(null)
  useLayoutEffect(() => {
    // The place of the page has kept the focus for it.
    if (document.activeElement?.matches('.docs-open')) nameWords.current?.focus()
  }, [])
  const due = typeof checked === 'object' && 'due' in checked && !note ? checked.due : null
  const needsReview = due !== null || (!note && typeof checked === 'object' && 'wrong' in checked)
  // The marks say where in this very text something was changed, and so do the questions. In words
  // of the owner's that the server doesn't have yet, nobody could say that.
  const isSaved = text.value === page.text
  const canMark = !isAsText && isSaved
  const since = props.since
  /** The next question of this kind below one, and only if there is none the last one above it. */
  const nextTo = ({ id, line }: PageBeside) => {
    const others = beside.filter((one) => one.id !== id).sort((one, other) => one.line - other.line)
    const next = others.find((one) => one.line >= line) ?? others.at(-1)
    return next && box.current?.querySelector(`[data-beside="${String(next.id)}"]`)?.closest<HTMLElement>('.docs-panel')
  }
  const questions = beside.map((one): Slot => ({
    key: `beside-${String(one.id)}`,
    line: one.line,
    now: one.now,
    show: (
      <Both
        key={one.id}
        beside={one}
        face={faceOf(one.author)}
        ownerName={ownerName}
        onSettle={(how) => props.onSettle(id, one.id, how)}
        returnTo={() => nextTo(one) ?? toName()}
        off={textOff}
      />
    ),
  }))
  const inText = [...questions, ...(leftOut ? leftOutSlots(leftOut) : [])]
  const found = useMemo(() => page.found && passageOf(page.text, page.found), [page.found, page.text])
  if (found && canMark) {
    inText.push({ key: 'search', line: found.line, now: null, show: <Here key={found.line} around={around} /> })
  }
  useEffect(() => {
    if (!found || !isAsText || text.value !== page.text) return
    const field = box.current?.querySelector<HTMLTextAreaElement>('.page-plain textarea')
    field?.focus()
    field?.setSelectionRange(found.start, found.end)
  }, [found, isAsText, text.value, page.text, box])
  /** A note is saved while somebody writes on in it, so a no comes then, too, and has to be said. */
  const isRefused = text.state !== undefined && 'says' in text.state && text.state.state === 'refused'
  // The lines above the text of a file are shown by themselves, so all others move up.
  const above = note?.above ?? 0
  const cut = (all: string) => (above === 0 ? all : all.split('\n').slice(above).join('\n'))
  const { value } = text
  const edit = useEditing(around, value, text.isWritten || isSaving)
  const saveState = text.state?.state === 'only_here' ? text.state.says
    : textOff === AWAY && text.isWritten ? ONLY_HERE
      : note && !note.readOnly ? says : isSaving ? 'Saving…' : text.isWritten ? 'Not saved yet' : 'Saved'
  const Review = props.suggestions?.panel
  const waiting = props.suggestions?.waiting ?? 0
  if (waiting > 0 && reviews === undefined && (edit.session || isSuggesting)) setReviews(false)
  const isReviewed = Review !== undefined && canMark && (reviews ?? (waiting > 0 && !edit.session && !page.found))
  const mayWrite = text.enter !== undefined && offToWrite(textOff) === undefined
  /** Whether somebody wants to see them. In the editor they are marked while it can be written in, and
      above a text with all its signs they stand by themselves. */
  const wants = changed !== null && !isHidden && !isReviewed && !isSuggesting && (!isAsText || since !== undefined)
  const isMarked = wants && isSaved
  /** While somebody writes, those that are there stay at their words. */
  const isShown = wants && (isSaved || mayWrite)
  /** As it is when an answer comes, and not when something was sent. */
  const latest = useRef(suggesting)
  useLayoutEffect(() => {
    latest.current = suggesting
  })
  /** The marks that were in front of the owner, of which version. */
  const inFront = useRef({ of: '', marks: new Set<number>() })
  const marksOf = `${String(changed?.version)} ${String(changed?.places.length)}`
  const isWhole = changed?.places.length === page.changed?.places.length
  /** Why nothing of it can be decided yet. */
  const notReady = !since ? undefined : !since.isCurrent || !isWhole ? 'The page is still loading the latest changes.' : isSaved ? undefined : 'Wait for your text to save.'
  useInFront(around, {
    // In a look at a backup nothing can be noted.
    isOn: since !== undefined && offToWrite(textOff) === undefined && (page.changed === null ? isSaved && !edit.session && !isReviewed && !isSuggesting : isMarked && isWhole),
    marks: page.changed !== null,
    of: `${String(isAsText)} ${marksOf} ${page.text === '' ? 'empty' : String(page.at)}`,
    onSeen: (marks) => {
      if (inFront.current.of !== marksOf) inFront.current = { of: marksOf, marks: new Set() }
      for (const one of marks) inFront.current.marks.add(one)
      const places = changed?.places ?? []
      const isSeen = (key: string) => places.every((place, i) => place.key !== key || inFront.current.marks.has(i + 1))
      const keys = [...new Set(places.flatMap(({ key }) => key ?? []))].filter(isSeen)
      since?.onSaw(keys)
    },
  })
  const lastPlace = useRef(0)
  const nextPlace = () => {
    const all = [...new Set([...around.current?.querySelectorAll<HTMLElement>('[data-changed]') ?? []].map((one) => Number(one.dataset['changed'])))].sort((a, b) => a - b)
    const next = all.find((one) => one > lastPlace.current) ?? all[0]
    if (next === undefined) return
    lastPlace.current = next
    around.current?.querySelector(`[data-changed="${String(next)}"]`)?.scrollIntoView({ block: 'center' })
  }
  /** Each place is in sight, or would be if somebody went there. What isn't drawn yet, nobody can have seen. */
  const notInSight = () => {
    const drawn = new Set([...around.current?.querySelectorAll<HTMLElement>('[data-changed]') ?? []].map((one) => one.dataset['changed']))
    if (!changed?.places.every((_, i) => drawn.has(String(i + 1)))) return 'Some changes aren’t highlighted yet. Try again in a moment.'
    if (!around.current?.querySelector('[data-changed][data-cut], [data-changed] [data-cut]')) return undefined
    return isAsText || !writes ? 'Only part of a long change is visible. Choose “Show full passage” first.' : 'Only part of a long change is visible. Choose “Show as text” to see it all first.'
  }
  const takeBack = async (version: number) => {
    if (!since) return props.onTakeBack(id, version)
    const why = notInSight()
    if (why) throw new Error(why)
    return { stayed: await since.onTakeBack() }
  }
  const markRead = since && (() => {
    const why = notInSight()
    if (why) toast({ text: 'Nothing was marked as read.', note: why })
    else since.onRead()
  })
  const onMode = (mode: 'editing' | 'suggesting') => {
    if (!suggesting || (mode === 'suggesting') === isSuggesting) return
    // What was written in the page belongs to the page, and is saved there as ever.
    if (!isSuggesting) text.saveTyped()
    text.startFrom?.(undefined)
    edit.end()
    setIn(null)
    setReviews(false)
    suggesting.onMode(mode === 'suggesting')
  }
  const discard = (draft: string) => {
    const names = [draft, `why-${draft}`].filter((one) => writing.drafts[one])
    for (const one of names) (drop ?? writing.throwAway)(one)
    suggesting?.text.startFrom?.(undefined)
  }
  const write = (next: string) => {
    edit.typed(next)
    text.onChange(next)
  }
  /** Behind so many letters the text itself begins. */
  const begins = value.length - cut(value).length
  /** The file ends with the line that closes its tags. Whatever is written goes on a line of its own
      then, or they would be its tags no more. */
  const isOnlyTags = above > 0 && begins === value.length && !value.endsWith('\n')
  /** What was typed while the menu closed, with what stood around it at the first letter. That is what
      the field shows: the owner's words, if there are some that aren't saved, and never anything else. */
  const whole = (now: string) => (above === 0 ? now : value.slice(0, begins) + (isOnlyTags && now !== '' ? '\n' : '') + now)
  /** What is written goes on while Nonlinear is away. Only where nothing may be written is the text
      just there to be read. */
  const { enter, onGo } = text
  const leaveNote = (quote: string, block?: { from: number; to: number }) => {
    if (!props.notes) return
    const within = block ? page.text.slice(begins + block.from, begins + block.to) : page.text.slice(begins)
    // The editor joins paragraphs with one newline. If the selection
    // spans every visible line of these blocks, count the saved blank
    // lines too. Never guess between repeated passages.
    if (quote.includes('\n') && !within.includes(quote)) {
      const saved = within.trim()
      const joined = saved.replace(/\r?\n(?:[ \t]*\r?\n)*/g, '\n')
      if (joined.includes(quote) && joined.split('\n').length === quote.split('\n').length) quote = saved
    }
    const index = within.indexOf(quote)
    const exact = index >= 0 && within.lastIndexOf(quote) === index
    // Formatting can split the chosen words in Markdown. A selection within
    // one known line still identifies that line without matching its spelling.
    if (value !== page.text || (!exact && (!block || within.trimEnd().includes('\n')))) {
      toast({ text: 'Couldn’t find that passage in the saved page.', note: 'Wait for the page to save, or choose Show as text and select the lines again.' })
      return
    }
    const start = begins + (block?.from ?? 0) + (exact ? index : 0)
    const from = page.text.slice(0, start).split('\n').length
    setPassage({ version: props.notes.version, from, to: from + quote.trimEnd().split('\n').length - 1 })
    onAbout(true)
  }
  const writes: Writes | undefined = enter && onGo && !isAsText && offToWrite(textOff) === undefined ? {
    blockAt: edit.blockAt,
    ...(props.notes && { onNote: leaveNote }),
    onCome: () => { edit.begin(); setIn('text') },
    onLeave: () => {
      setIn(null)
      text.saveTyped()
    },
    onHold: (now) => {
      const actual = now === undefined ? undefined : whole(now)
      edit.hold(actual)
      text.startFrom?.(actual)
    },
    onGo,
    pageNames: text.pageNames,
    issues: text.issues,
  } : undefined
  const onward = () => {
    const field = around.current?.querySelector<HTMLElement>('.page-editor:not([hidden]) .page-write, .page-plain textarea')
    // Enter can come before the page editor has loaded. The plain field can take the next letter now.
    if (!field && writes) setAsText(begins)
    return field
  }
  // By the text that is saved, or each key would go through all of a long one.
  const isLong = useMemo(() => isAsText && mayWrite && !canWriteHere(page.text), [isAsText, mayWrite, page.text])
  // The buttons go with the first word, and the text gets the focus. Not before it shows all of the
  // words: what comes for the place of the cursor would wait.
  const wantsText = useRef(false)
  useEffect(() => {
    if (!wantsText.current || value.trim() === '') return
    wantsText.current = false
    box.current?.querySelector<HTMLElement>('.page-write')?.focus()
  }, [value, box])
  // A read-only selection needn't have keyboard focus. Only take N if
  // both ends are in this text and nobody is typing elsewhere.
  const readOnly = !isAsText && (!writes || isReviewed)
  const active = usePaneActive()
  const readNote = useEffectEvent((event: KeyboardEvent) => {
    if (!active) return
    if (event.defaultPrevented || isComposing(event) || !isKeyFor('read-note', event)) return
    if (document.querySelector('.veil:not([data-exiting]), .pop:not([data-exiting]), .picture-editor, [role=dialog]:not(.note-thread), [role=alertdialog]')) return
    if ([event.target, document.activeElement].some((target) => target instanceof Element && target.closest(WRITING))) return
    const selection = window.getSelection()
    const here = around.current
    if (!selection || !here?.contains(selection.anchorNode) || !here.contains(selection.focusNode)) return
    const quote = selection.toString().trim()
    if (!quote) return
    event.preventDefault()
    leaveNote(quote)
  })
  // In a look at a backup nothing could save a note.
  const hasNotes = !!props.notes && offToWrite(textOff) === undefined
  useEffect(() => {
    if (!readOnly || !hasNotes) return
    window.addEventListener('keydown', readNote)
    return () => { window.removeEventListener('keydown', readNote) }
  }, [readOnly, hasNotes])
  const early = useRef<{ before: string; after: string; at: number }>(null)
  const placed = { pages, slots: above === 0 ? inText : inText.map((one) => ({ ...one, line: Math.max(0, one.line - above) })) }
  // The same list as long as nothing changes, or a long text would be read anew with each key.
  const marked = useMemo(() => changed?.places.map(({ line, was, now }) => ({ line: line - above, was, now })) ?? [], [changed, above])
  const who = changed?.people && changed.people.length > 1 ? (place: number) => {
    const by = changed.places[place - 1]?.by ?? [changed.by]
    return (
      <span className="page-place-who" role="img" aria-label={few(by.map(whoIs))}>
        {by.slice(0, 2).map((name) => <Portrait key={name} name={name} face={faceOf(name)} size={20} silent />)}
      </span>
    )
  } : undefined
  const sharing = { page, what, inside: props.inside, off, returnTo: toName, onAccess: (to: Exclude<Access, 'some'>) => props.onAccess(id, to, page.kept_access) } as const
  const { onAccessFor } = props
  const only = onAccessFor && { crew, agents: page.only ?? [], onSet: (agents: PageFor[]) => onAccessFor(id, agents, page.kept_access ?? '') }
  return (
    <>
      <article data-actions={!note || undefined} ref={box} className="docs-page" aria-label={page.name} data-about={isAboutOpen || undefined}>
        <Scroller label={page.name} className="docs-page-scroll">
          <div className="docs-page-inside">
            {onList && (
              <span className="docs-page-list">
                <IconButton icon="list" iconSize={19} label="Show the list of pages" onPress={onList} />
              </span>
            )}
            <NameInPlace writing={name} name={page.name} startsHere={isNew} back={nameWords} onward={onward} onWriting={(isWriting) => { setIn(isWriting ? 'name' : null) }} off={isSuggesting ? 'Choose Editing to rename this page.' : textOff} />
            <div className="docs-page-facts">
              <span className="docs-fact">
                {owner !== null && <Portrait name={owner === 'owner' ? ownerName : owner} face={faceOf(owner)} owner={owner === 'owner'} silent />}
                <Words>{whosePage(owner, what)}</Words>
              </span>
              <Edited at={page.at} writer={page.writer} onVersions={onVersions} />
              {(!note || note.readOnly || !edit.session) && <span className="docs-fact" data-says={color} style={{ color: `var(--${color})` }}>
                {icon && <Icon name={icon} />}
                {says}
              </span>}
              <span className="docs-page-acts">
                {suggesting && !note && mayWrite && (
                  <Segments label="Page mode" choices={[{ id: 'editing', name: 'Editing' }, { id: 'suggesting', name: 'Suggesting' }]} value={isSuggesting ? 'suggesting' : 'editing'} onChange={onMode} />
                )}
                {/* A page that nobody else sees has this button below, beside what it says about that. */}
                {!page.private && (
                  <span className="docs-fact">
                    {!note && <span className="docs-access">{page.only_some ? 'Only some agents have access' : `Agents ${accessInWords(accessOf(page)).toLowerCase()}`}</span>}
                    <Button look="quiet" size="snug" icon="person" onPress={() => { setSharing(true) }}>Share…</Button>
                  </span>
                )}
                <span className="docs-about-button">
                  <Button
                    ref={aboutOpens}
                    look="quiet"
                    size="snug"
                    again
                    aria-expanded={isAboutOpen}
                    // Whoever has it open now shows here too, also while the column is closed.
                    icon={here[0] && <Portrait name={here[0].name === 'owner' ? ownerName : here[0].name} face={faceOf(here[0].name)} owner={here[0].name === 'owner'} size={20} silent />}
                    {...(here[0] && { label: `About this ${what}, ${here.map((one) => whoIs(one.name)).join(' and ')} ${here.length === 1 && here[0].name !== 'owner' ? 'has' : 'have'} it open` })}
                    onPress={() => {
                      onAbout(!isAboutOpen)
                    }}
                  >
                    About this {what}
                  </Button>
                </span>
                <More
                  {...props}
                  off={textOff}
                  isAsText={isAsText}
                  onSuggestions={Review && canMark ? () => { setReviews(true) } : undefined}
                  onBegin={() => {
                    early.current = null
                  }}
                  onAsText={(isText) => {
                    setAsText(isText ? (early.current?.at ?? begins) : null)
                  }}
                  onLetters={(letters) => {
                    if (textOff !== undefined) return
                    const { before, after } = early.current ?? { before: value.slice(0, begins) + (isOnlyTags ? '\n' : ''), after: value.slice(begins) }
                    early.current = { before, after, at: before.length + letters.length }
                    write(before + letters + after)
                  }}
                />
              </span>
            </div>
            {needsWork && (
              <p className="docs-needs-work">
                <span className="unseen">Your feedback </span>
                <Icon name="comment" size={17} />
                <Words>{needsWork.text}</Words>
              </p>
            )}
            <NotSavedYet writing={name} what="The new name" isQuiet={(isIn === 'name' && name.state?.state !== 'refused') || name.value.trim() === ''} {...{ isSaving }} returnTo={toName} off={textOff} />
            {/* Always there, so that VoiceOver says what comes. It says it once: the time beside it
                moves on every minute. */}
            <p role="status" className="unseen">
              {/* With each change it is new, or the same words again would say nothing. */}
              {changed && <span key={changed.version}><Words>{`${few((changed.people ?? [changed.by]).map(whoIs))} changed ${placesInWords(changed.places.length)} in this ${what}.`}</Words></span>}
              {leftOut && <span key={`out ${String(leftOut.version)}`}><Words>{` ${whoIs(leftOut.by)} removed ${piecesInWords(leftOut.pieces.map((piece) => piece.text))} that you wrote.`}</Words></span>}
              {beside.map((one) => <span key={`beside ${String(one.id)}`}><Words>{one.author === 'owner' ? ' You changed the same passage in two windows.' : ` You and ${whoIs(one.author)} changed the same passage.`}</Words></span>)}
            </p>
            {page.private && <OnlyMe {...sharing} onSome={only && (() => { setSharing(true) })} />}
            {needsReview && !isLater && (
              <Check
                page={id}
                due={due}
                writing={writing}
                onCheck={props.onCheck}
                onKeepWords={props.onKeepWords}
                onIssue={props.onIssue}
                onNotNow={() => {
                  setLater(true)
                }}
                returnTo={toName}
                off={off}
              />
            )}
            <YouWereWriting
              drafts={writing.drafts}
              write={writing.write}
              throwAway={writing.throwAway}
              drop={drop}
              gone={(where) => (isSuggestion(where) ? null : isSuggestedWhy(where) ? (writing.drafts[where.slice('why-'.length)] ? null : 'about why, after your suggestion was sent') : where.startsWith('text-') ? 'in another window or an earlier draft of this page' : !needsReview && (where === 'how' || where === 'wrong') ? `about this ${what}, before someone else checked it` : null)}
            />
            {suggesting && <Unsent names={suggesting.unsent} returnTo={toName} onDiscard={discard} onContinue={(draft) => {
              onMode('suggesting')
              edit.end()
              suggesting.text.startFrom?.(undefined)
              suggesting.onContinue(draft)
            }} />}
            {/* The page's own words, if the server hasn't got them yet. */}
            {isSuggesting && <NotSavedYet writing={props.text} what="Your page edit" isQuiet={false} isSaving={isPageSaving} returnTo={toName} off={textOff} />}
            {leftOut && (since ?? onLeaveOut) && (
              <LeftOutStrip
                key={leftOut.version}
                leftOut={leftOut}
                face={faceOf(leftOut.by)}
                onPutBack={() => since?.onPutBack() ?? props.onPutPiecesBack(id, leftOut.version)}
                onLeave={() => since?.onLeaveOut() ?? onLeaveOut?.(id, leftOut.version) ?? Promise.resolve()}
                returnTo={toName}
                off={textOff ?? (since?.isCurrent === false ? notReady : undefined)}
              />
            )}
            {changed && (
              <ChangeStrip
                change={changed}
                face={faceOf(changed.by)}
                isShown={isShown}
                onShow={!isSuggesting && (isAsText ? since : canMark || writes) ? (isShown) => {
                  // Once it was read nothing is left to come back to.
                  if (!isShown && changed.isRead && notReady === undefined) since?.onRead()
                  else setHidden(!isShown)
                  if (isShown) setReviews(false)
                } : undefined}
                onNext={nextPlace}
                onRead={isShown ? markRead : undefined}
                onTakeBack={since && !isShown ? undefined : takeBack}
                isWritten={text.isWritten}
                isWriting={edit.session !== undefined}
                returnTo={toName}
                noUndo={since?.noUndo}
                off={textOff ?? notReady}
              />
            )}
            {note && !isAsText && <Properties properties={note.properties} />}
            {found === null && <p role="status">This page has changed since the search.</p>}
            <FilesAround value={props.pageFiles}>
            <BlocksAround value={props.blocks}>
            <div ref={around} onKeyDownCapture={(event) => {
              if (!props.notes || isComposing(event) || !isKeyFor('page-note', event)) return
              if (!isAsText || !(event.target instanceof HTMLTextAreaElement)) return
              const { value: plain, selectionStart, selectionEnd } = event.target
              const quote = plain.slice(selectionStart, selectionEnd)
              if (!quote.trim()) return
              event.preventDefault()
              event.stopPropagation()
              // A textarea counts CRLF as one character.
              const from = plain.slice(0, selectionStart).split('\n').length
              if (value !== page.text || plain !== value.replace(/\r\n?/g, '\n')) {
                toast({ text: 'This page is still saving.', note: 'When the save finishes, select the passage again.' })
                return
              }
              setPassage({ version: props.notes.version, from, to: from + quote.trimEnd().split('\n').length - 1 })
              onAbout(true)
            }}>
              {Review && (
                <Review page={id} waiting={waiting} isShown={isReviewed} off={canMark ? undefined : isAsText ? 'Choose Show as a page first.' : 'Wait for your text to save.'} onShow={setReviews} pages={pages} returnTo={toName} />
              )}
              {/* In words that the server doesn't have, nobody knows where a question belongs. */}
              {!canMark && !writes && inText.map((one) => <div key={one.key} className="markdown-slot">{one.show}</div>)}
              {isAsText ? (
                <>
                {isLong && (
                  <div className="docs-long">
                    <Button size="small" onPress={() => { setAsText(null) }}>Open in the page editor</Button>
                    <span>This page is long. The editor can get slow.</span>
                  </div>
                )}
                {isShown && <ChangedPassages places={changed.places} who={who} />}
                <StillWrites>
                  <PlainText
                    key={isSuggesting ? suggesting.name : 'page'}
                    name={page.name}
                    text={value}
                    onText={(now) => {
                      const isBehind = isOnlyTags && now.startsWith(value) && !now.startsWith(`${value}\n`)
                      write(isBehind ? `${value}\n${now.slice(value.length)}` : now)
                    }}
                    onCome={() => {
                      if (offToWrite(textOff) === undefined) edit.begin()
                      text.enter?.()
                      setIn('text')
                    }}
                    onLeave={() => {
                      setIn(null)
                      if (text.enter || textOff === undefined) text.saveTyped()
                    }}
                    {...(startsAt !== undefined && { startsAt })}
                    off={edit.session ? offToWrite(textOff) : textOff}
                  />
                </StillWrites>
                </>
              ) : isReviewed ? null : isMarked && !writes ? (
                <ChangedText name={page.name} text={cut(page.text)} places={marked} {...placed} who={who} />
              ) : (
                <PageText
                  // The editor keeps its own text, and each mode has another one.
                  key={isSuggesting ? suggesting.name : 'page'}
                  name={page.name}
                  text={cut(text.value)}
                  onText={(now) => {
                    write(whole(now))
                  }}
                  writes={writes}
                  pages={pages}
                  areLinesOurs={canMark}
                  marks={isShown ? (isSaved ? marked : 'stay') : undefined}
                  who={who}
                  {...((canMark || writes) && placed)}
                />
              )}
            </div>
            {writes && !isReviewed && !isSuggesting && text.value.trim() === '' && (
              <div className="docs-patterns" role="group" aria-label="Begin with">
                <span>Begin with</span>
                {patterns.map(({ name: its, text: words }) => (
                  <Button
                    key={its}
                    size="small"
                    onPress={() => {
                      wantsText.current = true
                      write(words)
                    }}
                  >
                    {its}
                  </Button>
                ))}
              </div>
            )}
            </BlocksAround>
            </FilesAround>
            {!edit.session && !isSuggesting && <NotSavedYet writing={text} what="Your text" isQuiet={isIn === 'text' && !isRefused} {...{ isSaving }} returnTo={toName} off={textOff} />}
          </div>
        </Scroller>
        {isSuggesting && <SuggestFoot key={suggesting.name} {...{ suggesting, edit }} off={textOff} onDiscard={() => { discard(suggesting.name) }} onSent={(sent) => {
          // The answer can come late, and whoever writes somewhere else by then keeps what they write in.
          const { isOn, name: now, text: { value: words, isWritten } } = latest.current ?? suggesting
          if (!isOn || now !== suggesting.name || (isWritten && words !== sent)) return
          // Their words are in the page's suggestions now, and that is where they look for them.
          edit.end()
          setReviews(true)
        }} />}
        {edit.session && !isSuggesting && (
          <PageFoot edit={edit} page={note ? undefined : page}>
            {text.isWritten && (isRefused || (!isSaving && isIn !== 'text')) ? (
              <SaveIt writing={text} what="Your text" isSaving={isSaving} onSave={text.saveShown} returnTo={toName} off={textOff} />
            ) : saveState}
          </PageFoot>
        )}
      </article>
      {isAboutOpen && (
        <About
          {...{ page, about, notLoaded, crew, ownerName, faceOf, what, onVersions, off }}
          notes={Panel && <Panel key={page.id} page={page} readOnly={readOnly} at={passage} close={() => { setPassage(null) }} />}
          onShare={() => {
            setSharing(true)
          }}
          onClose={() => {
            onAbout(false)
          }}
          closeRef={aboutCloses}
          returnTo={() => (aboutOpens.current?.isConnected ? aboutOpens.current : returnTo())}
          onOwner={props.onOwner}
          onCheck={props.onCheck}
        />
      )}
      <Share {...sharing} only={only} project={props.project} isOpen={isSharing} onClose={() => { setSharing(false) }}
        crew={crew} deciders={page.deciders ?? []} onDeciders={props.onDeciders && ((agents) => props.onDeciders?.(id, agents) ?? Promise.resolve())} />
    </>
  )
}

interface NotSavedProps {
  writing: Writing
  what: string
  /** Somebody is still writing there. That is nothing to speak of yet. */
  isQuiet: boolean
  /** Neither is what is on its way, unless somebody pressed "Save it". */
  isSaving: boolean
  returnTo: ReturnTo
  off?: string | undefined
}

/** Words that the server doesn't have, and why, with the way to save them. While all goes well it
    says nothing: a page is saved by itself. */
function NotSavedYet({ writing, isQuiet, isSaving, ...rest }: NotSavedProps) {
  const [isAsked, setAsked] = useState(false)
  if (isAsked && !isSaving) setAsked(false)
  if (!writing.isWritten || (isSaving ? !isAsked : isQuiet)) return null
  return (
    <SaveIt
      {...rest}
      {...{ writing, isSaving }}
      onSave={() => {
        setAsked(true)
        writing.saveShown()
      }}
    />
  )
}

function SaveIt({ writing: { state }, what, isSaving, onSave, returnTo, off }: Omit<NotSavedProps, 'isQuiet'> & { onSave: () => void }) {
  const box = useGoesAway<HTMLDivElement>(returnTo)
  return (
    <div ref={box} className="docs-not-saved">
      <Refused what={`${what} isn’t saved yet.`}>{state && 'says' in state ? state.says : off === AWAY ? ONLY_HERE : 'Your changes are saved as a draft.'}</Refused>
      <Button size="small" off={off} isPending={isSaving} onPress={onSave}>
        Save
      </Button>
    </div>
  )
}

function PutInside({ words, icon, off, onPut }: { words: string; icon: 'docs' | 'file'; off: string | undefined; onPut: () => Promise<void> }) {
  // What was refused is said by the window.
  return <MenuItem icon={icon} off={off} text={words} onAction={() => { onPut().catch(() => undefined) }}><Words>{words}</Words></MenuItem>
}

interface MoreProps extends Pick<ArticleProps, 'page' | 'inside' | 'places' | 'onTrash' | 'onExport' | 'onDuplicate' | 'onInside' | 'onPrivateInside' | 'onVersions' | 'returnTo' | 'note' | 'off'> {
  isAsText: boolean
  /** Also once none waits, for those that were decided. */
  onSuggestions?: (() => void) | undefined
  /** "Show as text" was pressed, and the menu closes. */
  onBegin: () => void
  /** Shows it as text, or as a page again. */
  onAsText: (isText: boolean) => void
  /** All that somebody typed while the menu closed. It belongs at the beginning of the text. */
  onLetters: (letters: string) => void
}

function More({ page, inside, places, onDuplicate, onInside, onPrivateInside, onVersions, onExport, onTrash, returnTo, note, off, isAsText, onSuggestions, onBegin, onAsText, onLetters }: MoreProps) {
  const ask = useAskOpinions()
  const [isAsking, setAsking] = useState(false)
  const around = useRef<HTMLSpanElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  // A menu gives the focus back to its button, so the field comes right after that.
  const { begin, onFocus } = useAfterMenu(
    () => {
      onAsText(true)
    },
    onLetters,
    button,
  )
  const { send, stateOf: how } = useSending()
  const { isSending, problem } = how('trash')
  const what = note ? 'note' : 'page'
  const trash = note ? 'your Mac’s Trash' : 'Trash'
  const it = inside === 0 ? 'it' : 'them'
  return (
    <span ref={around} className="docs-page-more">
      <Menu label={`More about this ${what}`} width={220} button={<IconButton data-action-button ref={button} onFocus={onFocus} icon="more" label={`More about this ${what}`} iconSize={18} />}>
        <MenuItem
          icon={isAsText ? 'file' : 'text'}
          onAction={() => {
            if (isAsText) {
              onAsText(false)
              return
            }
            onBegin()
            begin()
          }}
        >
          {isAsText ? `Show as a ${what}` : 'Show as text'}
        </MenuItem>
        {!note && ask && <MenuItem icon="comment" off={off} onAction={() => {
          ask({ idea: page.name, project: page.project, source: { page: { id: page.id, project: page.project } } })
        }}>Ask for opinions…</MenuItem>}
        {!note && <MenuItem icon="undo" onAction={onVersions}>Versions</MenuItem>}
        {onSuggestions && <MenuItem icon="comment" onAction={onSuggestions}>Suggestions</MenuItem>}
        {onInside && <MenuItem icon="plus" off={off} onAction={onInside}>Add a subpage</MenuItem>}
        {onPrivateInside && <MenuItem icon="person" off={off} onAction={onPrivateInside}>Add a private subpage</MenuItem>}
        {onDuplicate && <MenuItem icon="docs" off={off} onAction={() => { onDuplicate(page.id) }}>Duplicate</MenuItem>}
        {places && (
          <SubMenu label="Put inside…" icon="docs" width={290} off={off} search="Find a page" nothing="No matching pages." foot={<>Or move in the list with <Keys press={['⌥↑']} /> <Keys press={['⌥↓']} />.</>}>
            <MenuSection label={`Put “${page.name}” inside`}>
              <PutInside words="Top level" icon="docs" off={page.parent === null ? 'Already here' : undefined} onPut={() => places.onPut(null)} />
              {places.list.map((one) => (
                <PutInside
                  key={one.id}
                  words={one.name}
                  icon="file"
                  off={one.id === page.id ? 'This page' : one.id === page.parent ? 'Already here' : places.inside.includes(one.id) ? 'Inside this page' : undefined}
                  onPut={() => places.onPut(one.id)}
                />
              ))}
            </MenuSection>
          </SubMenu>
        )}
        {onExport && <MenuItem onAction={() => { onExport(page.id) }}>Export as Markdown…</MenuItem>}
        <MenuRule />
        <MenuItem
          icon="trash"
          off={off}
          onAction={() => {
            setAsking(true)
          }}
        >
          {`Move to ${trash}…`}
        </MenuItem>
        {!note && <MenuRule />}
        {!note && <Destinations href={pageHref(page)} />}
      </Menu>
      <Ask
        title={`Move this ${what} to ${trash}?`}
        about={page.name}
        anchor={around}
        side="bottom end"
        isOpen={isAsking}
        // The button that opened the menu, if the page is still there.
        returnTo={() => around.current?.querySelector('button') ?? returnTo()}
        onClose={() => {
          setAsking(false)
        }}
        answers={
          <>
            <Button
              look="primary"
              off={off}
              isPending={isSending}
              onPress={() => {
                send('trash', () => onTrash(page.id), () => {
                  setAsking(false)
                })
              }}
            >
              {`Move to ${trash}`}
            </Button>
            <Button
              isDisabled={isSending}
              onPress={() => {
                setAsking(false)
              }}
            >
              Keep {it}
            </Button>
          </>
        }
      >
        {inside > 0 && <span className="docs-goes-along">{counted(inside, 'page')} inside it {inside === 1 ? 'goes' : 'go'} along.</span>}
        <span className="docs-goes-back">You can restore {it} from Trash.</span>
        {problem !== undefined && <Refused what="Nothing moved to Trash.">{problem}</Refused>}
      </Ask>
    </span>
  )
}

/** The editor places its own decoration after mounting. Markdown puts a
    slot just before the block. Wait for either in this page alone. */
function Here({ around }: { around: RefObject<HTMLDivElement | null> }) {
  const mark = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const root = around.current
    if (!root) return
    let clear: (() => void) | undefined
    const find = () => {
      const decorated = root.querySelector('[data-found-passage]')
      let block = mark.current?.closest('.markdown-slot')?.nextElementSibling
      while (block?.matches('.markdown-slot')) block = block.nextElementSibling
      if (!decorated && !block) return
      observer.disconnect()
      if (decorated) decorated.scrollIntoView({ block: 'center' })
      else clear = markResult(block)
    }
    const observer = new MutationObserver(find)
    observer.observe(root, { childList: true, subtree: true, attributeFilter: ['data-found-passage'] })
    find()
    return () => {
      observer.disconnect()
      clear?.()
    }
  }, [around])
  return <span ref={mark} className="unseen">Search result</span>
}
