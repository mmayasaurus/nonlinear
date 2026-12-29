import { useImperativeHandle, useMemo, useRef, type Ref } from 'react'
import { Collection } from 'react-aria-components/Collection'
import { Tree, TreeItem, TreeItemContent } from 'react-aria-components/Tree'
import { ListLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { Icon } from '../../icons/icon.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { Title } from '../../parts/title.tsx'
import type { PageLine } from './made-of.ts'
import { fromTop, type Branch } from './tree.ts'

export interface PageTreeRef {
  /** Gives the focus to a page, wherever it stands by then, and doesn't open it. */
  focusOn: (page: number) => void
}

interface PageTreeProps {
  tree: readonly Branch[]
  open: number | null
  onOpen: (page: number) => void
  /** Whether whoever sits here took this page away, and not an agent. */
  isOwn: (page: number) => boolean
  ref?: Ref<PageTreeRef>
}

/** From here on a page stands no further to the right, or there would be no room for its name.
    VoiceOver still says how deep it lies. */
const DEEPEST = 6

const isDue = ({ checked }: PageLine) => checked !== 'no' && 'due' in checked

/** The list of pages at the left, as they lie in each other. Tab stops at it once, the arrow keys
    go from page to page, and Enter opens one. It is always open as a whole, and draws only what is
    in sight, so it can have thousands of pages. */
export function PageTree({ tree, open, onOpen, isOwn, ref }: PageTreeProps) {
  const around = useRef<HTMLDivElement>(null)
  const { keys, all } = useMemo(() => {
    const ids = fromTop(tree).map(({ id }) => id)
    return { keys: [{ id: 'pages', keys: ids.map(String) }], all: ids }
  }, [tree])
  const { focusOn } = useLines({ around, shown: keys, isOwn: (key) => isOwn(Number(key)) })
  useImperativeHandle(ref, () => ({
    focusOn: (page) => {
      focusOn(String(page))
    },
  }))
  const draw = ({ page, inside }: Branch) => (
    <TreeItem
      id={page.id}
      textValue={isDue(page) ? `${page.name}, needs a fresh look` : page.name}
      className="docs-line"
      style={({ level }) => ({ paddingLeft: 10 + 20 * Math.min(level - 1, DEEPEST) })}
      // `TreeItem` has no word for the page that is open. Its own way for more attributes is this.
      render={(line) => <div {...line} {...(page.id === open && { 'aria-current': 'page' })} />}
    >
      <TreeItemContent>
        <Icon name="file" />
        <span className="docs-line-name">
          <Title>{page.name}</Title>
        </span>
        {isDue(page) && <span className="docs-line-due">Recheck</span>}
      </TreeItemContent>
      <Collection items={inside} dependencies={[open]}>
        {draw}
      </Collection>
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
          items={tree}
          dependencies={[open]}
          expandedKeys={all}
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
