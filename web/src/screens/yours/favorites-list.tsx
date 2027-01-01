import { useFew } from '../../parts/actions/few.tsx'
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
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { Popup } from '../../parts/popup.tsx'
import { Refused } from '../../parts/refused.tsx'
import { Title } from '../../parts/title.tsx'
import { useOff } from '../../parts/off.tsx'
import { counted } from '../said/said.ts'
import type { OnShiftAgent } from '../shell/settings-find.ts'
import { AgentsOnShift } from '../shell/sidebar.tsx'
import { focusAfterMove } from './after-move.ts'
import { hasEnd, keyOf, linesOf, placeOf, type DropTarget, type FavoriteLine } from './favorites.ts'
import type { Favorite, FavoriteFolder, FavoriteMove } from './made-of.ts'
import { useNotSaved } from './not-saved.ts'
import { useOwnKey } from './own-key.ts'
import { Rename } from './rename.tsx'
import './fields.css'
import './favorites-list.css'

/** What is being dragged says what it is, so that a folder never goes into another one. */
const FOLDER = 'application/x-nonlinear-folder'
const FAVORITE = 'application/x-nonlinear-favorite'

export interface FavoritesProps {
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
  onNewFolder: (name: string, then: () => void) => void
  /** A new folder is on its way. */
  isAddingFolder?: boolean | undefined
  /** The server's no to it, in its own words. */
  folderRefused?: string | undefined
  /** The portrait of somebody of the crew, by their name. */
  portraitOf?: ((name: string) => string | null) | undefined
  off?: string | undefined
}

/** The favorites in the sidebar, with their folders. A line is dragged into a folder, or moved
    with the keys: Tab leads to its handle, Enter takes it, the arrows choose the place, and Enter
    lets it go. */
export function Favorites({ favorites, folders, closed, onFold, here, onOpen, onMove, onRemove, onRename, renameOff, onNewFolder, isAddingFolder = false, folderRefused, portraitOf, off }: FavoritesProps) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const all = linesOf(favorites, folders, closed)
  const current = favorites.find((one) => one.href === here)
  const { shown: lines, more } = useFew(all, (one) => one.key === renaming || (one.is === 'favorite'
    ? one.favorite === current || one.favorite.icon === 'trash'
    : one.folder.id === current?.folder))
  if (renaming !== null && !lines.some(({ key }) => key === renaming)) setRenaming(null)
  /** The folder whose menu is open, by its number: another window can take it away meanwhile. */
  const [menuOf, setMenuOf] = useState<number | null>(null)
  const menuAt = useRef<HTMLElement>(null)
  const asked = folders.find(({ id }) => id === menuOf)
  if (menuOf !== null && (!asked || off !== undefined)) setMenuOf(null)
  const [says, setSays] = useState('')
  const list = useGoesAway<HTMLDivElement>(() => document.querySelector('.favorite-star'))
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
  const move = (key: string, to: DropTarget | 'end') => {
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
    getItems: (keys) =>
      [...keys].map((key) => ({ [String(key).startsWith('folder') ? FOLDER : FAVORITE]: String(key), 'text/plain': nameOf(String(key)) })),
    acceptedDragTypes: [FOLDER, FAVORITE],
    getAllowedDropOperations: () => ['move'],
    getDropOperation: (target, types) => {
      if (target.type === 'root') return hasEnd(lines) ? 'move' : 'cancel'
      const line = lines.find(({ key }) => key === target.key)
      if (!line || (target.dropPosition === 'on' && line.is !== 'folder')) return 'cancel'
      return types.has(FOLDER) && (target.dropPosition === 'on' || (line.is === 'favorite' && line.inside !== null)) ? 'cancel' : 'move'
    },
    // All drops in one, because React Aria takes none of a list's own lines at its empty end otherwise.
    onDrop: ({ items: [item], target }) => {
      const type = item?.kind === 'text' ? [FOLDER, FAVORITE].find((one) => item.types.has(one)) : undefined
      if (item?.kind !== 'text' || type === undefined) return
      item.getText(type).then((key) => {
        move(key, target.type === 'root' ? 'end' : { key: String(target.key), dropPosition: target.dropPosition })
      }).catch(() => {
        setSays('It couldn’t be moved')
      })
    },
    onDragEnd: ({ keys: [key] }) => {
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
    renderDragPreview: (items) => <span className="favorite-held">{items[0]?.['text/plain']}</span>,
  })
  return (
    <section className="side-group favorites" aria-labelledby="side-favorites">
      <div className="favorites-head">
        <h2 id="side-favorites" className="side-label">Pinned</h2>
        <NewFolder taken={folders.map(({ name }) => name)} onNewFolder={onNewFolder} isSaving={isAddingFolder} refused={folderRefused} off={off} />
      </div>
      <GridList
        ref={list}
        aria-labelledby="side-favorites"
        className="favorites-list"
        items={lines}
        dependencies={[here, portraitOf, renaming, off, renameOff, onRename, onRemove]}
        keyboardNavigationBehavior={renaming === null ? 'arrow' : 'tab'}
        dragAndDropHooks={dragAndDropHooks}
        renderEmptyState={() => <p className="favorites-none">Choose Pin to sidebar at the top of a page to add it here.</p>}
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
              onMore={onRename && line.is === 'folder' ? () => {
                menuAt.current = lineOf(line.key) ?? null
                setMenuOf(line.folder.id)
              } : undefined}
              id={line.key}
              line={line}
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
      {more}
      {asked && (
        <Menu label={asked.name} width={214} anchor={menuAt} isOpen returnTo={() => lineOf(keyOf({ folder: asked.id })) ?? list.current}
          onOpenChange={(isOpen) => { if (!isOpen) setMenuOf(null) }}>
          <MenuItem icon="write" off={renameOff} onAction={() => { renameNext(keyOf({ folder: asked.id })) }}>Rename folder</MenuItem>
          {onRemove && <MenuItem icon="close" onAction={() => { onRemove(asked.id) }}>Remove folder</MenuItem>}
        </Menu>
      )}
      <p role="status" className="unseen">{says}</p>
    </section>
  )
}

interface LineProps {
  editor: ReactNode
  /** Opens the one menu beside the list. */
  onMore: (() => void) | undefined
  id: string
  line: FavoriteLine
  isHere: boolean
  canMove: boolean
  portraitOf: FavoritesProps['portraitOf']
}

function Line({ id, line, editor, onMore, isHere, canMove, portraitOf }: LineProps) {
  const name = line.is === 'folder' ? line.folder.name : line.favorite.name
  const count = line.is === 'favorite' ? line.favorite.count : undefined
  const said =
    line.is === 'folder'
      ? `${name}, folder, ${line.isOpen ? 'open' : `closed, ${String(line.holds)} in it`}`
      : `${name}${count === undefined ? '' : `, ${counted(count, 'issue')}`}${isHere ? ', the page that is open' : ''}`
  return (
    <GridListItem
      id={id}
      textValue={said}
      className="favorite"
      data-actions
      data-tab-href={line.is === 'favorite' ? line.favorite.href : undefined}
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
          {canMove && (onMore ? (
            <IconButton data-action-button icon="more" label={`More about ${name}`} size={26} aria-haspopup="menu" onPress={onMore} />
          ) : null)}
          {line.is === 'favorite' && <Actions name={name} href={line.favorite.href} />}
          {isDropTarget && <span className="favorite-into" aria-hidden="true">Into “{name}”</span>}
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

interface NewFolderProps extends Pick<FavoritesProps, 'onNewFolder' | 'off'> {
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
        aria-label={isOn ? 'Unpin' : 'Pin to sidebar'}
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
