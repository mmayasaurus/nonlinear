import { use, useEffect, useEffectEvent, useId, useImperativeHandle, useLayoutEffect, useMemo, useReducer, useRef, useState, type FocusEvent, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { markdownSourceKey } from '@milkdown/kit/core'
import { NodeSelection, TextSelection } from '@milkdown/kit/prose/state'
import { isKeyFor } from '../../keys.ts'
import { isComposing } from '../composing.ts'
import { Icon } from '../../icons/icon.tsx'
import { Grip, statusKinds, StatusMark } from '../../icons/marks.tsx'
import '../after-drag.ts'
import { IconButton, MayBeOff } from '../button.tsx'
import { useLinks, webAddress } from '../link.tsx'
import { localLink, type PageHref, type Slot } from '../markdown.tsx'
import { issueId } from '../pieces.ts'
import { BlockMenu } from './block-menu.tsx'
import { addBelow, codeOff, insertLine, insertTable, isInTable, turnInto, type Kind } from './commands.ts'
import { fileIn, FilesAround } from './files.tsx'
import { FormatBar } from './format-bar.tsx'
import { fitting, InsertMenu, insertLines, moreLines, type InsertLine } from './insert-menu.tsx'
import { BlocksAround } from './blocks.ts'
import { Diagram } from './diagram.tsx'
import { insertDiagram, insertIssues, type LiveBlock } from './live-blocks.ts'
import { openPage, type Block, type OpenedPage } from './milkdown.ts'
import { PictureBar } from './picture-bar.tsx'
import { leavePicture, type PictureAttrs } from './pictures.ts'
import type { Named } from './signs.ts'
import { useGrip } from './grip.ts'
import { cellWithCursor, TableGrips } from './table-grips.tsx'
import { besides } from './uploads.ts'
import type { ChangedPlace } from '../changed.ts'
import type { Marks, Writes } from './page-text.tsx'

interface PageEditorProps extends Writes {
  text: string
  onText: (text: string) => void
  name: string
  slots: readonly Slot[]
  /** The lines of the slots count in this very text. */
  areLinesOurs: boolean
  /** What others changed. `stay`: somebody is writing, and the marks stay at their words. */
  marks?: Marks | undefined
  pages?: PageHref | undefined
  /** What stands there until the editor is ready. */
  children: ReactNode
  /** It couldn't be opened. */
  onFail: () => void
}

/** How the menu below the cursor came: with a / or with `[[`, or "Link to an issue" was chosen. */
interface Asking {
  for: 'block' | 'page' | 'issue'
  /** Where what was typed for it begins, with its sign. */
  from: number
  typed: string
}
const MOST_FOUND = 8
const icons = ['chevron', 'check', 'flag', 'pin', 'proof', 'film', 'docs', 'text', 'file', 'play', 'table'] as const

/** The text of a page, written where it is read. */
export default function PageEditor(props: PageEditorProps) {
  const { text, name, slots, areLinesOurs, marks, pages, children, pageNames = [], issues = [] } = props
  const root = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const drawn = useRef<HTMLDivElement>(null)
  const [hosts] = useState(() => new Map<string, HTMLElement>())
  const links = useLinks()
  const files = use(FilesAround)
  const Issues = use(BlocksAround)?.issues
  const field = props.field
  const short = field !== undefined
  const [blocks, setBlocks] = useState<readonly LiveBlock[]>([])
  const [waiting] = useState(() => new Map<string, HTMLElement>())
  /** Where the files go that have just been given. */
  const goTo = useRef<number>(undefined)
  const chooser = useRef<HTMLInputElement>(null)
  const caption = useRef<HTMLInputElement>(null)
  const [page, setPage] = useState<OpenedPage>()
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const listId = useId()

  // ---- What the text names ----

  const named = useMemo(() => [...new Set(text.match(issueId))], [text])
  const linked = useMemo(() => [...new Set([...text.matchAll(/\[\[([^[\]|#\n]{1,300})/g)].map(([, one = '']) => one.trim()))], [text])
  const issueOf = (id: string): Named | undefined => links?.issue(id)
  /** Written out, so that the text is only looked through again when something in it changed. */
  const filed = useMemo(() => [...new Set([...text.matchAll(/\/file\/(\d{1,16})/g)].map(([, id]) => Number(id)))], [text])
  const known = JSON.stringify([named.map(issueOf), linked.map((one) => pages?.(one)), filed.map((id) => files?.one(id))])

  // ---- What the editor asks and tells ----

  const [lineAt, markLine] = useState(0)
  const [isMore, showMore] = useState(false)
  /** Where Esc was pressed. There the menu stays shut until its sign is gone. */
  const [shut, setShut] = useState<number>()
  const [issueFrom, askIssue] = useState<number>()
  const [isPointing, setPointing] = useState(false)
  const [isBarShut, shutBar] = useState(false)
  const [hovered, hover] = useState<Block>()
  /** The cell of a table that the pointer is in, or the one whose grip is in use. */
  const [cell, setCell] = useState<HTMLElement>()
  const [isAtGrip, setAtGrip] = useState(false)
  /** The block whose menu is open. The focus is in the menu then, and the pointer may be anywhere. */
  const [changing, change] = useState<Block>()
  /** The menu of the bar is open, in the same way. */
  const [isTurning, setTurning] = useState(false)
  /** Counts how often the cursor has left a piece that kept others waiting. */
  const [freed, free] = useReducer((n: number) => n + 1, 0)

  /** The text or one of its buttons has the focus. */
  const isHere = page !== undefined && (page.view.hasFocus() || [...(box?.querySelectorAll('.page-format, .page-tools, .page-table-grip') ?? [])].some((one) => one.contains(document.activeElement)))
  const isBusy = isHere || isTurning || isAtGrip || changing !== undefined
  const asking = page && isHere ? askingIn(page, issueFrom) : undefined
  const matches = asking === undefined || !page ? [] : linesFor(asking, { isMore, pageNames, issues, state: page.view.state, short: !!field })
  const lines = asking?.for === 'block' ? matches : matches.slice(0, MOST_FOUND)
  const isAsking = asking !== undefined && asking.from !== shut && (asking.for !== 'block' || lines.length > 0)
  const at = Math.min(lineAt, lines.length - 1)
  const chosen = page?.view.state.selection
  const withBar = page !== undefined && (isHere || isTurning) && !isPointing && !isBarShut && !isAsking && chosen instanceof TextSelection && !chosen.empty && !chosen.$from.parent.type.spec.code
  const picture = page && (isHere || isTurning) && !isBarShut && chosen instanceof NodeSelection && chosen.node.type.name === 'image' ? (chosen.node.attrs as PictureAttrs) : undefined

  const choose = (isPicture: boolean) => {
    if (files?.refuse) {
      files.refuse()
      return
    }
    if (!chooser.current) return
    // Else the same file again would be no change, and nothing would happen.
    chooser.current.value = ''
    chooser.current.accept = isPicture ? 'image/*' : ''
    chooser.current.click()
  }
  const pick = (line: InsertLine) => {
    if (!page || !asking) return
    if (line === moreLines) {
      showMore(true)
      return
    }
    const { view } = page
    const { tr, selection: { from: end } } = view.state
    markLine(0)
    if (asking.for !== 'block') {
      const words = asking.for === 'page' ? `[[${line.words}]]` : line.id
      const isClosed = asking.for === 'page' && view.state.doc.textBetween(end, Math.min(end + 2, view.state.selection.$from.end())) === ']]'
      view.dispatch(tr.insertText(`${words} `, asking.from, isClosed ? end + 2 : end).scrollIntoView())
      askIssue(undefined)
    } else {
      view.dispatch(line.id === 'page' ? tr.insertText('[[', asking.from, end) : tr.delete(asking.from, end))
      if (line.id === 'issue') askIssue(asking.from)
      else if (line.id === 'picture' || line.id === 'file') choose(line.id === 'picture')
      else if (line.id === 'table') page.run(insertTable)
      else if (line.id === 'diagram') page.run(insertDiagram)
      else if (line.id === 'issues') page.run(insertIssues)
      else if (line.id === 'line') page.run(insertLine)
      else if (line.id !== 'page') page.run(turnInto(line.id as Kind))
    }
    view.focus()
  }

  const filesNow = useEffectEvent(() => files)
  const attach = (from: DataTransfer | readonly File[], at: number, isPasted: boolean) => {
    goTo.current = at
    return files?.attach?.(from, isPasted) !== undefined
  }
  const onFiles = useEffectEvent(attach)
  const onIssue = useEffectEvent(issueOf)
  const onPage = useEffectEvent((one: string) => pages?.(one))
  const onText = useEffectEvent(props.onText)
  const onHold = useEffectEvent(props.onHold)
  const onFail = useEffectEvent(props.onFail)
  const follow = (to: string, isOurs: boolean) => {
    if (isOurs || localLink(to, false)) props.onGo(to)
    else {
      const address = webAddress(to)
      if (address) links?.openLink(address.href)
    }
  }
  const onLink = useEffectEvent(follow)
  const onPictureKey = (event: KeyboardEvent): boolean => {
    if (event.key !== 'Enter' || !picture || !caption.current) return false
    event.preventDefault()
    caption.current.focus()
    return true
  }
  const onMove = useEffectEvent((isOwn: boolean, onlyMoved: boolean) => {
    const now = page?.view.state.selection.from ?? 0
    // What others write brings no bar back that somebody has closed.
    if (isOwn) shutBar(false)
    if (shut !== undefined && now <= shut) setShut(undefined)
    // Moving over words already on the page mustn't make them part of the issue search.
    if (issueFrom !== undefined && (!isOwn || onlyMoved || now < issueFrom || issueFrom < (page?.view.state.selection.$from.start() ?? 0))) askIssue(undefined)
    if (!asking) showMore(false)
    redraw()
  })
  const sourceBlocks = (editor: OpenedPage) => {
    const { state } = editor.view
    const source = markdownSourceKey.getState(state)?.current
    return source?.source === text && source.doc.childCount === state.doc.childCount ? source.blocks : undefined
  }
  useImperativeHandle(page && props.blockAt, () => (offset: number) => {
    if (!page) return
    const index = sourceBlocks(page)?.findIndex((block) => block !== null && block.to > offset)
    if (index === undefined || index < 0) return
    const { view } = page
    let pos = 0
    for (let i = 0; i < index; i++) pos += view.state.doc.child(i).nodeSize
    const dom = view.nodeDOM(pos)
    return dom instanceof HTMLElement ? dom : undefined
  })
  const leaveNote = () => {
    if (!props.onNote || !page) return false
    const { state } = page.view
    const { selection } = state
    if (!(selection instanceof TextSelection) || selection.empty) return false
    const quote = state.doc.textBetween(selection.from, selection.to, '\n').trim()
    if (!quote) return false
    const ranges = sourceBlocks(page)
    const first = ranges?.[selection.$from.index(0)]
    const last = ranges?.[selection.$to.index(0)]
    props.onNote(quote, first && last ? { from: first.from, to: last.to } : undefined)
    return true
  }
  const onKey = useEffectEvent((event: KeyboardEvent): boolean => {
    // The enclosing form sends the draft with ⌘Enter, even in a checklist.
    if (field && event.metaKey && event.key === 'Enter') return true
    if (event.metaKey || event.ctrlKey || event.altKey) return false
    if (event.key === 'Escape' && (withBar || picture)) {
      // Only the bar goes, and not the page.
      if (picture) page?.run(leavePicture)
      shutBar(true)
      event.stopPropagation()
      return true
    }
    if (!isAsking) return onPictureKey(event)
    const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    const line = lines[at]
    if (by !== 0 && line) markLine((at + by + lines.length) % lines.length)
    else if ((event.key === 'Enter' || event.key === 'Tab') && line) pick(line)
    else if (event.key === 'Escape') {
      askIssue(undefined)
      setShut(asking.from)
    } else {
      // Whatever is typed on finds other lines.
      if (event.key.length === 1 || event.key === 'Backspace') markLine(0)
      return false
    }
    event.preventDefault()
    event.stopPropagation()
    return true
  })

  const first = useRef({ text, name, field, live: { diagram: !short, issues: !!Issues } })
  useEffect(() => {
    const { current: into } = root
    if (!into) return
    let opened: OpenedPage | undefined
    let isGone = false
    const close = () => {
      opened?.close().catch(() => {
        // It is off the page already. Nothing of it can be used or seen any more.
      })
    }
    openPage(into, first.current.text, {
      label: first.current.field ? first.current.name : `${first.current.name}, the text`,
      hint: first.current.field?.hint ?? 'Start writing or press / for headings, lists, or pictures',
      known: {
        issue: (id) => onIssue(id),
        page: (one) => onPage(one),
        file: (id) => filesNow()?.one(id),
        icon: (one) => drawn.current?.querySelector(`[data-icon="${one}"] > svg`)?.cloneNode(true),
      },
      files: () => filesNow(),
      onFiles: (data, at, isPasted) => onFiles(data, at, isPasted),
      live: first.current.live,
      onBlocks: (all) => { if (!isGone) setBlocks(all) },
      onText: (now) => { onText(now) },
      onMove: (isOwn, onlyMoved) => { onMove(isOwn, onlyMoved) },
      onFree: free,
      onKey: (event) => onKey(event),
      onLink: (to, isOurs) => { onLink(to, isOurs) },
    }).then(
      (now) => {
        opened = now
        if (isGone) close()
        else setPage(now)
      },
      () => { if (!isGone) onFail() },
    )
    return () => {
      isGone = true
      close()
    }
  }, [])

  // ---- What others write ----

  useLayoutEffect(() => {
    if (!page) return
    const has = page.show(text, isBusy, !!first.current.field)
    // The piece at the cursor waits. So what is written next goes on from what is shown. Once the
    // cursor has left it, or a menu for it is closed, this is asked again.
    onHold(has === text ? undefined : has)
  }, [page, text, isBusy, freed])
  useLayoutEffect(() => {
    if (!page || !first.current.field) return
    const { view } = page
    view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)))
    first.current.field.opened(view.dom)
  }, [page])
  useImperativeHandle(page && field?.focusRef, () => (where?: 'after quote') => {
    if (!page) return
    if (where === 'after quote') goToEnd(page)
    else page.view.focus()
  }, [page])
  useEffect(() => {
    page?.lookAgain()
  }, [page, known, files?.load])
  const places = JSON.stringify(slots.map(({ key, line, now }) => ({ key, line, now })))
  useLayoutEffect(() => {
    if (!page) return
    const all = JSON.parse(places) as Omit<Slot, 'show'>[]
    page.place(all.flatMap((one) => {
      const dom = hosts.get(one.key)
      return dom ? [{ ...one, dom }] : []
    }), areLinesOurs ? text : null)
  }, [page, places, areLinesOurs, text, hosts])

  const marked = marks === 'stay' ? marks : JSON.stringify(marks ?? [])
  useLayoutEffect(() => {
    if (page && marked !== 'stay') page.mark(JSON.parse(marked) as ChangedPlace[], areLinesOurs ? text : null)
  }, [page, marked, areLinesOurs, text, freed])

  // ---- Files on their way ----

  const going = JSON.stringify(files?.going ?? [])
  useLayoutEffect(() => {
    if (!page) return
    page.wait((JSON.parse(going) as string[]).flatMap((key) => {
      const dom = waiting.get(key)
      return dom ? [{ key, dom }] : []
    }), goTo.current)
    goTo.current = undefined
  }, [page, going, waiting])
  const onLanded = files?.onLanded
  useEffect(() => (page ? onLanded?.((key, file) => page.land(key, file)) : undefined), [page, onLanded])

  // ---- The menu below the cursor ----

  const markedId = isAsking && lines[at] ? `${listId}-${String(at)}` : undefined
  useEffect(() => {
    page?.says({
      'aria-label': short ? name : `${name}, the text`,
      ...(markedId !== undefined && { 'aria-autocomplete': 'list', 'aria-controls': listId, 'aria-activedescendant': markedId }),
    })
  }, [page, name, listId, markedId, short])

  // ---- Who writes ----

  const isOurs = (one: EventTarget | null) => one instanceof Element && box?.contains(one) === true && one.closest('.markdown-slot') === null
  const onFocus = ({ target, relatedTarget }: FocusEvent) => {
    if (!isOurs(target)) return
    if (!isOurs(relatedTarget)) props.onCome(relatedTarget)
    redraw()
  }
  const onBlur = ({ target, relatedTarget }: FocusEvent) => {
    if (!isOurs(target) || isOurs(relatedTarget)) return
    askIssue(undefined)
    // A menu of ours has the focus now, and it is for what is chosen in the text.
    if (!isTurning && !isAtGrip && !changing) props.onLeave(relatedTarget)
    redraw()
  }
  const onPointerMove = ({ clientY, pointerType, buttons, target }: PointerEvent) => {
    if (pointerType === 'touch' || buttons !== 0) return
    // On the way to a grip the pointer leaves the cell.
    const inCell = target instanceof Element && !target.closest('.page-table-grip') ? (target.closest<HTMLElement>('.page-write :is(td, th)') ?? undefined) : cell
    if (!isAtGrip && inCell !== cell) setCell(inCell)
    const now = page?.blockAt(clientY)
    if (now && (now.pos !== hovered?.pos || now.dom !== hovered.dom)) hover(now)
  }
  useEffect(() => {
    if (!isPointing) return
    const listening = new AbortController()
    for (const end of ['pointerup', 'pointercancel', 'dragend']) window.addEventListener(end, () => { setPointing(false) }, { signal: listening.signal, capture: true })
    return () => { listening.abort() }
  }, [isPointing])

  // Where the pointer is comes first. Others write above it meanwhile, so where it begins is asked
  // anew each time. One that has gone has no buttons any more.
  const own = (one: Block | undefined) => (one?.dom.isConnected ? page?.blockIn(one.dom) : undefined)
  const block = own(changing) ?? own(hovered) ?? (isHere ? page.blockWithCursor() : undefined)
  const inTable = (cell?.isConnected ? cell : undefined) ?? (isHere ? cellWithCursor(page) : undefined)
  const back = () => {
    shutBar(true)
    page?.view.focus()
  }
  const grip = useGrip((isOpen) => {
    change(isOpen ? block : undefined)
    if (!isOpen || !block || !page) return
    page.run(({ doc, tr, selection }, dispatch) => {
      const { pos } = block
      const end = pos + (doc.nodeAt(pos)?.nodeSize ?? 0)
      if (selection.from < pos || selection.to > end) dispatch?.(tr.setSelection(doc.nodeAt(pos)?.isAtom ? NodeSelection.create(doc, pos) : TextSelection.near(doc.resolve(pos + 1))))
      return true
    })
  })
  return (
    <>
      {!page && children}
      <div
        ref={setBox}
        hidden={!page}
        className="page-editor"
        data-menu={isTurning || isAtGrip || undefined}
        onKeyDownCapture={(event) => {
          if (event.target !== page?.view.dom || isComposing(event) || !isKeyFor('page-note', event)) return
          if (leaveNote()) {
            event.preventDefault()
            event.stopPropagation()
          }
        }}
        onFocus={onFocus}
        onBlur={onBlur}
        onPointerMove={onPointerMove}
        onPointerLeave={() => {
          hover(undefined)
          if (!isAtGrip) setCell(undefined)
        }}
        onPointerDown={({ target }) => { if (page && target instanceof globalThis.Node && page.view.dom.contains(target)) setPointing(true) }}
      >
        <div ref={root} />
        {page && (
          <div
            className="page-end"
            // Below the last block, where a page goes on.
            onMouseDown={(event) => {
              event.preventDefault()
              goToEnd(page)
            }}
          />
        )}
        {page && !field && block && (
          <div
            className="page-tools"
            style={{ top: topOf(block, box) }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return
              event.preventDefault()
              event.stopPropagation()
              page.view.focus()
            }}
          >
            <IconButton
              icon="plus"
              size={26}
              iconSize={16}
              label="Add a block below"
              onPress={() => {
                page.run(addBelow(block.pos))
                page.run(({ tr }, dispatch) => {
                  dispatch?.(tr.insertText('/'))
                  return true
                })
                hover(undefined)
                page.view.focus()
              }}
            />
            {/* The button itself stays one for the keys: what is dragged is what stands around it. */}
            <span draggable onPointerDownCapture={grip.onPointerDownCapture} onDragStart={(event) => { page.drag(block, event.nativeEvent) }}>
              <BlockMenu
                page={page}
                pos={block.pos}
                isOpen={changing !== undefined && block.dom === changing.dom}
                onOpenChange={grip.onOpenChange}
                onDone={() => {
                  hover(undefined)
                  page.view.focus()
                }}
                button={<MayBeOff className="icon-button page-grip" aria-label="Change or move this block"><Grip /></MayBeOff>}
              />
            </span>
          </div>
        )}
        {page && box && inTable && <TableGrips page={page} cell={inTable} box={box} onBusy={setAtGrip} onDone={() => { page.view.focus() }} />}
        {withBar && <FormatBar page={page} at={aboveOf(page, box, props.onNote ? 424 : 372)} onTurning={setTurning} onDone={back} {...(props.onNote && { onNote: leaveNote })} />}
        {picture && page && (
          <PictureBar
            // Another size is the same picture.
            key={picture.src.split('#')[0]}
            page={page}
            picture={picture}
            isShown={fileIn(picture.src) !== undefined || page.far.has(picture.src)}
            at={aboveOf(page, box)}
            caption={caption}
            onOpen={(to) => { follow(to, false) }}
            onFar={async (url) => {
              if (!files) return
              page.far.set(picture.src, await files.loadFar(url))
              page.lookAgain()
              redraw()
            }}
            onTurning={setTurning}
            onDone={() => { page.run(leavePicture); page.view.focus() }}
          />
        )}
        <FileTrigger ref={chooser} allowsMultiple onSelect={(those) => { if (page && those && those.length > 0) attach([...those], besides(page.view.state.selection.$from), false) }} />
        {isAsking && page && (
          <InsertMenu
            id={listId}
            label={asking.for === 'block' ? 'Insert' : asking.for === 'page' ? 'Pages' : 'Issues'}
            lines={lines}
            total={matches.length}
            marked={at}
            onPick={pick}
            at={belowOf(page, asking.from, box)}
          />
        )}
      </div>
      {/* The editor draws copies of these: it is no part of React. */}
      <div ref={drawn} hidden>
        {icons.map((one) => <span key={one} data-icon={one}><Icon name={one} size={one === 'check' || one === 'chevron' ? 14 : 18} /></span>)}
        {statusKinds.map((kind) => <span key={kind} data-icon={`status-${kind}`}><StatusMark kind={kind} size={16} silent /></span>)}
      </div>
      {page && blocks.map(({ key, diagram, dom, text: lines, onText: set }) => createPortal(diagram && !short ? <Diagram text={lines} onText={set} /> : !diagram && Issues ? <Issues text={lines} onText={set} /> : <pre><code>{lines}</code></pre>, dom, key))}
      {page && files?.going?.map((key) => <Hosted key={key} name={key} hosts={waiting}>{files.show?.(key)}</Hosted>)}
      {page && slots.map(({ key, show }) => <Hosted key={key} name={key} hosts={hosts}>{show}</Hosted>)}
    </>
  )
}

/** What the page puts between the blocks. The editor moves its place, and React draws what is in it. */
function Hosted({ name, hosts, children }: { name: string; hosts: Map<string, HTMLElement>; children: ReactNode }) {
  const [dom] = useState(() => {
    const made = document.createElement('div')
    made.className = 'markdown-slot'
    made.contentEditable = 'false'
    return made
  })
  useLayoutEffect(() => {
    hosts.set(name, dom)
    return () => { hosts.delete(name) }
  }, [hosts, name, dom])
  return createPortal(children, dom)
}

/** What is being typed for a menu, right before the cursor. */
function askingIn({ view }: OpenedPage, issueFrom: number | undefined): Asking | undefined {
  const { selection: { $from, empty }, doc } = view.state
  if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return undefined
  if (issueFrom !== undefined && issueFrom >= $from.start() && issueFrom <= $from.pos) return { for: 'issue', from: issueFrom, typed: doc.textBetween(issueFrom, $from.pos) }
  const before = $from.parent.textBetween(0, $from.parentOffset, '\n', '\n')
  const slash = /(?:^|\s)\/((?:[\p{L}\d][\p{L}\d ]{0,30})?)$/u.exec(before)?.[1]
  if (slash !== undefined) return { for: 'block', from: $from.pos - slash.length - 1, typed: slash }
  const page = /\[\[([^[\]\n|#]{0,100})$/.exec(before)?.[1]
  return page === undefined ? undefined : { for: 'page', from: $from.pos - page.length - 2, typed: page }
}

function linesFor({ for: what, typed }: Asking, { isMore, pageNames, issues, state, short }: { short: boolean; isMore: boolean; pageNames: readonly string[]; issues: readonly { id: string; title: string }[]; state: OpenedPage['view']['state'] }): readonly InsertLine[] {
  if (what === 'block') {
    // In a cell there is only room for words.
    const inTable = isInTable(state)
    const offered = short ? insertLines.filter(({ group, id }) => group !== 'Insert' && id !== 'diagram') : insertLines
    const all = inTable ? offered.filter(({ id, group }) => group === 'Insert' && id !== 'issues') : codeOff(state) ? offered.filter(({ id }) => id !== 'code') : offered
    if (typed !== '' || isMore || inTable) return fitting(typed, all)
    return [...all.filter(({ group }) => group !== 'More'), moreLines]
  }
  const found: readonly InsertLine[] =
    what === 'page'
      ? pageNames.map((words) => ({ id: words, words, icon: 'docs', group: 'Insert' }))
      : issues.map(({ id, title }) => ({ id, words: id, also: `${title} ${id.split('-')[1] ?? ''}`, note: title, icon: 'link', group: 'Insert' }))
  return fitting(typed, found)
}

/** The cursor goes to the end of the page, in a paragraph of its own. */
function goToEnd({ view }: OpenedPage) {
  const { tr, doc, schema } = view.state
  const last = doc.lastChild
  const { paragraph } = schema.nodes
  if (paragraph && !(last?.type === paragraph && last.childCount === 0)) tr.insert(doc.content.size, paragraph.create())
  view.dispatch(tr.setSelection(TextSelection.atEnd(tr.doc)).scrollIntoView())
  view.focus()
}

const topOf = ({ dom }: Block, box: HTMLElement | null) => {
  const { top, height } = dom.getBoundingClientRect()
  // Beside the first line, as high as one of a text is at most.
  const line = Math.min(height, parseFloat(getComputedStyle(dom.querySelector('p') ?? dom).lineHeight) || height)
  return top - (box?.getBoundingClientRect().top ?? 0) + (line - 26) / 2
}
const MENU = 348
function belowOf({ view }: OpenedPage, from: number, box: HTMLElement | null) {
  const { left, bottom } = view.coordsAtPos(Math.min(from, view.state.doc.content.size))
  const around = box?.getBoundingClientRect()
  return { left: Math.max(0, Math.min(left - (around?.left ?? 0), (around?.width ?? MENU) - MENU)), top: bottom - (around?.top ?? 0) + 6 }
}
function aboveOf({ view }: OpenedPage, box: HTMLElement | null, width = 372) {
  const { from, to } = view.state.selection
  const [start, end] = [view.coordsAtPos(from), view.coordsAtPos(to)]
  const around = box?.getBoundingClientRect()
  const left = Math.min(start.left, end.left) - (around?.left ?? 0)
  return { left: Math.max(0, Math.min(left, (around?.width ?? width) - width)), top: start.top - (around?.top ?? 0) - 50 }
}
