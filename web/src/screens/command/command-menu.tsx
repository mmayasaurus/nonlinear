import { use, useLayoutEffect, useRef, useState, type ContextType, type ReactNode, type RefObject } from 'react'
import { Header } from 'react-aria-components/Header'
import { MenuStateContext } from 'react-aria-components/Menu'
import { setInteractionModality } from 'react-aria/useFocusVisible'
import { articles } from '../../guide/articles.ts'
import { Flag, FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { capsFor } from '../../keys.ts'
import { Button, Lead } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Found } from '../../parts/found.tsx'
import { MOVES } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { useVirtualLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { MenuItem, MenuLines, MenuRule, MenuSection } from '../../parts/menu.tsx'
import { hasWords } from '../../parts/plain.ts'
import { isByWheel, MOVED, WHEELED } from '../../parts/press.ts'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { useToday } from '../brain/today.ts'
import { findArticles, wordsOf } from '../guide/search.ts'
import { flagsOf } from '../issues/flags.ts'
import { FlagWords } from '../issues/words.tsx'
import { arrange, canDo, fromTheGuide, marksFirst, mayChoose, stillTrue, type Command, type CommandGroup } from './commands.tsx'
import { lineAt, useSteadyPress } from './steady-press.ts'
import './command-menu.css'

export interface CommandMenuProps {
  isOpen: boolean
  onClose: () => void
  /** What this screen can do first, then what every screen can: `onIssue` or `onSeveral`, then
      `anywhere`. While the menu is open they stay as they were when it opened: a line that
      means something else by now goes, and none comes in. */
  groups: readonly CommandGroup[]
  /** Not yet: what they are about has to be asked for first. Then they come in once, all of them. */
  isWaiting?: boolean
  /** What is typed, each time it changes, and '' when it opens. */
  onSearch: (typed: string) => void
  /** The issues that were found, and for which words. Those for other words are shown only
      as far as they fit what is typed now. */
  found: { words: string; issues: readonly IssueRow[]; total?: number | undefined; matches?: readonly Command[] | undefined; settings?: readonly Command[]; byWordsOnly?: string | null | undefined }
  crew: readonly CrewView[]
  onOpenIssue: (id: string) => void
  /** Without one of these two the menu doesn't offer that. */
  onSearchEverything?: ((words: string) => void) | undefined
  onNewIssue?: ((title: string) => void) | undefined
  onShortcuts: () => void
  /** Without this the menu doesn't offer articles from the guide. */
  onGuide?: ((id?: string) => void) | undefined
}

/** Do something, or find an issue. */
export function CommandMenu(props: CommandMenuProps) {
  const { isOpen, onClose } = props
  return (
    <Dialog label="Command menu" width={620} isOpen={isOpen} onClose={onClose} close={null}>
      <Open {...props} />
    </Dialog>
  )
}

/** It is there only while the menu is open, so it begins anew each time. */
function Open({ onClose, groups, isWaiting = false, onSearch, found, crew, onOpenIssue, onSearchEverything, onNewIssue, onShortcuts, onGuide }: CommandMenuProps) {
  const today = useToday()
  const [typed, setTyped] = useState('')
  const [opened, setOpened] = useState(isWaiting ? undefined : groups)
  if (!opened && !isWaiting) setOpened(groups)
  const box = useRef<HTMLDivElement>(null)
  /** An arrow or the pointer went somewhere since the last letter. */
  const [went, setWent] = useState(false)
  /** Whether what gets marked now is somebody's doing: an arrow, or a pointer that moves. */
  const isLed = useRef(false)
  /** And that was the pointer. Who points at a line has seen it. */
  const isPointed = useRef(false)
  /** Where the pointer is. */
  const pointer = useRef<{ x: number; y: number }>(undefined)
  /** Where it was when the lines moved. Until it is away from there, it went nowhere: a hand
      that slows down on a line still moves a little, and another line lies there by now. */
  const slidAt = useRef<{ x: number; y: number }>(undefined)
  /** A line came or went there, and not only the page that scrolled. Then the wheel ends nothing. */
  const isOther = useRef(false)
  /** The lines as React Aria has them. */
  const list = useRef<ListState>(null)
  const isMarked = (id: string) => box.current?.querySelector<HTMLElement>('[role=menuitem][data-focused]')?.dataset['key'] === id
  /** The line that is marked because somebody went to it. */
  const chosen = useRef<string>(undefined)
  /** The line that VoiceOver has just pressed, or a pointer. */
  const clicked = useRef<string>(undefined)
  // What comes to lie under a pointer that rests says so as a move does, but at the same place.
  // This opens over it, a line comes or goes, one gets higher, or they are scrolled. Nobody
  // chose that line. React Aria marks what the pointer is on if the pointer was used last. So
  // here it was used only if it has moved, wherever on the page that was.
  useLayoutEffect(() => {
    setInteractionModality('keyboard')
    /** The last scroll that seemed to be the page's, and whether a line had come or gone by then. Of
        several in a row the first one knows: each says that the lines only scrolled. */
    let byPage: { at: number; wasOther: boolean } | undefined
    const look = ({ type, clientX: x, clientY: y, target }: PointerEvent) => {
      const before = pointer.current
      // The first word of it since this opened: whatever lies there came up under it.
      if (!before) slidAt.current = pointer.current = { x, y }
      const slid = slidAt.current
      if (slid && Math.hypot(slid.x - x, slid.y - y) >= MOVED) {
        slidAt.current = undefined
        isOther.current = false
        byPage = undefined
      }
      const hasMoved = before !== undefined && (before.x !== x || before.y !== y) && slidAt.current === undefined
      if (type === 'pointermove') pointer.current = { x, y }
      isLed.current = hasMoved
      setInteractionModality(hasMoved ? 'pointer' : 'keyboard')
      if (!hasMoved || !(target instanceof Node) || !box.current?.contains(target)) return
      setWent(true)
      isPointed.current = true
      // React Aria marks a line only when the pointer comes to it, and not for a move within
      // it. So this does then what React Aria does.
      const line = lineAt(target)
      const manager = list.current?.selectionManager
      if (type !== 'pointermove' || line === undefined || isMarked(line) || !manager || manager.isDisabled(line)) return
      manager.setFocused(true)
      manager.setFocusedKey(line)
    }
    // Before React Aria hears of it.
    const kinds = ['pointerout', 'pointerover', 'pointermove'] as const
    for (const kind of kinds) window.addEventListener(kind, look, true)
    // Whoever scrolls by hand looks at what comes. If the page does it, the lines just move.
    const isLate = () => byPage !== undefined && performance.now() - byPage.at < WHEELED
    const onScroll = () => {
      if (!isByWheel()) {
        byPage = { at: performance.now(), wasOther: isOther.current || (isLate() && byPage?.wasOther === true) }
        slidAt.current = pointer.current
        isOther.current = false
      } else if (!isOther.current) slidAt.current = undefined
    }
    // WebKit scrolls beside the page. So a busy page can hear of the wheel only after the scroll.
    // Then that was the hand as well.
    const onWheel = () => {
      if (isLate()) {
        if (byPage?.wasOther) isOther.current = true
        if (!isOther.current) slidAt.current = undefined
      }
      byPage = undefined
    }
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('wheel', onWheel, { capture: true, passive: true })
    return () => {
      for (const kind of kinds) window.removeEventListener(kind, look, true)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('wheel', onWheel, true)
    }
  }, [])

  const words = typed.trim()
  const fits = ({ id, title }: IssueRow) => hasWords(`${id} ${title}`, words)
  const issues = words === '' ? [] : found.words.trim() === words ? found.issues : found.issues.filter(fits)
  const more: Command[] =
    words === ''
      ? []
      : [
          ...(onSearchEverything ? [{
            id: 'search-everything', words: `Search everything for “${words}”`, icon: 'search' as const,
            note: found.words.trim() === words ? [
              found.total !== undefined && `See all ${String(found.total)} results.`,
              found.byWordsOnly && `By words only. ${found.byWordsOnly}`,
            ].filter(Boolean).join(' ') || undefined : undefined,
            onDo: () => {
              onSearchEverything(words)
            },
          }] : []),
          ...(onNewIssue ? [{
            id: 'new-called', words: `New issue called “${words}”`, icon: 'write' as const,
            onDo: () => {
              onNewIssue(words)
            },
          }] : []),
        ]
  const guide =
    words === '' || !onGuide
      ? []
      : fromTheGuide(findArticles(articles, words, { inBody: false }).map((hit) => ({ ...hit, summary: wordsOf(hit.article).first })), onGuide)
  const sections = arrange(stillTrue(opened ?? [], groups), issues, words, more, guide, words && found.words.trim() === words ? found.matches : undefined, found.settings)
  const lineOf = (id: string) => sections.flatMap(({ lines }) => lines).find((line) => line.id === id)
  const marks = useVirtualLines(typed, sections.flatMap(({ lines }) => lines.map(({ id }) => id)), found.words.trim() === words)
  // Until somebody goes somewhere, the first line is the one that Enter does, also when the
  // issues come a moment later and another line is the first. After that the mark stays
  // where it was put.
  const fresh = `${typed}\n${sections[0]?.lines[0]?.id ?? ''}`
  const [lines, setLines] = useState(fresh)
  if (!went && lines !== fresh) setLines(fresh)

  // All that says where the lines stand and how high they are.
  const stand = JSON.stringify(sections.map(({ title, lines }) => [title, lines.map(({ id, command, issue }) => [id, command?.off ?? command?.note, command?.right, issue?.title])]))
  useLayoutEffect(() => {
    slidAt.current = pointer.current
    isOther.current = true
  }, [stand, typed])

  /** What a line does, if it is there now and not off. */
  const does = (id: string): (() => void) | undefined => {
    const line = lineOf(id)
    if (!canDo(line)) return undefined
    const { issue, command } = line
    if (!issue) return command.onDo
    return () => {
      onOpenIssue(issue.id)
    }
  }
  const act = (id: string) => {
    const doIt = does(id)
    if (!doIt) return
    // First: what it does may open something else.
    onClose()
    doIt()
  }
  const { around, mayDo, isOn } = useSteadyPress((id) => does(id) !== undefined, act)
  const choose = (id: string) => () => {
    const line = lineOf(id)
    if (!line || !mayDo(id)) return
    const how = { byPointer: isOn(id) || clicked.current === id, isMarked: isMarked(id), wentTo: chosen.current }
    if (mayChoose(line, how)) act(id)
  }

  return (
    <div
      ref={box}
      className="command"
      {...around}
      onKeyDownCapture={(event) => {
        if (!isPointed.current) marks.onKeyDownCapture(event)
        const { key, target } = event
        // Where one types they are for the words. React Aria would go to the first or the last
        // line. If the keys are in the list itself, they lead there.
        if ((key === 'Home' || key === 'End') && target instanceof HTMLInputElement) {
          event.stopPropagation()
          return
        }
        if (!MOVES.includes(key)) return
        isLed.current = true
        isPointed.current = false
        // It leads away from the line under the pointer. A hand that only shakes stays there.
        slidAt.current = pointer.current
        setWent(true)
      }}
      onFocusCapture={(event) => {
        // React Aria sends this to the line that it marks. The focus itself stays where it is
        // typed.
        marks.onFocusCapture(event)
        const line = lineAt(event.target)
        if (line !== undefined) chosen.current = isLed.current ? line : undefined
      }}
      onClickCapture={({ nativeEvent, target }) => {
        // Enter in the line to search with is a click too, made by React Aria. A real one
        // comes from a pointer or from VoiceOver, and was aimed at its line.
        clicked.current = nativeEvent.isTrusted ? lineAt(target) : undefined
        setTimeout(() => {
          clicked.current = undefined
        })
      }}
    >
      <MenuLines
        label="Commands"
        search="Search the workspace, settings or commands"
        searchNote={<Keys press={['Esc']} />}
        filter={false}
        onSearch={(now) => {
          setTyped(now)
          setWent(false)
          isLed.current = false
          isPointed.current = false
          chosen.current = undefined
          onSearch(now)
        }}
        lines={lines}
        startsAtFirst={marksFirst(sections)}
        // `act` closes it. A line that may not do anything leaves it open.
        onClose={() => undefined}
        foot={
          <div className="command-foot">
            <span>
              <Keys press={['↑', '↓']} /> Choose
            </span>
            <span>
              <Keys press={['Enter']} /> Run
            </span>
            <span className="command-foot-actions">
              <Button
                look="quiet"
                size="small"
                icon={<Keys press={capsFor('shortcuts')} />}
                onPress={() => {
                  onClose()
                  onShortcuts()
                }}
              >
                All shortcuts
              </Button>
              {onGuide && (
                <Button
                  look="quiet"
                  size="small"
                  icon={<Keys press={capsFor('guide')} />}
                  onPress={() => {
                    onClose()
                    onGuide()
                  }}
                >
                  Guide
                </Button>
              )}
            </span>
          </div>
        }
      >
        {sections.flatMap(({ title, icon, isQuiet, isGuide, lines }, index) => {
          const section = (
            <MenuSection
              key={`${String(index)} ${title}`}
              {...(isQuiet || isGuide ? { label: title } : { title, ...(icon && { icon }) })}
            >
              {isGuide && (
                <Header className="pop-title command-guide-title">
                  <span><Words>{title}</Words></span>
                  <span>Opens in Guide</span>
                </Header>
              )}
              {lines.map(({ id, command: one, issue }) =>
                issue ? (
                  <MenuItem
                    key={id}
                    id={id}
                    text={`${issue.id} ${issue.title}`}
                    // Who has it can change during a press, and it opens the same issue.
                    data-means={issue.id}
                    icon={
                      <LineLead listRef={list}>
                        <StatusMark kind={issue.status_kind} size={17} />
                      </LineLead>
                    }
                    right={<About issue={issue} crew={crew} today={today} />}
                    onAction={choose(id)}
                  >
                    <span className="command-issue">
                      <span className="command-id">
                        <Found words={words}>{issue.id}</Found>
                      </span>
                      <Title found={words}>{issue.title}</Title>
                    </span>
                  </MenuItem>
                ) : (
                  <MenuItem
                    key={id}
                    id={id}
                    text={one.words}
                    // The answer to a search brings its note later, maybe in the middle of a press. Where
                    // something would be changed, the note counts too.
                    data-means={one.changes ? undefined : one.words}
                    icon={<LineLead listRef={list}><Lead icon={one.icon} size={17} /></LineLead>}
                    off={one.off}
                    note={one.note}
                    right={
                      one.id === 'search-everything'
                        ? 'All results'
                        : one.right !== undefined
                          ? <><span className="command-guide-right"><Words>{one.right}</Words></span>{one.row && <About issue={one.row} crew={crew} today={today} />}</>
                          : one.caps && <Keys press={one.caps} />
                    }
                    onAction={choose(id)}
                  >
                    {title === 'Not there?' ? one.words : <Found words={words}>{one.words}</Found>}
                  </MenuItem>
                ),
              )}
            </MenuSection>
          )
          return isGuide && index > 0 ? [<MenuRule key="guide-rule" />, section] : [section]
        })}
      </MenuLines>
    </div>
  )
}

type ListState = NonNullable<ContextType<typeof MenuStateContext>>

/** What goes before the words of a line. It stands in the list, so it can hand out what React
    Aria knows of the lines. */
function LineLead({ listRef, children }: { listRef: RefObject<ListState | null>; children: ReactNode }) {
  const state = use(MenuStateContext)
  useLayoutEffect(() => {
    listRef.current = state
  }, [listRef, state])
  return <span className="command-lead">{children}</span>
}

/** That somebody outside wrote it, the first flag, and who has it. */
function About({ issue, crew, today }: { issue: IssueRow; crew: readonly CrewView[]; today: string }) {
  const [flag] = flagsOf(issue, today)
  return (
    <>
      {issue.outside && <FromOutside />}
      {flag !== undefined && <Flag kind={flag}><FlagWords kind={flag} row={issue} /></Flag>}
      {issue.claim && <Portrait name={issue.claim.crew} face={crew.find(({ name }) => name === issue.claim?.crew)?.portrait} size={20} />}
    </>
  )
}
