import { ProjectMenu } from '../project/menu.tsx'
import { TrashingProject, useProjectLinks } from '../project/place.tsx'
import type { ActionProps } from './actions.tsx'

export function LiveProjectActions({ project, asking, onTrash, onClose, anchor, returnTo }: ActionProps) {
  const { planHref: href, onNew, ...links } = useProjectLinks(project)
  if (asking) return <TrashingProject {...{ project, onClose, returnTo }} />
  return <ProjectMenu {...links} {...{ project, onTrash }} row={{ anchor, returnTo, onClose, href, onNew }} />
}
