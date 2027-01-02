import { activeScreen } from '../../parts/panes/active.ts'
import { layoutKey } from '../tabs/layouts.ts'
import type { FavoriteAction } from '../shell/around.ts'
import { Actions } from '../../parts/actions/actions.tsx'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button as Handle } from 'react-aria-components/Button'
import { DropIndicator } from 'react-aria-components/useDragAndDrop'
import { ListDropTargetDelegate } from 'react-aria/ListDropTargetDelegate'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { ToggleButton } from 'react-aria-components/ToggleButton'
import { Icon } from '../../icons/icon.tsx'
import { icons, type IconName } from '../../icons/icons.ts'
import { FlagMark, Grip, LabelDot, ProjectMark, StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { useDragList } from '../../parts/drag.ts'
import { FieldAsk } from '../../parts/field-ask.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { lettersAreShortcuts, useLines } from '../../parts/lines.ts'
import { MenuItem, MenuRule } from '../../parts/actions/offer.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Title } from '../../parts/title.tsx'
import { useOff } from '../../parts/off.tsx'
import { counted } from '../said/said.ts'
import type { OnShiftAgent } from '../shell/settings-find.ts'
import { AgentsOnShift } from '../shell/sidebar.tsx'
import { MoveGrip } from '../table/moving.tsx'
import { focusAfterMove } from './after-move.ts'
import { hasEnd, keyOf, linesOf, placeOf, type DropTarget, type FavoriteLine } from './favorites.ts'
import type { Favorite, FavoriteFolder, FavoriteMove } from './made-of.ts'
import { useNotSaved } from './not-saved.ts'
import { useOwnKey } from './own-key.ts'
import { Rename } from './rename.tsx'
import './fields.css'
import './favorites-list.css'

/** What is being dragged says what it is, so that a folder never goes into another one. */
export const FOLDER = 'application/x-nonlinear-folder'
export const FAVORITE = 'application/x-nonlinear-favorite'

export interface FavoritesProps {
  /** In the live sidebar, the same menus and section headings as the places around it. */
  heading?: ReactNode
  /** One part of the same list, when other sections can stand between folders. */
  part?: { key: string; name: string }
  drag?: {
    lines: FavoriteLine[]
    start: (key: string) => void
    source: () => string | undefined
    end: () => void
    section: (key: string, to: DropTarget) => void
  }
  menu?: (line: FavoriteLine) => ReactNode
  countOf?: (favorite: Favorite) => ReactNode
  favorites: readonly Favorite[]
  folders: readonly FavoriteFolder[]
  /** The folders that are folded, by their numbers. */
  closed: ReadonlySet<number>
  onFold: (folder: number, isClosed: boolean) => void
  /** The address of the page that is open. */
  here?: string | undefined
  onOpen: (href: string) => void
  onRename?: (id: number, name: string) => void
  renameOff?: string | undefined
  onRemove?: ((id: number) => void) | undefined
  onMove: (move: FavoriteMove) => void
  /** `then`: once the server has it, and not before. */
  onNewFolder?: (name: string, then: () => void) => void
  /** A new folder is on its way. */
  isAddingFolder?: boolean | undefined
  /** The server's no to it, in its own words. */
  folderRefused?: string | undefined
  /** The portrait of somebody of the crew, by their name. */
  portraitOf?: ((name: string) => string | null) | undefined
  off?: string | undefined
}

/** Tab crosses grids during a keyboard drag. Keep the heading's links and buttons outside
    the grid, with just its grip and the two drop positions in it. */
export function SectionGrip({ id, name, drag }: { id: string; name: string; drag: Omit<NonNullable<FavoritesProps['drag']>, 'lines'> }) {
  const { dragAndDropHooks } = useDragList({
    getItems: () => [{ [FOLDER]: id, 'text/plain': name }],
    onDragStart: () => { drag.start(id) },
    onDragEnd: drag.end,
    acceptedDragTypes: [FOLDER],
    getAllowedDropOperations: () => ['move'],
    getDropOperation: (target, types) => types.has(FOLDER) && target.type === 'item' && target.dropPosition !== 'on' ? 'move' : 'cancel',
    onDrop: ({ target }) => {
      const key = drag.source()
      if (key && target.type === 'item') drag.section(key, { key: id, dropPosition: target.dropPosition })
    },
    renderDropIndicator: (target) => <DropIndicator target={target} className="favorite-between" />,
  })
  return <GridList className="section-move" aria-label={`Move ${name}`} dragAndDropHooks={dragAndDropHooks}>
    <GridListItem id={id} textValue={name} aria-label={name}><MoveGrip name={name} className="favorite-grip" /></GridListItem>
  </GridList>
}

/** The favorites in the sidebar, with their folders. A line is dragged into a folder, or moved
    with the keys: Tab leads to its handle, Enter takes it, the arrows choose the place, and Enter
    lets it go. */
export function Favorites({ heading, part, drag, menu, countOf, favorites, folders, closed, onFold, here, onOpen, onMove, onRemove, onRename, renameOff, onNewFolder, isAddingFolder = false, folderRefused, portraitOf, off }: FavoritesProps) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const all = drag?.lines ?? linesOf(favorites, folders, closed)
  const lines = part ? all.filter((line) => {
    const folder = line.is === 'folder' ? line.folder.id : line.inside
    return (folder === null ? 'pinned' : keyOf({ folder })) === part.key
  }) : all
  if (renaming !== null && !lines.some(({ key }) => key === renaming)) setRenaming(null)
  const [says, setSays] = useState('')
  const list = useGoesAway<HTMLDivElement>(() => activeScreen().querySelector('.favorite-star'))
  const named = lines.map(({ key }) => key).join('\n')
  const shown = useMemo(() => [{ id: 'favorites', keys: named === '' ? [] : named.split('\n') }], [named])
  /** What was folded or moved here, until `useLines` has seen the lines after it. */
  const own = useRef(new Set<string>())
  useLines({ around: list, shown, isOwn: (key) => own.current.has(key) })
  useLayoutEffect(() => {
    own.current.clear()
  })
  /** A line, and what lies in it if it is a folder: those come and go with it. */
  const isMine = (key: string) => {
    own.current = new Set([key, ...favorites.filter(({ folder }) => folder !== null && keyOf({ folder }) === key).map(({ id }) => keyOf({ favorite: id }))])
  }
  const lineOf = (key: string) => list.current?.querySelector<HTMLElement>(`[data-key="${key}"]`)
  const nameOf = (key: string) => {
    const line = lines.find((one) => one.key === key)
    return line?.is === 'folder' ? line.folder.name : (line?.favorite.name ?? '')
  }
  const move = (key: string, to: DropTarget | 'end', section: boolean) => {
    if (drag && section) {
      // Below everything is after the last section.
      const last = lines.findLast(({ is }) => is === 'folder')
      if (to !== 'end') drag.section(key, to)
      else if (last) drag.section(key, { key: last.key, dropPosition: 'after' })
      return
    }
    const its = placeOf(all, favorites, folders, key, to)
    if (!its) return
    isMine(key)
    onMove(its)
    // In a folder that is folded it can't be seen.
    focusAfterMove(() => lineOf(key) ?? (its.into === null ? null : lineOf(keyOf({ folder: its.into }))))
    const into = folders.find(({ id }) => id === its.into)
    setSays(into ? `${nameOf(key)} is in “${into.name}” now` : `${nameOf(key)} was moved`)
  }
  /** Once the menu has closed and given the focus back: a name's field that loses it is left. */
  const renameNext = (key: string) => {
    requestAnimationFrame(() => { requestAnimationFrame(() => { setRenaming(key) }) })
  }
  const { dragAndDropHooks } = useDragList({
    // Not by leaving `getItems` out: a list that can be dragged at one moment and not at the next one breaks the page.
    isDisabled: off !== undefined || renaming !== null,
    onDragStart: ({ keys: [key] }) => { drag?.start(String(key)) },
    getItems: (keys) =>
      [...keys].map((key) => ({ [String(key).startsWith('folder') ? FOLDER : FAVORITE]: String(key), 'text/plain': nameOf(String(key)) })),
    acceptedDragTypes: [FOLDER, FAVORITE],
    getAllowedDropOperations: () => ['move'],
    getDropOperation: (target, types) => {
      if (target.type === 'root') return hasEnd(lines) ? 'move' : 'cancel'
      const line = lines.find(({ key }) => key === target.key)
      if (!line || (target.dropPosition === 'on' && line.is !== 'folder')) return 'cancel'
      // The last link in an open section is also the end of that section.
      if (drag && types.has(FOLDER) && target.dropPosition === 'after' && line === lines.at(-1)) return 'move'
      return types.has(FOLDER) && (target.dropPosition === 'on' || (line.is === 'favorite' && line.inside !== null)) ? 'cancel' : 'move'
    },
    // All drops in one, because React Aria takes none of a list's own lines at its empty end otherwise.
    onDrop: ({ items: [item], target }) => {
      const type = item?.kind === 'text' ? [FOLDER, FAVORITE].find((one) => item.types.has(one)) : undefined
      if (item?.kind !== 'text' || type === undefined) return
      const source = drag?.source()
      item.getText(type).then((key) => {
        if (drag && key !== source) return
        move(key, target.type === 'root' ? 'end' : { key: String(target.key), dropPosition: target.dropPosition }, type === FOLDER)
      }).catch(() => {
        setSays('It couldn’t be moved')
      })
    },
    onDragEnd: ({ keys: [key] }) => {
      drag?.end()
      // Its handle goes when the server does, and the keys were on that.
      focusAfterMove(() => lineOf(String(key)))
    },
    // By itself React Aria takes the last line for what is let go below it. There the end begins.
    dropTargetDelegate: {
      getDropTargetFromPoint: (x, y, canDrop) => {
        const [first, last] = [list.current?.getBoundingClientRect(), lineOf(lines.at(-1)?.key ?? '')?.getBoundingClientRect()]
        if (first && last && y > last.bottom - first.top && canDrop({ type: 'root' })) return { type: 'root' }
        const all = lines.map(({ key }) => ({ type: 'item', key }))
        return new ListDropTargetDelegate(all as never, list).getDropTargetFromPoint(x, y, canDrop)
      },
    },
    renderDropIndicator: (target) => <DropIndicator target={target} className="favorite-between" />,
    renderDragPreview: (items) => <span className="favorite-held"><Words>{items[0]?.['text/plain'] ?? ''}</Words></span>,
  })
  const label = part && !heading ? { 'aria-label': part.name } : { 'aria-labelledby': heading ? 'side-pinned' : 'side-favorites' }
  return (
    <section className="side-group favorites" {...label}>
      {heading ?? (!part && <div className="favorites-head">
        <h2 id="side-favorites" className="side-label">Pinned</h2>
        {onNewFolder && <NewFolder taken={folders.map(({ name }) => name)} onNewFolder={onNewFolder} isSaving={isAddingFolder} refused={folderRefused} off={off} />}
      </div>)}
      <GridList
        ref={list}
        {...label}
        className="favorites-list"
        items={lines}
        dependencies={[here, portraitOf, renaming, off, renameOff, onRename, onRemove, menu, countOf]}
        keyboardNavigationBehavior={renaming === null ? 'arrow' : 'tab'}
        dragAndDropHooks={dragAndDropHooks}
        renderEmptyState={() => <p className="favorites-none">To add a page here, choose “Pin to sidebar” from its menu.</p>}
        onAction={(key) => {
          if (key === renaming) return
          const line = lines.find((one) => one.key === key)
          if (line?.is === 'folder') {
            isMine(line.key)
            onFold(line.folder.id, line.isOpen)
          } else if (line) onOpen(line.favorite.href)
        }}
        {...lettersAreShortcuts}
      >
        {(line) => {
          const close = () => {
            setRenaming(null)
            lineOf(line.key)?.focus()
          }
          return (
            <Line
              menu={menu?.(line)}
              onOpen={onOpen}
              badge={line.is === 'favorite' && countOf?.(line.favorite)}
              folderMenu={onRename && line.is === 'folder' && (
                <Actions name={line.folder.name} label={`More about ${line.folder.name}`} menuName={line.folder.name} returnTo={() => list.current}>
                  <MenuItem icon="write" off={renameOff} onAction={() => { renameNext(line.key) }}>Rename folder</MenuItem>
                  {onRemove && <MenuItem icon="close" onAction={() => { onRemove(line.folder.id) }}>Remove folder</MenuItem>}
                </Actions>
              )}
              id={line.key}
              line={line}
              unpin={line.is === 'favorite' && onRemove ? { isOn: true, off, toggle: () => { onRemove(line.favorite.id) } } : undefined}
              isHere={line.is === 'favorite' && line.favorite.href === here}
              canMove={off === undefined && renaming === null}
              portraitOf={portraitOf}
              editor={renaming === line.key && line.is === 'folder' && onRename && (
                <Rename
                  name={line.folder.name}
                  taken={folders.filter(({ id }) => id !== line.folder.id).map(({ name }) => name)}
                  what="A folder"
                  off={off ?? renameOff}
                  onName={(to) => { onRename(line.folder.id, to); close() }}
                  onClose={close}
                />
              )}
            />
          )
        }}
      </GridList>
      <p role="status" className="unseen"><Words>{says}</Words></p>
    </section>
  )
}

