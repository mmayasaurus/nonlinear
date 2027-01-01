import { ProjectLines } from '../../parts/actions/project.tsx'
import { ProjectMenu } from '../project/menu.tsx'
import { TrashingProject, useProjectLinks } from '../project/place.tsx'
import type { ActionProps } from './actions.tsx'

export function LiveProjectActions({ project, sidebar, commands, asking, onTrash, onClose, anchor, returnTo }: ActionProps) {
  const { planHref: href, onNew, ...links } = useProjectLinks(project)
  if (asking) return <TrashingProject {...{ project, onClose, returnTo }} />
  const Lines = commands ? ProjectLines : ProjectMenu
  return <Lines {...links} {...{ project, sidebar, onTrash }} row={{ anchor, returnTo, onClose, href, onNew }} />
}
