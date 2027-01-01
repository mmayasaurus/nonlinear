import { useRef, useState, type ComponentType, type KeyboardEvent, type MouseEvent, type RefObject, type ReactNode } from 'react'
import { offer } from '../../parts/actions/offer.tsx'
import { lineOf } from '../../parts/actions/keys.ts'
import { IconButton } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import type { ProjectView } from '../../wire/ProjectView.ts'
import './actions.css'

export interface ActionProps {
  project: ProjectView
  sidebar?: ReactNode
  anchor: RefObject<Element | null>
  returnTo: ReturnTo
  onClose: () => void
  commands?: boolean
  asking: boolean
  onTrash: () => void
}

/** One menu beside the list. Look up its project again on every change, even while it is open. */
export function useProjectActions(projects: readonly ProjectView[], Actions: ComponentType<ActionProps> | undefined, returnTo: ReturnTo, sidebar?: (one: ProjectView) => ReactNode) {
  const anchor = useRef<Element>(null)
  const [open, setOpen] = useState<{ id: number; asking: boolean }>()
  const project = open && projects.find(({ id }) => id === open.id)
  if (open && !project) setOpen(undefined)

  const show = (row: HTMLElement) => {
    lineOf(row)?.focus({ preventScroll: true })
    anchor.current = row
    setOpen({ id: Number(row.dataset['projectId']), asking: false })
  }
  const context = (event: MouseEvent | KeyboardEvent) => {
    if (!Actions || !(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return
    const row = event.target.closest<HTMLElement>('[data-project-id]')
    if (!row) return
    event.preventDefault()
    event.stopPropagation()
    if ('key' in event) row.scrollIntoView({ block: 'nearest' })
    show(row)
  }
  return {
    events: {
      onContextMenu: context,
      onKeyDownCapture: (event: KeyboardEvent) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) context(event)
      },
    },
    more: (one: ProjectView) => Actions && (
      <span className="project-actions" data-offer ref={offer(one.name, <Actions commands project={one} sidebar={sidebar?.(one)} {...{ anchor, returnTo }} asking={false}
        onTrash={() => { setOpen({ id: one.id, asking: true }) }} onClose={() => { setOpen(undefined) }} />)} data-open={one.id === open?.id || undefined}>
        <IconButton excludeFromTabOrder icon="more" size={26} label={`Actions for ${one.name}`} aria-haspopup="menu"
          aria-expanded={one.id === open?.id && !open.asking}
          onPress={({ target }) => {
            const row = target.closest<HTMLElement>('[data-project-id]')
            if (row) show(row)
          }} />
      </span>
    ),
    menu: Actions && open && project && (
      <Actions key={open.id} sidebar={sidebar?.(project)} {...{ project, anchor, returnTo }} asking={open.asking}
        onTrash={() => { setOpen({ id: open.id, asking: true }) }}
        onClose={() => { setOpen((was) => was === open ? undefined : was) }} />
    ),
  }
}
