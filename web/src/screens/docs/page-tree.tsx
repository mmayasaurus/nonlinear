import { useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { Collection } from 'react-aria-components/Collection'
import { Tree, TreeItem, TreeItemContent } from 'react-aria-components/Tree'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Icon } from '../../icons/icon.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import type { PageLine } from './made-of.ts'
import { fromTop, type Branch } from './tree.ts'

export interface PageTreeRef {
  /** Gives the focus to a page, wherever it stands by then, and doesn't open it. */
  focusOn: (page: number) => void
}

interface PageTreeProps {
  tree: readonly Branch[]
  /** The pages that only the owner sees. They stand below the others, under a title of their own. */
  own: readonly Branch[]
  open: number | null
  onOpen: (page: number) => void
  /** Whether whoever sits here took this page away, and not an agent. */
  isOwn: (page: number) => boolean
  ref?: Ref<PageTreeRef>
}

/** From here on a page stands no further to the right, or there would be no room for its name.
    VoiceOver still says how deep it lies. */
const DEEPEST = 6

/** The title of the pages that only the owner sees. It is a line of the list like in every other one
    with groups, and the keys pass it by. */
const ONLY_ME = { id: 'only me', title: 'Only me' }

const isDue = ({ checked }: PageLine) => checked !== 'no' && 'due' in checked

/** The list of pages at the left, as they lie in each other. Tab stops at it once, the arrow keys
    go from page to page, and Enter opens one. It is always open as a whole, and draws only what is
    in sight, so it can have thousands of pages. */
export function PageTree({ tree, own, open, onOpen, isOwn, ref }: PageTreeProps) {
  const around = useRef<HTMLDivElement>(null)
  const { keys, withOthers } = useMemo(() => {
    const pages = [...fromTop(tree), ...fromTop(own)]
    const parents = new Set(pages.map(({ parent }) => parent))
    return {
      keys: [{ id: 'pages', keys: pages.map(({ id }) => String(id)) }],
      // Only those with pages in them. From any other the arrow to the left leads to the page above.
      withOthers: pages.flatMap(({ id }) => (parents.has(id) ? [id] : [])),
    }
  }, [tree, own])
  const lines = useMemo(() => (own.length === 0 ? tree : [...tree, ONLY_ME, ...own]), [tree, own])
  const { focusOn } = useLines({ around, shown: keys, isOwn: (key) => isOwn(Number(key)) })
  useImperativeHandle(ref, () => ({
    focusOn: (page) => {
      focusOn(String(page))
    },
  }))
  const drawPage = ({ page, inside }: Branch) => (
    <TreeItem
      id={page.id}
      textValue={isDue(page) ? `${page.name}, needs a fresh look` : page.name}
      className="docs-line"
      style={({ level }) => ({ paddingLeft: 10 + 20 * Math.min(level - 1, DEEPEST) })}
      // `TreeItem` has no word for the page that is open. Its own way for more attributes is this.
      // Nothing here can be folded, so no page says that it is unfolded.
      render={(line) => <div {...line} aria-expanded={undefined} {...(page.id === open && { 'aria-current': 'page' })} />}
    >
      <TreeItemContent>
        <Icon name="file" />
        <span className="docs-line-name">
          <Title>{page.name}</Title>
        </span>
        {isDue(page) && <span className="docs-line-due">Recheck</span>}
      </TreeItemContent>
      <Collection items={inside} dependencies={[open]}>
        {drawPage}
      </Collection>
    </TreeItem>
  )
  const draw = (line: Branch | typeof ONLY_ME) =>
    'page' in line ? drawPage(line) : (
      <TreeItem id={line.id} isDisabled textValue={line.title} className="docs-tree-title">
        <TreeItemContent><Words>{line.title}</Words></TreeItemContent>
      </TreeItem>
    )
  return (
    <div ref={around} className="docs-tree-around">
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 32, padding: 10 }} shouldObserveItemSize>
        <Tree
          {...lettersAreShortcuts}
          aria-label="Pages"
          className="docs-tree"
          data-place="pages"
          items={lines}
          dependencies={[open]}
          expandedKeys={withOthers}
          onExpandedChange={(next) => {
            // The arrow to the left on a page with others in it. It folds nothing, and leads to
            // the page above, as from any other.
            const folded = withOthers.find((id) => !next.has(id))
            const above = [...fromTop(tree), ...fromTop(own)].find(({ id }) => id === folded)?.parent
            if (above !== undefined && above !== null && keys[0]?.keys.includes(String(above))) focusOn(String(above))
          }}
          onAction={(page) => {
            onOpen(Number(page))
          }}
        >
          {draw}
        </Tree>
      </Virtualizer>
    </div>
  )
}
