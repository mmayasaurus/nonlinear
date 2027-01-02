import { useAskOpinions } from '../opinions/asking.ts'
import { MenuItem } from '../../parts/actions/offer.tsx'
import { Actions } from '../../parts/actions/actions.tsx'
import { useEffect, useEffectEvent, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react'
import { Button } from 'react-aria-components/Button'
import { Collection } from 'react-aria-components/Collection'
import { DropIndicator } from 'react-aria-components/useDragAndDrop'
import { Tree, TreeItem, TreeItemContent } from 'react-aria-components/Tree'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Icon } from '../../icons/icon.tsx'
import { Grip } from '../../icons/marks.tsx'
import { useDragList } from '../../parts/drag.ts'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import { pageHref } from '../find/leads.ts'
import { plainName } from '../files/kinds.ts'
import { fileIcon } from '../files/said.tsx'
import type { PageLine, ProjectFile } from './made-of.ts'
import { landsAt, oneStep, type PlaceOfPage } from './moving.ts'
import { fromTop, type Branch } from './tree.ts'

export interface PageTreeRef {
  /** Gives the focus to a page or to the wiki home, wherever it stands by then, and doesn't open it. */
  focusOn: (page: number | 'home') => void
}

export interface PageTreeProps {
  /** Beside these the list has what belongs to all pages of a project. In Docs it is called differently. */
  homeName: string
  homeHref?: string | undefined
  isHome: boolean
  onHome: () => void
  tree: readonly Branch[]
  /** The pages that only the owner sees. They stand below the others, under a title of their own. */
  own: readonly Branch[]
  /** What is attached to the issues of the project. The newest first. */
  files: readonly ProjectFile[]
  onFile: (file: ProjectFile) => void
  open: number | null
  onOpen: (page: number) => void
  /** What is folded: the number of a page, or the name of a section. */
  folded: readonly string[]
  onFold: (folded: string[]) => void
  /** Whether whoever sits here took this page away, and not an agent. */
  isOwn: (page: number) => boolean
  /** All pages, whoever sees them, and how they lie in each other. */
  pages: readonly PageLine[]
  whole: readonly Branch[]
  /** Puts a page somewhere else. Without it, none can be moved. */
  onMove?: ((page: number, to: PlaceOfPage) => Promise<void>) | undefined
  off?: string | undefined
  ref?: Ref<PageTreeRef>
}

/** From here on a page stands no further to the right, or there would be no room for its name.
    VoiceOver still says how deep it lies. */
const DEEPEST = 6

const HOME = 'home'
const PAGE = 'application/x-nonlinear-page'
type Line = PageItem | FileItem
interface PageItem { id: number; page: PageLine; inside: readonly Branch[] }
interface FileItem { id: string; file: ProjectFile }
interface Section { id: string; title: string; items: readonly Line[] }
type Top = Section | { id: typeof HOME }

const isDue = ({ checked }: PageLine) => checked !== 'no' && 'due' in checked

/** The page itself and all below it that can be seen, from top to bottom. */
const inSight = (lines: readonly Line[], folded: ReadonlySet<string>): string[] =>
  lines.flatMap((line) => [String(line.id), ...('inside' in line && !folded.has(String(line.id)) ? inSight(line.inside, folded) : [])])

/** What lies around a page: the pages above it, and the section. */
function linesAbove(sections: readonly Section[], page: number): string[] {
  const within = (lines: readonly Line[]): string[] | undefined => {
    for (const line of lines) {
      if (!('page' in line)) continue
      if (line.id === page) return []
      const below = within(line.inside)
      if (below) return [String(line.id), ...below]
    }
    return undefined
  }
  for (const { id, items } of sections) {
    const found = within(items)
    if (found) return [id, ...found]
  }
  return []
}

/** The list at the left: the way to all pages together, the pages as they lie in each other, and the
    files of the project. Tab stops at it once, the arrow keys go from line to line, and to the right
    and left they unfold and fold. Enter opens a line. It draws only what is in sight, so it can have
    thousands of pages. */
