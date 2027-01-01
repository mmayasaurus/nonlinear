import { ProjectLines } from '../../parts/actions/project.tsx'
import type { ReactNode, RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu } from '../../parts/menu.tsx'
import type { ProjectView } from '../../wire/ProjectView.ts'

export interface ProjectMenuProps {
  project: ProjectView
  sidebar?: ReactNode
  onNew?: (() => void) | undefined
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
  }
}

/** The title has its own button. In a list the same menu also offers the actions at the top of the page. */
export function ProjectMenu(props: ProjectMenuProps) {
  const { project, row } = props
  const trigger = row ? {
    anchor: row.anchor, isOpen: true, returnTo: row.returnTo,
    onOpenChange: (open: boolean) => { if (!open) row.onClose() },
  } : {
    button: <Button data-actions data-action-button look="plain">
      <span><Words>{project.name}</Words></span>
      <span className="project-caret"><Icon name="chevron" size={13} color="mut" /></span>
    </Button>,
  }
  return (
    <Menu label={project.name} side={row ? 'bottom end' : 'bottom start'} width={250} {...trigger}>
      <ProjectLines {...props} />
    </Menu>
  )
}
