import { Actions } from '../../parts/actions/actions.tsx'
import { useMemo, useRef, useState } from 'react'
import { Button } from 'react-aria-components/Button'
import { Collection } from 'react-aria-components/Collection'
import { Tree, TreeItem, TreeItemContent } from 'react-aria-components/Tree'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { Icon } from '../../icons/icon.tsx'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import { plainName } from '../files/kinds.ts'
import type { FolderEntry } from './made-of.ts'
import { folderOf, iconOf, waysTo } from './words.ts'

/** What was seen of a folder, by its path. '' is the one that was added. A folder that nobody has
    looked into yet isn't in it. */
export type Seen = Readonly<Record<string, readonly FolderEntry[]>>

interface FolderTreeProps {
  name: string
  hrefOf?: (path: string) => string
  seen: Seen
  /** Asks for what is in a folder. It comes with `seen`. */
  onLook: (path: string) => void
  onUnfold?: ((paths: ReadonlySet<string>) => void) | undefined
  open: string
  /** What is open is a file, so the folders around it are unfolded. */
  isFile: boolean
  onOpen: (path: string) => void
  /** Somebody looks for a name, and what was found stands here instead of the folders. */
  isSearching: boolean
  /** `undefined`: there is no answer yet. */
  found: readonly FolderEntry[] | undefined
  /** Why a folder wasn't looked into, by its path. It is folded then, so that it can be tried again. */
  refused: Readonly<Record<string, string>>
  isOwn: (path: string) => boolean
}

/** From here on a line stands no further to the right, or there would be no room for its name. */
const DEEPEST = 6

/** All paths that show, from top to bottom. */
function shownIn(seen: Seen, unfolded: ReadonlySet<string>, at = ''): string[] {
  return (Object.hasOwn(seen, at) ? seen[at] ?? [] : []).flatMap(({ path, kind }) => [path, ...(kind === 'folder' && unfolded.has(path) ? shownIn(seen, unfolded, path) : [])])
}

/** The folder at the left, opened step by step. The arrow to the right unfolds a folder, the one to
    the left folds it or leads to the one around it, and Enter opens what the line stands for. It
    draws only what is in sight. */
export function FolderTree({ name, hrefOf, seen, onLook, onUnfold, open, isFile, onOpen, isSearching, found: hits, refused, isOwn }: FolderTreeProps) {
  const found = useMemo(() => (isSearching ? (hits ?? []) : undefined), [isSearching, hits])
  const around = useRef<HTMLDivElement>(null)
  const [opened, setUnfolded] = useState<ReadonlySet<string>>(() => new Set(isFile ? waysTo(open) : []))
  const [was, setWas] = useState(open)
  if (was !== open) {
    setWas(open)
    // Whoever opens a file sees where it lies.
    if (isFile && waysTo(open).some((path) => !opened.has(path))) setUnfolded(new Set([...opened, ...waysTo(open)]))
  }
  const unfolded = useMemo(() => new Set([...opened].filter((path) => !Object.hasOwn(refused, path))), [opened, refused])
  const top = found ?? seen[''] ?? []
  const shown = useMemo(() => [{ id: name, keys: found ? found.map(({ path }) => path) : shownIn(seen, unfolded) }], [name, found, seen, unfolded])
  useLines({ around, shown, isOwn })
  const nothingSays = isSearching
    ? hits ? 'No matching names.' : 'Looking…'
    : seen[''] ? 'This folder is empty.' : refused[''] === undefined ? 'Looking…' : 'Couldn’t load this folder.'
  const draw = (entry: FolderEntry) => {
    const { path, kind } = entry
    const isFolder = kind === 'folder' && !found
    return (
      <TreeItem
        id={path} data-actions={kind === 'folder' || undefined}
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
            {found && folderOf(path) !== '' && <small><Words>{plainName(folderOf(path))}</Words></small>}
          </span>
          {hrefOf && kind === 'folder' && <Actions name={entry.name} href={hrefOf(path)} />}
        </TreeItemContent>
        {isFolder && <Collection items={Object.hasOwn(seen, path) ? seen[path] ?? [] : []} dependencies={[open, unfolded, seen]}>{draw}</Collection>}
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
          dependencies={[open, unfolded, seen, found, nothingSays]}
          expandedKeys={unfolded}
          onExpandedChange={(keys) => {
            const next = new Set([...keys].map(String))
            for (const path of next) if (!unfolded.has(path) && !Object.hasOwn(seen, path)) onLook(path)
            onUnfold?.(next)
            setUnfolded(next)
          }}
          onAction={(path) => {
            onOpen(String(path))
          }}
          renderEmptyState={() => <p className="docs-about-note folder-none">{nothingSays}</p>}
        >
          {draw}
        </Tree>
      </Virtualizer>
    </div>
  )
}
