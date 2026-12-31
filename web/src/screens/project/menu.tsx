import type { RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuRule } from '../../parts/menu.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'
import type { FavoriteAction } from '../shell/around.ts'

interface ProjectMenuProps {
  project: ProjectView
  settingsHref?: string | undefined
  rulesHref?: string | undefined
  onCopy?: (() => void) | undefined
  onTrash?: (() => void) | undefined
  off?: string | undefined
  row?: {
    anchor: RefObject<Element | null>
    returnTo: ReturnTo
    onClose: () => void
    href: string
    onNew?: (() => void) | undefined
    favorite?: FavoriteAction | undefined
  }
}

/** The title has its own button. In a list the same menu also offers the actions at the top of the page. */
export function ProjectMenu({ project, settingsHref, rulesHref, onCopy, onTrash, off, row }: ProjectMenuProps) {
  const trigger = row ? {
    anchor: row.anchor, isOpen: true, returnTo: row.returnTo,
    onOpenChange: (open: boolean) => { if (!open) row.onClose() },
  } : {
    button: <Button look="plain">
      <span><Words>{project.name}</Words></span>
      <span className="project-caret"><Icon name="chevron" size={13} color="mut" /></span>
    </Button>,
  }
  return (
    <Menu label={project.name} side={row ? 'bottom end' : 'bottom start'} width={250} {...trigger}>
      {row && <MenuItem icon="point" href={row.href}>Open</MenuItem>}
      {row?.onNew && <MenuItem icon="plus" off={off} onAction={row.onNew}>New issue</MenuItem>}
      {row?.favorite && <MenuItem icon="star" off={row.favorite.off} onAction={row.favorite.toggle}>
        {row.favorite.isOn ? 'Remove from Favorites' : 'Add to Favorites'}
      </MenuItem>}
      {onCopy && <MenuItem icon="link" onAction={onCopy}>Copy link</MenuItem>}
      {row && <MenuRule />}
      {settingsHref !== undefined && <MenuItem icon="display" href={settingsHref}>Project settings</MenuItem>}
      {rulesHref !== undefined && <MenuItem icon="list" href={rulesHref}>Rules</MenuItem>}
      {onTrash && <MenuRule />}
      {onTrash && <MenuItem icon="trash" off={off} onAction={onTrash}>Move to Trash…</MenuItem>}
    </Menu>
  )
}
