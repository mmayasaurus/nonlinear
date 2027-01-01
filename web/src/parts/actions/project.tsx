import { addressOf } from '../../screens/shell/screen.ts'
import type { ProjectMenuProps } from '../../screens/project/menu.tsx'
import { MenuItem, MenuRule } from './offer.tsx'
import { Destinations } from './actions.tsx'

export function ProjectLines({ project, sidebar, settingsHref, rulesHref, onCopy, onTrash, off, row, onNew = row?.onNew }: ProjectMenuProps) {
  return <>
    <Destinations href={row?.href ?? addressOf('/project/:project/:page?', { project: project.id })} onCopy={onCopy} />
    <MenuRule />
    {sidebar}
    {row && <MenuItem icon="point" href={row.href}>Open</MenuItem>}
    {onNew && <MenuItem icon="plus" off={off} onAction={onNew}>New issue</MenuItem>}
    {settingsHref !== undefined && <MenuItem icon="display" href={settingsHref}>Project settings</MenuItem>}
    {rulesHref !== undefined && <MenuItem icon="list" href={rulesHref}>Rules</MenuItem>}
    {onTrash && <MenuRule />}
    {onTrash && <MenuItem icon="trash" off={off} onAction={onTrash}>Move to Trash…</MenuItem>}
  </>
}