interface LineProps {
  onOpen: FavoritesProps['onOpen']
  menu: ReactNode
  badge: ReactNode
  editor: ReactNode
  /** Opens the one menu beside the list. */
  folderMenu: ReactNode
  id: string
  line: FavoriteLine
  unpin: FavoriteAction | undefined
  isHere: boolean
  canMove: boolean
  portraitOf: FavoritesProps['portraitOf']
}

function Line({ menu, onOpen, badge, id, line, unpin, editor, folderMenu, isHere, canMove, portraitOf }: LineProps) {
  const name = line.is === 'folder' ? line.folder.name : line.favorite.name
  const layout = line.is === 'favorite' && layoutKey(line.favorite.href)
  const count = line.is === 'favorite' ? line.favorite.count : undefined
  const said =
    line.is === 'folder'
      ? `${name}, ${menu ? 'section' : 'folder'}, ${line.isOpen ? 'open' : `closed, ${String(line.holds)} in it`}`
      : `${name}${count === undefined ? '' : `, ${counted(count, 'issue')}`}${isHere ? ', the page that is open' : ''}`
  return (
    <GridListItem
      id={id}
      textValue={said}
      className="favorite"
      data-actions
      data-side-key={line.key}
      data-tab-href={line.is === 'favorite' && !layout ? line.favorite.href : undefined}
      data-inside={(line.is === 'favorite' && line.inside !== null) || undefined}
      data-here={isHere || undefined}
      data-folder={line.is === 'folder' || undefined}
    >
      {({ isDropTarget }) => editor || (
        <>
          {canMove && (
            <Handle slot="drag" className="favorite-grip" aria-label={`Move ${name}`}>
              <Grip />
            </Handle>
          )}
          {line.is === 'folder' ? <Icon name="folder" /> : <FavoriteMark favorite={line.favorite} portraitOf={portraitOf} />}
          <span className="side-name"><Title lines={1}>{name}</Title></span>
          {line.is === 'folder' && !line.isOpen && line.holds > 0 && <span className="side-count">{line.holds}</span>}
          {line.is === 'folder' && <span className="favorite-fold" data-open={line.isOpen || undefined}><Icon name="chevron" size={13} color="mut" /></span>}
          {count !== undefined && <span className="side-count">{count}</span>}
          {badge}
          {line.is === 'folder'
            ? (menu ? <Actions name={name}>{menu}</Actions> : canMove && folderMenu)
            : layout ? (
              <Actions name={name}>
                <MenuItem icon="beside" onAction={() => { onOpen(line.favorite.href) }}>Open layout</MenuItem>
                {unpin && <MenuItem icon="pin" off={unpin.off} onAction={unpin.toggle}>Unpin from sidebar</MenuItem>}
                {menu && <MenuRule />}
                {menu}
              </Actions>
            ) : <Actions name={name} href={line.favorite.href} pin={unpin}>{menu}</Actions>}
          {isDropTarget && <span className="favorite-into" aria-hidden="true">Into “<Words>{name}</Words>”</span>}
        </>
      )}
    </GridListItem>
  )
}