export function PageTree({ homeName, homeHref, isHome, onHome, tree, own, files, onFile, open, onOpen, folded: foldedNow, onFold, isOwn, pages, whole, onMove, off, ref }: PageTreeProps) {
  const box = useRef<HTMLDivElement>(null)
  const folded = useMemo(() => new Set(foldedNow), [foldedNow])
  const sections = useMemo(() => [
    { id: 'pages', title: 'Pages', items: tree },
    { id: 'only me', title: 'Only me', items: own },
    { id: 'files', title: 'Files', items: files.map((file) => ({ id: `file ${String(file.id)}`, file })) },
  ].filter(({ items }) => items.length > 0), [tree, own, files])
  const { shown, all, unfolded } = useMemo(() => {
    const parents = [...fromTop(tree), ...fromTop(own)].flatMap(({ parent }) => (parent === null ? [] : [parent]))
    return {
      shown: [{ id: 'pages', keys: [HOME, ...sections.flatMap(({ id, items }) => [id, ...(folded.has(id) ? [] : inSight(items, folded))])] }],
      all: new Set(sections.flatMap(({ items }) => inSight(items, new Set()))),
      unfolded: [...sections.map(({ id }) => id), ...new Set(parents)].filter((id) => !folded.has(String(id))),
    }
  }, [sections, tree, own, folded])
  const ask = useAskOpinions()
  const lines = useMemo<readonly Top[]>(() => [{ id: HOME }, ...sections], [sections])

  // Folding takes lines out of sight that are all still there, and that is nobody else's doing.
  const before = useRef({ all, folded })
  /** What was moved here, until the list has it in its new place. */
  const moved = useRef(new Set<number>())
  const [says, setSays] = useState('')
  const canMove = onMove !== undefined && off === undefined
  const { focusOn } = useLines({
    around: box,
    shown,
    isOwn: (key) => isOwn(Number(key)) || moved.current.has(Number(key)) || (before.current.folded !== folded && all.has(key) && before.current.all.has(key)),
  })
  useLayoutEffect(() => {
    before.current = { all, folded }
  })
  useLayoutEffect(() => { moved.current.clear() }, [pages])

  const unfold = (keys: readonly string[]) => {
    if (keys.some((key) => folded.has(key))) onFold(foldedNow.filter((key) => !keys.includes(key)))
  }
  useImperativeHandle(ref, () => ({
    focusOn: (page) => {
      if (page !== HOME) unfold(linesAbove(sections, page))
      focusOn(String(page))
    },
  }))
  // Whoever opens a page sees where it lies, also if an agent puts it somewhere else.
  const above = open === null ? '' : JSON.stringify(linesAbove(sections, open))
  const show = useEffectEvent(() => {
    if (above !== '') unfold(JSON.parse(above) as string[])
  })
  useEffect(() => {
    show()
  }, [open, above])

  const nameOf = (id: number) => pages.find((page) => page.id === id)?.name ?? 'The page'
  const move = (page: number, to: PlaceOfPage | undefined) => {
    if (!to || !onMove || off !== undefined) return
    moved.current.add(page)
    onMove(page, to).then(() => {
      if (to.parent !== null) unfold([...linesAbove(sections, to.parent), String(to.parent)])
      focusOn(String(page))
      const above = to.above === null ? undefined : nameOf(to.above)
      setSays(`“${nameOf(page)}” is ${above === undefined ? 'last' : `above “${above}”`}${to.parent === null ? '' : ` inside “${nameOf(to.parent)}”`} now`)
    }, () => {
      // The window says why.
      moved.current.delete(page)
    })
  }
  /** The page that is dragged. Nobody else's list knows it, so it comes along in what is dragged, too. */
  const held = useRef<number>(undefined)
  const { dragAndDropHooks } = useDragList({
    isDisabled: !canMove,
    getItems: (keys) => [...keys].filter((key) => typeof key === 'number').map((key) => ({ [PAGE]: String(key), 'text/plain': nameOf(key) })),
    acceptedDragTypes: [PAGE],
    getAllowedDropOperations: () => ['move'],
    onDragStart: ({ keys: [key] }) => { held.current = Number(key) },
    onDragEnd: () => { held.current = undefined },
    getDropOperation: (target) =>
      target.type === 'item' && held.current !== undefined && landsAt(pages, whole, held.current, { key: Number(target.key), dropPosition: target.dropPosition }) ? 'move' : 'cancel',
    onDrop: ({ target, items: [item] }) => {
      if (target.type !== 'item' || item?.kind !== 'text') return
      const { key, dropPosition } = target
      item.getText(PAGE).then((id) => { move(Number(id), landsAt(pages, whole, Number(id), { key: Number(key), dropPosition })) }, () => undefined)
    },
    renderDropIndicator: (target) => <DropIndicator target={target} className="docs-between" />,
    renderDragPreview: (items) => <span className="docs-held">{items[0]?.['text/plain']}</span>,
  })

  const toggle = (id: string) => {
    onFold(folded.has(id) ? foldedNow.filter((one) => one !== id) : [...foldedNow, id])
  }
  /** `hasMore`: something can be unfolded below it. All others keep the room of its sign. */
  const chevron = (hasMore: boolean) => hasMore ? (
    <Button slot="chevron" className="docs-line-fold"><Icon name="chevron" size={12} color="mut" /></Button>
  ) : <span className="docs-line-fold" />
  const indent = ({ level }: { level: number }) => ({ paddingLeft: 3 + 18 * Math.min(level - 2, DEEPEST) })
  const drawLine = (line: Line) => 'file' in line ? (
    <TreeItem id={line.id} textValue={`${plainName(line.file.name)}, on ${line.file.issue}`} className="docs-line" style={indent}>
      <TreeItemContent>
        {chevron(false)}
        <Icon name={fileIcon(line.file.name)} />
        <span className="docs-line-name"><Title>{plainName(line.file.name)}</Title></span>
      </TreeItemContent>
    </TreeItem>
  ) : (
    <TreeItem
      id={line.id}
      data-actions data-tab-href={pageHref(line.page)}
      textValue={isDue(line.page) ? `${line.page.name}, needs a fresh look` : line.page.name}
      hasChildItems={line.inside.length > 0}
      className="docs-line"
      style={indent}
      // `TreeItem` has no word for the page that is open. Its own way for more attributes is this.
      render={(made) => <div {...made} {...(line.id === open && { 'aria-current': 'page' })} />}
    >
      <TreeItemContent>
        {({ isDropTarget, isHovered, isFocusVisibleWithin }) => (
          <>
        {chevron(line.inside.length > 0)}
        <Icon name="file" />
        <span className="docs-line-name">
          <Title>{line.page.name}</Title>
        </span>
        <Actions name={line.page.name} href={pageHref(line.page)}>
          {ask && <MenuItem icon="comment" off={off} onAction={() => {
            const { id, project, name } = line.page
            ask({ idea: name, project, source: { page: { id, project } } })
          }}>Ask for opinions…</MenuItem>}
        </Actions>
        {isDue(line.page) && <span className="docs-line-due">Recheck</span>}
        {line.inside.length > 0 && folded.has(String(line.id)) && <span className="docs-line-count" aria-hidden="true">{fromTop(line.inside).length}</span>}
        {/* It takes no room before somebody points at the line, or a name would be cut for it. */}
        {canMove && <Button slot="drag" className={isHovered || isFocusVisibleWithin ? 'docs-line-grip' : 'unseen'} aria-label={`Move ${line.page.name}`}><Grip /></Button>}
        {isDropTarget && <span className="docs-into" aria-hidden="true">Inside {line.page.name}</span>}
          </>
        )}
      </TreeItemContent>
      <Collection items={line.inside} dependencies={[open, folded, canMove]}>
        {drawLine}
      </Collection>
    </TreeItem>
  )
  const draw = (line: Top) => 'items' in line ? (
    <TreeItem id={line.id} textValue={line.title} hasChildItems className="docs-tree-title">
      <TreeItemContent>
        <Words>{line.title}</Words>
        {chevron(true)}
      </TreeItemContent>
      <Collection items={line.items} dependencies={[open, folded, canMove]}>
        {drawLine}
      </Collection>
    </TreeItem>
  ) : (
    <TreeItem
      id={HOME} data-actions={homeHref ? true : undefined}
      textValue={homeName}
      className="docs-line docs-line-home"
      render={(made) => <div {...made} {...(isHome && { 'aria-current': 'page' })} />}
    >
      <TreeItemContent>
        <Icon name="home" />
        <span className="docs-line-name"><Words>{homeName}</Words></span>
        {homeHref && <Actions name={homeName} href={homeHref} />}
      </TreeItemContent>
    </TreeItem>
  )
  return (
    <div
      ref={box}
      className="docs-tree-around"
      onKeyDownCapture={(event) => {
        if (!event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
        const page = event.target instanceof Element ? Number(event.target.closest<HTMLElement>('[role=row]')?.dataset['key']) : NaN
        if (!Number.isInteger(page)) return
        event.preventDefault()
        event.stopPropagation()
        move(page, oneStep(pages, page, event.key === 'ArrowUp' ? -1 : 1))
      }}
    >
      <p role="status" className="unseen">{says}</p>
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 32, padding: 10 }} shouldObserveItemSize>
        <Tree
          {...lettersAreShortcuts}
          aria-label="Pages"
          className="docs-tree"
          data-place="pages"
          items={lines}
          dependencies={[open, folded, isHome, homeName, homeHref, canMove]}
          dragAndDropHooks={dragAndDropHooks}
          expandedKeys={unfolded}
          onExpandedChange={(keys) => {
            const next = new Set([...keys].map(String))
            const wasOpen = new Set(unfolded.map(String))
            const others = foldedNow.filter((id) => !next.has(id))
            onFold([...others, ...[...wasOpen].filter((id) => !next.has(id))])
          }}
          onAction={(key) => {
            if (key === HOME) onHome()
            else if (typeof key === 'number') onOpen(key)
            else {
              const file = files.find(({ id }) => key === `file ${String(id)}`)
              if (file) onFile(file)
              else toggle(key)
            }
          }}
        >
          {draw}
        </Tree>
      </Virtualizer>
    </div>
  )
}
