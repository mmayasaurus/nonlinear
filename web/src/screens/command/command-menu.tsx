import { useLayoutEffect, useRef, useState } from 'react'
import { setInteractionModality } from 'react-aria/useFocusVisible'
import { Flag, flagKind, FromOutside, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { capsFor } from '../../keys.ts'
import { Button, Lead } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Found } from '../../parts/found.tsx'
import { MOVES } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { MenuItem, MenuLines, MenuSection } from '../../parts/menu.tsx'
import { Title } from '../../parts/title.tsx'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { arrange, hasWords, marksFirst, mayChoose, stillTrue, type Command, type CommandGroup } from './commands.tsx'
import { lineAt, useSteadyPress } from './steady-press.ts'
import './command-menu.css'

export interface CommandMenuProps {
  isOpen: boolean
  onClose: () => void
  /** What this screen can do first, then what every screen can: `onIssue` or `onSeveral`, then
      `anywhere`. While the menu is open they stay as they were when it opened: a line that
      means something else by now goes, and none comes in. */
  groups: readonly CommandGroup[]
  /** What is typed, each time it changes, and '' when it opens. */
  onSearch: (typed: string) => void
  /** The issues that were found, and for which words. Those for other words are shown only
      as far as they fit what is typed now. */
  found: { words: string; issues: readonly IssueRow[] }
  crew: readonly CrewView[]
  onOpenIssue: (id: string) => void
  onSearchEverything: (words: string) => void
  onNewIssue: (title: string) => void
  onShortcuts: () => void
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
function Open({ onClose, groups, onSearch, found, crew, onOpenIssue, onSearchEverything, onNewIssue, onShortcuts }: CommandMenuProps) {
  const [typed, setTyped] = useState('')
  const [opened] = useState(groups)
  const box = useRef<HTMLDivElement>(null)
  /** An arrow or the pointer went somewhere since the last letter. */
  const [went, setWent] = useState(false)
  const pointer = useRef<{ x: number; y: number }>(undefined)
  /** The line that VoiceOver has just pressed, or a pointer. */
  const clicked = useRef<string>(undefined)
  // The pointer may rest on a line when this opens, and nobody chose that line. React Aria
  // marks what the pointer is on if the pointer was used last, and ⌘K is no key to it. From
  // here on it marks a line only once the pointer moves to it.
  useLayoutEffect(() => {
    setInteractionModality('keyboard')
  }, [])

  const words = typed.trim()
  const fits = ({ id, title }: IssueRow) => hasWords(`${id} ${title}`, words)
  const issues = words === '' ? [] : found.words.trim() === words ? found.issues : found.issues.filter(fits)
  const more: Command[] =
    words === ''
      ? []
      : [
          {
            id: 'search-everything', words: `Search everything for “${words}”`, icon: 'search',
            onDo: () => {
              onSearchEverything(words)
            },
          },
          {
            id: 'new-called', words: `New issue called “${words}”`, icon: 'write',
            onDo: () => {
              onNewIssue(words)
            },
          },
        ]
  const sections = arrange(stillTrue(opened, groups), issues, words, more)
  const lineOf = (id: string) => sections.flatMap(({ lines }) => lines).find((line) => line.id === id)
  // Until somebody goes somewhere, the first line is the one that Enter does, also when the
  // issues come a moment later and another line is the first. After that the mark stays
  // where it was put.
  const fresh = `${typed}\n${sections[0]?.lines[0]?.id ?? ''}`
  const [lines, setLines] = useState(fresh)
  if (!went && lines !== fresh) setLines(fresh)

  /** What a line does, if it is there now and not off. */
  const does = (id: string): (() => void) | undefined => {
    const line = lineOf(id)
    if (line?.issue) {
      const { issue } = line
      return () => {
        onOpenIssue(issue.id)
      }
    }
    return line?.command.off === undefined ? line?.command.onDo : undefined
  }
  const act = (id: string) => {
    const doIt = does(id)
    if (!doIt) return
    // First: what it does may open something else.
    onClose()
    doIt()
  }
  const { around, mayDo, isOn } = useSteadyPress((id) => does(id) !== undefined, act)
  const isMarked = (id: string) => box.current?.querySelector<HTMLElement>('[role=menuitem][data-focused]')?.dataset['key'] === id
  const choose = (id: string) => () => {
    const line = lineOf(id)
    if (!line || !mayDo(id)) return
    const how = { byPointer: isOn(id) || clicked.current === id, isMarked: isMarked(id), went }
    if (mayChoose(line, how)) act(id)
  }

  return (
    <div
      ref={box}
      className="command"
      {...around}
      onKeyDownCapture={({ key }) => {
        if (MOVES.includes(key)) setWent(true)
      }}
      onPointerMoveCapture={({ clientX: x, clientY: y }) => {
        // What comes to lie under a pointer that rests says so too, at the same place.
        const before = pointer.current
        pointer.current = { x, y }
        if (before && (before.x !== x || before.y !== y)) setWent(true)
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
        search="Find an issue, or say what to do"
        searchNote={<Keys press={['Esc']} />}
        filter={false}
        onSearch={(now) => {
          setTyped(now)
          setWent(false)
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
              <Keys press={['Enter']} /> Do it
            </span>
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
          </div>
        }
      >
        {sections.map(({ title, icon, isQuiet, lines }) => (
          <MenuSection key={title} {...(isQuiet ? { label: title } : { title, ...(icon && { icon }) })}>
            {lines.map(({ id, command: one, issue }) =>
              issue ? (
                <MenuItem
                  key={id}
                  id={id}
                  text={`${issue.id} ${issue.title}`}
                  icon={
                    <span className="command-lead">
                      <StatusMark kind={issue.status_kind} size={17} />
                    </span>
                  }
                  right={<About issue={issue} crew={crew} />}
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
                  icon={<span className="command-lead"><Lead icon={one.icon} size={17} /></span>}
                  off={one.off}
                  note={one.note}
                  right={one.id === 'search-everything' ? 'Comments, files, shared brain' : one.caps && <Keys press={one.caps} />}
                  onAction={choose(id)}
                >
                  {title === 'Not there?' ? one.words : <Found words={words}>{one.words}</Found>}
                </MenuItem>
              ),
            )}
          </MenuSection>
        ))}
      </MenuLines>
    </div>
  )
}

/** That somebody outside wrote it, the first flag, and who has it. */
function About({ issue: { flags: [flag], claim, outside }, crew }: { issue: IssueRow; crew: readonly CrewView[] }) {
  return (
    <>
      {outside && <FromOutside />}
      {flag !== undefined && <Flag kind={flagKind(flag)} />}
      {claim && <Portrait name={claim.crew} face={crew.find(({ name }) => name === claim.crew)?.portrait} size={20} />}
    </>
  )
}