/** What it is, as the rest of the window shows it. */
export function FavoriteMark({ favorite: { kind, color = null, status_kind: status, flag, icon, name }, portraitOf }: { favorite: Favorite; portraitOf?: FavoritesProps['portraitOf'] }) {
  switch (kind) {
    case 'issue':
      return flag ? <FlagMark kind={flag} size={17} silent /> : <StatusMark kind={status ?? 'todo'} size={17} silent />
    case 'project':
      return <ProjectMark color={color} size={18} />
    case 'label':
      return <LabelDot color={color} />
    case 'crew':
      return <Portrait name={name} face={portraitOf?.(name)} size={18} silent />
    default: {
      const own = kind === 'doc' ? 'docs' : 'list'
      const known: IconName = icon !== undefined && Object.hasOwn(icons, icon) ? (icon as IconName) : own
      return <span className="favorite-mark" style={{ color: `var(--${color ?? 'mut'})` }}><Icon name={known} size={17} /></span>
    }
  }
}

interface NewFolderProps extends Pick<FavoritesProps, 'off'> {
  onNewFolder: NonNullable<FavoritesProps['onNewFolder']>
  taken: readonly string[]
  isSaving: boolean
  refused: string | undefined
}

/** It stays open until the server has the folder, so that none is made twice, and a no is seen. */
function NewFolder({ taken, onNewFolder, isSaving, refused, off }: NewFolderProps) {
  const [isOpen, setOpen] = useState(false)
  const [name, setName] = useState('')
  const isTwice = taken.some((one) => one.trim().toLowerCase() === name.trim().toLowerCase())
  const sentName = useRef<string | null>(null)
  useNotSaved(() => (isSaving && name.trim() === sentName.current ? null : { words: name, why: off === undefined ? 'You left before the folder was created.' : `${off}.` }),
    'Choose “Add folder” or clear the folder name.')
  const add = () => {
    const now = name.trim()
    // A key sends as little as the button does.
    if (now === '' || isTwice || isSaving || off !== undefined) return
    sentName.current = now
    onNewFolder(now, () => {
      // What was typed since stays.
      setName((is) => (is.trim() === now ? '' : is))
      setOpen(false)
    })
  }
  return (
    <FieldAsk
      title="Folder name"
      side="bottom end"
      width={280}
      isOpen={isOpen}
      onOpenChange={setOpen}
      button={<IconButton icon="plus" iconSize={15} size={26} label="New folder" off={off} />}
      answers={(close) => (
        <>
          <Button look="primary" isDisabled={name.trim() === '' || isTwice} isPending={isSaving} onPress={add}>Add folder</Button>
          <Button look="quiet" onPress={close}>Cancel</Button>
        </>
      )}
    >
      <div
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          add()
        }}
      >
        <Field label="Folder name" hideLabel look="medium" autoFocus value={name} onChange={setName} {...(isTwice && name.trim() !== '' && { error: 'You already have a folder with this name.' })} />
        <Refused what="Not saved." isKept>{refused}</Refused>
      </div>
    </FieldAsk>
  )
}

