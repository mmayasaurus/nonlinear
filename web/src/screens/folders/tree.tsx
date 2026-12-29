import { useMemo, useRef, useState } from 'react'
import { Button } from 'react-aria-components/Button'
import { Collection } from 'react-aria-components/Collection'
import { Tree, TreeItem, TreeItemContent } from 'react-aria-components/Tree'
import { ListLayout, Virtualizer } from 'react-aria-components/Virtualizer'
import { Icon } from '../../icons/icon.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import type { FolderEntry } from './made-of.ts'
import { folderOf, iconOf, waysTo } from './words.ts'

/** What was seen of a folder, by its path. '' is the one that was added. A folder that nobody has
    looked into yet isn't in it. */
export type Seen = Readonly<Record<string, readonly FolderEntry[]>>

interface FolderTreeProps {
  name: string
  seen: Seen
  /** Asks for what is in a folder. It comes with `seen`. */
  onLook: (path: string) => void
  open: string
  /** What is open is a file, so the folders around it are unfolded. */
  isFile: boolean
  onOpen: (path: string) => void
  /** What was found by its name, instead of the folders. `undefined`: nobody is looking for anything. */
  found: readonly FolderEntry[] | undefined
  isOwn: (path: string) => boolean
}

/** From here on a line stands no further to the right, or there would be no room for its name. */
const DEEPEST = 6

/** All paths that show, from top to bottom. */
function shownIn(seen: Seen, unfolded: ReadonlySet<string>, at = ''): string[] {
  return (seen[at] ?? []).flatMap(({ path, kind }) => [path, ...(kind === 'folder' && unfolded.has(path) ? shownIn(seen, unfolded, path) : [])])
}

/** The folder at the left, opened step by step. The arrow to the right unfolds a folder, the one to
    the left folds it or leads to the one around it, and Enter opens what the line stands for. It
    draws only what is in sight. */
export function FolderTree({ name, seen, onLook, open, isFile, onOpen, found, isOwn }: FolderTreeProps) {
  const around = useRef<HTMLDivElement>(null)
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set(isFile ? waysTo(open) : []))
  const [was, setWas] = useState(open)
  if (was !== open) {
    setWas(open)
    // Whoever opens a file sees where it lies.
    if (isFile && waysTo(open).some((path) => !unfolded.has(path))) setUnfolded(new Set([...unfolded, ...waysTo(open)]))
  }
  const top = found ?? seen[''] ?? []
  const shown = useMemo(() => [{ id: name, keys: found ? found.map(({ path }) => path) : shownIn(seen, unfolded) }], [name, found, seen, unfolded])
  useLines({ around, shown, isOwn })
  const draw = (entry: FolderEntry) => {
    const { path, kind } = entry
    const isFolder = kind === 'folder' && !found
    return (
      <TreeItem
        id={path}
        textValue={kind === 'keys' ? `${entry.name}, may hold passwords` : entry.name}
        hasChildItems={isFolder}
        className="docs-line folder-line"
        style={({ level }) => ({ paddingLeft: 10 + 21 * Math.min(level - 1, DEEPEST) })}
        // `TreeItem` has no word for what is open. Its own way for more attributes is this.
        render={(line) => <div {...line} {...(path === open && { 'aria-current': 'page' })} />}
      >
        <TreeItemContent>
          {isFolder && (
            <Button slot="chevron" className="folder-chevron">
              <Icon name="chevron" size={12} color="mut" />
            </Button>
          )}
          <Icon name={iconOf[kind]} />
          <span className="docs-line-name">
            <Title>{entry.name}</Title>
            {found && folderOf(path) !== '' && <small><Words>{folderOf(path)}</Words></small>}
          </span>
        </TreeItemContent>
        {isFolder && <Collection items={seen[path] ?? []} dependencies={[open, unfolded, seen]}>{draw}</Collection>}
      </TreeItem>
    )
  }
  return (
    <div ref={around} className="docs-tree-around">
      <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 32, padding: 10 }} shouldObserveItemSize>
        <Tree
          {...lettersAreShortcuts}
          aria-label={found ? `Found in ${name}` : name}
          className="docs-tree"
          data-place={`folder-${name}`}
          items={top}
          dependencies={[open, unfolded, seen, found]}
          expandedKeys={unfolded}
          onExpandedChange={(keys) => {
            const next = new Set([...keys].map(String))
            for (const path of next) if (!unfolded.has(path) && !seen[path]) onLook(path)
            setUnfolded(next)
          }}
          onAction={(path) => {
            onOpen(String(path))
          }}
          renderEmptyState={() => <p className="docs-about-note folder-none">{found ? 'Nothing here has this name.' : 'There is nothing in this folder yet.'}</p>}
        >
          {draw}
        </Tree>
      </Virtualizer>
    </div>
  )
}