interface StarProps {
  isOn: boolean
  /** It is on its way. */
  isGoing?: boolean
  onChange: (isOn: boolean) => void
  off?: string | undefined
}

/** At the name of a page: puts it into the favorites, or takes it out of them. ⌥F does the same. */
export function FavoriteStar({ isOn, isGoing = false, onChange, off }: StarProps) {
  const { isOff, whileOff, describedBy, why } = useOff(off)
  const turn = () => {
    if (isOff || isGoing) return false
    onChange(!isOn)
    return true
  }
  useOwnKey({ place: 'KeyF' }, turn)
  return (
    <>
      <ToggleButton
        {...whileOff}
        {...(isOff && { 'aria-disabled': true, 'aria-describedby': describedBy })}
        className="icon-button favorite-star"
        aria-label={isOn ? 'Unpin from sidebar' : 'Pin to sidebar'}
        style={{ width: 30, height: 30 }}
        aria-keyshortcuts="Alt+F"
        isSelected={isOn}
        onChange={turn}
      >
        <Icon name="pin" />
      </ToggleButton>
      {why}
    </>
  )
}

/** Who is on shift, as one line of faces, so that there is room for the favorites. A press on it
    opens the whole list. */
export function OnShiftLine({ agents }: { agents: readonly OnShiftAgent[] }): ReactNode {
  return agents.length === 0 ? null : <Faces agents={agents} />
}

const SHOWN = 4

function Faces({ agents }: { agents: readonly OnShiftAgent[] }) {
  const button = useRef<HTMLButtonElement>(null)
  // It goes when the last one leaves.
  const box = useGoesAway<HTMLDivElement>()
  return (
    <div ref={box} className="on-shift-box">
      <Popup
        label="On shift now"
        side="top start"
        width={250}
        button={
          <Button ref={button} look="quiet" size="medium">
            <span className="on-shift">
              <span>On shift now<span className="unseen">: {agents.length}, show all</span></span>
              {agents.slice(0, SHOWN).map(({ id, name, portrait }) => <Portrait key={id} name={name} face={portrait} size={22} silent />)}
              {agents.length > SHOWN && <span aria-hidden="true">+{agents.length - SHOWN}</span>}
            </span>
          </Button>
        }
      >
        <div className="on-shift-all">
          <AgentsOnShift agents={agents} returnTo={() => button.current} />
        </div>
      </Popup>
    </div>
  )
}
